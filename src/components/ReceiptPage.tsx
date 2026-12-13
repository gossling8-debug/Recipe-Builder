import { SizeField } from "./SizeField";
import { useEffect, useRef, useState } from "react";
import Header from "./Header";
import Icon from "./Icon";
import { listRecipes } from "../lib/db";
import { receiptPieces } from "../lib/image";
import { loadPantry, recordPurchase, setItem } from "../lib/pantry";
import {
  STORAGE_KINDS,
  estimateUseBy,
  guessStorage,
  keepsText,
  type StorageKind,
} from "../lib/shelfLife";
import { addFastFood, fastFoodPlaces } from "../lib/fastFood";
import {
  addPrice,
  deletePrice,
  dollars,
  sizeOf,
  parsePrice,
  priceInsight,
  unitText,
  usedStores,
} from "../lib/prices";
import { STORE_NAMES, normalizeStore } from "../lib/stores";
import {
  alreadyImported,
  receiptId,
  receiptTime,
  rememberImported,
  type Receipt,
} from "../lib/receipt";
import { href, navigate } from "../lib/route";
import { getApiKey, aiReady } from "../lib/settings";
import {
  loadShopping,
  nameKey,
  saveShopping,
  type ShoppingItem,
} from "../lib/shopping";
import { shoppingItems } from "../lib/shoppingItems";
import type { SavedRecipe } from "../lib/schema";
import LogoLoader from "./LogoLoader";
import { lazyPart } from "../lib/lazyScreen";
// Loaded on a tap; fetched in the background so an update can't break the button (lazyScreen.ts).
const loadReceipt = lazyPart(() => import("../lib/receipt"));
const loadSharedShopping = lazyPart(() => import("../lib/sharedShopping"));
const loadVideo = lazyPart(() => import("../lib/video"));

interface Row {
  include: boolean;
  name: string;
  receiptText: string;
  size: string;
  price: string;
  isFood: boolean;
  /** The shopping-list item it ticks off, if any. */
  listItem: ShoppingItem | null;
  /** Already in the pantry (by this name). */
  inPantry: boolean;
  /** Fresh, frozen, canned or dry: sets how long the pantry expects it to last. */
  storage: StorageKind;
  /** The item number printed next to it, if any. */
  code: string | null;
  /** Where the size came from: the receipt, the usual package (estimated by the reader), or you. */
  sizeFrom: "receipt" | "estimated" | "you" | "none";
  /** How many of the item the line is for. */
  count: number;
}

/**
 * Import a receipt or order screenshots: Claude reads each line; after a quick
 * review, prices are saved, matching shopping-list items are ticked off, and
 * other groceries go into the pantry. A fast food receipt (Claude suggests
 * which it is; you can switch) is saved as one fast food purchase instead,
 * kept apart from groceries.
 */
export default function ReceiptPage() {
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null); // reading a screen recording
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  // Which store the receipt is from: read from it, and changeable. Prices are kept under it.
  const [store, setStoreName] = useState("");
  const [otherStore, setOtherStore] = useState(false);
  const storeChoices = [...new Set([...usedStores(), ...STORE_NAMES])];
  const [rows, setRows] = useState<Row[]>([]);
  // Groceries (items, prices, pantry) or fast food (one purchase, its own total).
  const [kind, setKind] = useState<"groceries" | "fastFood">("groceries");
  const [ffPlace, setFfPlace] = useState("");
  const [ffAmount, setFfAmount] = useState("");
  const [recipes, setRecipes] = useState<SavedRecipe[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasKey = aiReady();

  useEffect(() => {
    listRecipes().then(setRecipes, () => {});
  }, []);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    try {
      const pieces: string[] = [];
      for (const f of Array.from(files)) {
        if (
          f.type.startsWith("video/") ||
          /\.(mov|mp4|m4v|webm)$/i.test(f.name)
        ) {
          // A screen recording: pull out frames that together show every line.
          setProgress(0);
          const { framesFromVideo } = await loadVideo();
          pieces.push(...(await framesFromVideo(f, setProgress)));
          setProgress(null);
        } else pieces.push(...(await receiptPieces(f)));
      }
      setImages((xs) => [...xs, ...pieces].slice(0, 30));
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function read() {
    setBusy(true);
    setError("");
    try {
      // Shopping-list items are ticked off; all other food goes into the pantry. Household items are left off unless ticked.
      const list = shoppingItems(recipes, loadShopping());
      const pantry = loadPantry();
      const byName = new Map<string, ShoppingItem>(
        list.map((i) => [i.name, i]),
      );
      const { readReceipt, keepByDefault } = await loadReceipt();
      const r = await readReceipt(getApiKey(), images, [
        ...new Set(list.map((i) => i.name)),
      ]);
      setReceipt(r);
      setKind(r.kind === "fast_food" ? "fastFood" : "groceries");
      setFfPlace(r.store?.trim().slice(0, 60) ?? "");
      const itemsTotal =
        r.items.reduce((t, it) => t + it.price, 0) + (r.tax ?? 0);
      setFfAmount((r.total ?? itemsTotal).toFixed(2));
      const named = normalizeStore(r.store) ?? "";
      setStoreName(named);
      setOtherStore(
        !!named &&
          !STORE_NAMES.includes(named) &&
          !usedStores().includes(named),
      );
      setRows(
        r.items.map((it) => {
          const listItem = it.matches ? (byName.get(it.matches) ?? null) : null;
          // Something that spoils is food, even if the reader said otherwise.
          const isFood = it.is_food || estimateUseBy(it.name) !== null;
          return {
            include: keepByDefault({ is_food: isFood }, !!listItem),
            name: listItem?.name ?? it.name,
            receiptText: it.receipt_text,
            size: it.size ?? "",
            sizeFrom: !it.size
              ? "none"
              : it.size_estimated
                ? "estimated"
                : "receipt",
            count: it.count || 1,
            price: it.price.toFixed(2),
            isFood,
            listItem,
            inPantry: !!pantry[nameKey(it.name)],
            storage: it.storage ?? guessStorage(it.name, it.receipt_text),
            code: it.item_code,
          };
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  const id = receipt && receiptId(receipt);
  const duplicate = !!id && alreadyImported(id);
  const sum = (rs: Row[]) =>
    rs.reduce((s, r) => s + (parsePrice(r.price) ?? 0), 0);
  const allTotal = sum(rows);
  const keptTotal = sum(rows.filter((r) => r.include));
  // Tax is counted only for the share of the receipt being kept.
  const taxShare =
    receipt?.tax && allTotal > 0 ? (receipt.tax * keptTotal) / allTotal : 0;
  const totalOff =
    receipt?.total != null &&
    Math.abs(allTotal + (receipt.tax ?? 0) - receipt.total) > 0.05;
  const onList = rows
    .map((r, i) => [r, i] as const)
    .filter(([r]) => r.listItem);
  const offList = rows
    .map((r, i) => [r, i] as const)
    .filter(([r]) => !r.listItem);

  function save() {
    if (!receipt) return;
    const at = receiptTime(receipt.date);
    const state = loadShopping();
    const bought = { ...(state.bought ?? {}) };
    const checked = new Set(state.checked);
    let ticked = 0;
    let pantryAdded = 0;
    for (const r of rows) {
      const price = parsePrice(r.price);
      if (!r.include || price === null) continue;
      if (r.listItem) {
        const key = r.listItem.key;
        const prev = bought[key];
        if (prev) {
          // Already ticked by hand: replace the guess with what the receipt says.
          setItem(key, prev.before);
          if (prev.priceId) deletePrice(prev.priceId);
        }
        const text = r.size || r.listItem.amount || "";
        const before = prev
          ? prev.before
          : recordPurchase(r.listItem.name, text, r.storage);
        if (prev) recordPurchase(r.listItem.name, text, r.storage);
        const priceId = addPrice(r.listItem.name, text, price, at, {
          store,
          code: r.code,
          storage: r.storage,
        });
        bought[key] = { text: text || "some", before, price, priceId };
        if (!checked.has(key)) ticked++;
        checked.add(key);
      } else {
        addPrice(r.name, r.size, price, at, {
          store,
          code: r.code,
          storage: r.isFood ? r.storage : null,
        });
        if (r.isFood) {
          recordPurchase(r.name, r.size, r.storage);
          pantryAdded++;
        }
      }
    }
    if (taxShare >= 0.01)
      addPrice("Sales tax", "", Math.round(taxShare * 100) / 100, at, {
        store,
      });
    saveShopping({ ...state, checked: [...checked], bought });
    // A shared shopping list: the others see these ticked off too.
    const newlyTicked = [...checked].filter((k) => !state.checked.includes(k));
    void loadSharedShopping().then((m) => (m.sharedListId() ? Promise.all(newlyTicked.map((k) => m.setTick(k, true))) : undefined)).catch(() => {});
    if (id) rememberImported(id);
    try {
      sessionStorage.setItem(
        "recipe-builder.receiptDone",
        `Receipt saved: ${ticked} ticked off your list${pantryAdded ? `, ${pantryAdded} other ${pantryAdded === 1 ? "item" : "items"} added to your pantry` : ""}.`,
      );
    } catch {
      /* fine */
    }
    navigate({ name: "shopping" }, true);
  }

  function saveFastFood() {
    if (!receipt) return;
    const amount = parsePrice(ffAmount);
    if (amount === null || amount <= 0)
      return setError("Enter the total you paid, e.g. 12.50.");
    addFastFood(amount, ffPlace, receiptTime(receipt.date));
    if (id) rememberImported(id);
    try {
      sessionStorage.setItem(
        "recipe-builder.fastFoodSaved",
        `Saved ${dollars(amount)}${ffPlace.trim() ? ` at ${ffPlace.trim()}` : ""} to fast food.`,
      );
    } catch {
      /* fine */
    }
    navigate({ name: "budget" }, true);
  }

  const set = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const row = (r: Row, i: number) => (
    <li key={i} className={r.include ? "" : "off"}>
      <input
        type="checkbox"
        checked={r.include}
        onChange={(e) => set(i, { include: e.target.checked })}
        aria-label={`Save ${r.name}`}
      />
      <div className="receipt-main">
        <div>
          <strong>{r.name}</strong>
        </div>
        <div className="receipt-size">
          <SizeField
            compact
            value={r.size}
            label={`Size of ${r.name}`}
            placeholder="Size, e.g. 2 lb"
            defaultNoun={r.storage === "canned" ? "cans" : "items"}
            onChange={(size) =>
              set(i, { size, sizeFrom: size.trim() ? "you" : "none" })
            }
          />
          {r.sizeFrom === "estimated" && (
            <span className="size-from">usual size — check it</span>
          )}
          {r.sizeFrom === "none" && r.include && (
            <span className="size-from">add a size to compare prices</span>
          )}
        </div>
        <div className="muted small">{r.receiptText}</div>
        <div className="small receipt-where">
          {r.listItem
            ? "✓ Ticks off your shopping list"
            : !r.include
              ? "Not saved"
              : !r.isFood
                ? "Price only"
                : r.inPantry
                  ? "Adds to your pantry"
                  : "New in your pantry"}
          {r.include && (r.isFood || r.listItem) && (
            <span className="muted">
              {" "}
              · {keepsText(r.listItem?.name ?? r.name, r.storage)}
            </span>
          )}
        </div>
      </div>
      <label className="receipt-price">
        <span>$</span>
        <input
          className="text-input"
          inputMode="decimal"
          value={r.price}
          onChange={(e) => set(i, { price: e.target.value })}
          aria-label={`Price of ${r.name}`}
        />
      </label>
      {r.include && (
        <PriceNote
          name={r.listItem?.name ?? r.name}
          size={r.size || r.listItem?.amount || ""}
          price={r.price}
          store={store}
          storage={r.isFood || r.listItem ? r.storage : null}
        />
      )}
      {r.include && (r.isFood || r.listItem) && (
        <div
          className="storage-chips receipt-storage"
          role="radiogroup"
          aria-label={`How ${r.name} is kept`}
        >
          {STORAGE_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={r.storage === k.id}
              className={r.storage === k.id ? "chip active" : "chip"}
              onClick={() => set(i, { storage: k.id })}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );

  return (
    <>
      <Header
        title="Import a receipt"
        back={href({ name: "shopping" })}
        returnToPrevious
      />
      <main className="page">
        {!hasKey && (
          <div className="callout">
            Reading receipts uses Claude.{" "}
            <a href={href({ name: "settings" })}>
              Add your Anthropic API key in Settings
            </a>
            .
          </div>
        )}
        {hasKey && !receipt && (
          <>
            <p className="muted small">
              <strong>Easiest for Walmart:</strong> open the order in the app,
              start a screen recording, and scroll slowly from the first item to
              the total. Screenshots of every item, or photos of a paper
              receipt, work too.
            </p>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(e) => (
                addFiles(e.target.files),
                (e.target.value = "")
              )}
            />
            <button
              className="btn"
              onClick={() => fileInput.current?.click()}
              disabled={busy || progress !== null}
            >
              <Icon name="image" size={18} />{" "}
              {images.length
                ? "Add more"
                : "Choose a screen recording or screenshots"}
            </button>
            {progress !== null && (
              <p className="small" role="status">
                Going through the recording… {Math.round(progress * 100)}%
              </p>
            )}
            {images.length > 0 && (
              <>
                <div className="receipt-thumbs">
                  {images.map((src, i) => (
                    <img key={i} src={src} alt={`Receipt part ${i + 1}`} />
                  ))}
                </div>
                <div className="button-row">
                  <button
                    className="btn"
                    onClick={() => setImages([])}
                    disabled={busy}
                  >
                    Start over
                  </button>
                  <button
                    className="btn primary"
                    onClick={read}
                    disabled={busy}
                  >
                    {busy && <LogoLoader size={22} />}
                    {busy ? "Reading… (about 20–40 seconds)" : "Read receipt"}
                  </button>
                </div>
                <p className="muted small">
                  {images.length} {images.length === 1 ? "picture" : "pictures"}{" "}
                  to read. Uses some of your monthly AI — more for a long order.
                </p>
              </>
            )}
          </>
        )}

        {receipt && (
          <div
            className="segmented mode-switch receipt-kind"
            role="radiogroup"
            aria-label="Count this receipt as"
          >
            {(
              [
                ["groceries", "Groceries"],
                ["fastFood", "Fast food"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                className={kind === k ? "chip active" : "chip"}
                onClick={() => (setKind(k), setError(""))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {receipt && kind === "fastFood" && (
          <section className="receipt-fast-food">
            {duplicate && (
              <div className="callout warn small">
                <strong>You may have imported this receipt already.</strong>{" "}
                Saving it again would count the spending twice.
              </div>
            )}
            <p className="muted small">
              Saved as one fast food purchase, kept apart from groceries: no
              prices, pantry or shopping list.
            </p>
            <label className="field">
              <span>Where</span>
              <input
                className="text-input"
                list="receipt-ff-places"
                value={ffPlace}
                maxLength={60}
                placeholder="e.g. Chick-fil-A"
                onChange={(e) => setFfPlace(e.target.value)}
              />
              <datalist id="receipt-ff-places">
                {fastFoodPlaces().map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>Total paid</span>
              <span className="receipt-price">
                <span>$</span>
                <input
                  className="text-input"
                  inputMode="decimal"
                  value={ffAmount}
                  onChange={(e) => (setFfAmount(e.target.value), setError(""))}
                  aria-label="Total paid"
                />
              </span>
            </label>
            <p className="muted small">
              {receipt.date
                ? new Date(receiptTime(receipt.date)).toLocaleDateString([], {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })
                : "Today"}
              {rows.length
                ? ` · ${rows.length} ${rows.length === 1 ? "item" : "items"} on the receipt`
                : ""}
              {receipt.total != null
                ? ` · receipt total ${dollars(receipt.total)}`
                : ""}
            </p>
          </section>
        )}
        {receipt && kind === "groceries" && rows.length === 0 && (
          <div className="callout warn">
            <strong>
              No items found
              {receipt.total != null
                ? ` — only the total (${dollars(receipt.total)})`
                : ""}
              .
            </strong>{" "}
            In the Walmart app, scroll up from the total to the list of items
            and take screenshots of every item (overlapping is fine), then try
            again.
            <div className="button-row">
              <button
                className="btn"
                onClick={() => (setReceipt(null), setImages([]))}
              >
                Choose other screenshots
              </button>
            </div>
          </div>
        )}
        {receipt && kind === "groceries" && rows.length > 0 && (
          <>
            {duplicate && (
              <div className="callout warn small">
                <strong>You may have imported this receipt already.</strong>{" "}
                Saving it again would count the spending twice.
              </div>
            )}
            <div className="receipt-store">
              <label className="field">
                <span>Store</span>
                {otherStore ? (
                  <input
                    className="text-input"
                    value={store}
                    maxLength={40}
                    placeholder="Store name"
                    onChange={(e) => setStoreName(e.target.value)}
                  />
                ) : (
                  <select
                    className="text-input"
                    value={store}
                    onChange={(e) =>
                      e.target.value === "__other"
                        ? (setOtherStore(true), setStoreName(""))
                        : setStoreName(e.target.value)
                    }
                  >
                    <option value="">Not sure</option>
                    {storeChoices.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                    <option value="__other">Another store…</option>
                  </select>
                )}
                <span className="muted small">
                  Prices are kept by store, so you can compare where things are
                  cheapest.
                </span>
              </label>
            </div>
            <p className="small">
              {store || "Receipt"}
              {receipt.date
                ? ` · ${new Date(receiptTime(receipt.date)).toLocaleDateString([], { month: "short", day: "numeric" })}`
                : ""}{" "}
              · {rows.length} items · {dollars(allTotal)}
              {receipt.tax ? ` + ${dollars(receipt.tax)} tax` : ""}
              {receipt.total != null && (
                <span className={totalOff ? " total-off" : " muted"}>
                  {" "}
                  (receipt total {dollars(receipt.total)}
                  {totalOff ? " — some lines may be missing or misread" : " ✓"})
                </span>
              )}
            </p>
            {receipt.warnings.length > 0 && (
              <div className="callout warn small">
                {receipt.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}
            <h2 className="h3">On your shopping list · {onList.length}</h2>
            {onList.length === 0 ? (
              <p className="muted small">
                None of these items are on your shopping list.
              </p>
            ) : (
              <>
                <p className="muted small">
                  These get ticked off with the size and price paid. Prices can
                  be corrected.
                </p>
                <ul className="receipt-rows">
                  {onList.map(([r, i]) => row(r, i))}
                </ul>
              </>
            )}
            {offList.length > 0 && (
              <>
                <h2 className="h3">Not on your shopping list · {offList.length}</h2>
                <p className="muted small">
                  Food goes into your pantry with its price. Household items
                  aren't saved unless you tick them.
                </p>
                <ul className="receipt-rows">
                  {offList.map(([r, i]) => row(r, i))}
                </ul>
              </>
            )}
            {keptTotal > 0 && (
              <p className="small">
                Saving {dollars(keptTotal)}
                {taxShare >= 0.01
                  ? ` + ${dollars(taxShare)} of the tax`
                  : ""}{" "}
                to your spending.
              </p>
            )}
          </>
        )}
        {error && <div className="callout error">{error}</div>}
      </main>
      {receipt && kind === "fastFood" && (
        <div className="fab-bar">
          <button
            className="btn primary big"
            onClick={saveFastFood}
            disabled={!(parsePrice(ffAmount) ?? 0)}
          >
            Save {dollars(parsePrice(ffAmount) ?? 0)} to fast food
          </button>
        </div>
      )}
      {receipt && kind === "groceries" && rows.some((r) => r.include) && (
        <div className="fab-bar">
          <button className="btn primary big" onClick={save}>
            Save {rows.filter((r) => r.include).length}{" "}
            {rows.filter((r) => r.include).length === 1 ? "item" : "items"}
          </button>
        </div>
      )}
    </>
  );
}

/** "↑ 12% since Oct 3" / "Cheaper at Kroger: $0.12/oz" — how this price compares with what you've paid. */
function PriceNote({
  name,
  size,
  price,
  store,
  storage,
}: {
  name: string;
  size: string;
  price: string;
  store: string;
  storage: StorageKind | null;
}) {
  const p = parsePrice(price);
  if (p === null) return null;
  const i = priceInsight(name, size, p, store || null, undefined, storage);
  const parts: string[] = [];
  if (i.change !== null && Math.abs(i.change) >= 0.03 && i.since)
    parts.push(
      `${i.change > 0 ? "↑" : "↓"} ${Math.round(Math.abs(i.change) * 100)}% since ${new Date(i.since).toLocaleDateString([], { month: "short", day: "numeric" })}`,
    );
  if (i.shrank)
    parts.push(
      `smaller than last time (${sizeOf(i.shrank.from) || "?"} for ${dollars(i.shrank.from.price)}): ${Math.round(i.shrank.unitRise * 100)}% more per ${i.unit?.unit ?? "unit"}`,
    );
  if (i.cheaperAt)
    parts.push(
      `cheaper at ${i.cheaperAt.store}: ${unitText(i.cheaperAt.unit)}`,
    );
  if (!parts.length) return null;
  return (
    <div
      className={`small price-note${(i.change !== null && i.change > 0.03) || i.shrank ? " up" : ""}`}
    >
      {i.unit ? `${unitText(i.unit)} · ` : ""}
      {parts.join(" · ")}
    </div>
  );
}
