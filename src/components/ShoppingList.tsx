import { InvitesWaiting } from "./Invites";
import { feature } from "../lib/features";
import { useCallback, useEffect, useMemo, useState } from "react";
import Header from "./Header";
import Icon from "./Icon";
import { useToast } from "./Toast";
import { listRecipes } from "../lib/db";
import { href } from "../lib/route";
import type { SavedRecipe } from "../lib/schema";
import { shareText } from "../lib/share";
import { applySwaps } from "../lib/swaps";
import { boughtWhen, canNote, loadPantry, recordPurchase, setItem, statusFor } from "../lib/pantry";
import { legacyNameKey } from "../lib/shopping";
import { formatQty } from "../lib/qty";
import { convertText, useUnits } from "../lib/units";
import { useByLabel } from "../lib/shelfLife";
import WarnIcon from "./WarnIcon";
import { getStore, searchQuery, setStore, storeInfo, storeSearchUrl } from "../lib/stores";
import StorePicker from "./StorePicker";
import { combine, loadShopping, saveShopping, shoppingToText, type ShoppingState } from "../lib/shopping";
import { staplesToBuyOrTicked } from "../lib/shoppingItems";
import { addPrice, deletePrice, dollars, parsePrice } from "../lib/prices";
import SpendingEditor from "./SpendingEditor";
import BuyingGuide, { useBuyingPrefs } from "./BuyingGuide";
import { guideFor, prefLabel } from "../lib/buyingGuide";

import { ALWAYS_KEEP } from "../lib/shoppingItems";
import { Loading } from "./LogoLoader";
import { SharedListCard } from "./SharedShopping";
import { cloudState } from "../lib/cloud";
import { clearSharedList, entryAsRecipe, forgetSharedList, removeEntry, setTick, useSharedShopping } from "../lib/sharedShopping";

const scaleLabel = (s: number) => (s === 1 ? "" : ` · ×${s === 0.5 ? "½" : s === 1.5 ? "1½" : s}`);

export default function ShoppingList() {
  const [state, setState] = useState<ShoppingState>(loadShopping);
  const [all, setAll] = useState<SavedRecipe[] | null>(null);
  const [toast, showToast] = useToast();
  const [units] = useUnits();
  const prefs = useBuyingPrefs();
  // "How to pick" on a row opens the buying guide at that food.
  const [guideFocus, setGuideFocus] = useState<string | null>(null);
  const guideFocused = useCallback(() => setGuideFocus(null), []);
  // Shared live with others (sharedShopping): the list comes from there instead of your own.
  const shared = useSharedShopping();
  const sharing = !!shared.id;
  const myUid = cloudState().uid;
  // A message left by the receipt import, shown once.
  const [receiptDone] = useState(() => {
    try {
      const m = sessionStorage.getItem("recipe-builder.receiptDone");
      sessionStorage.removeItem("recipe-builder.receiptDone");
      return m;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    listRecipes().then(setAll, () => setAll([]));
  }, []);
  // Changed elsewhere (leaving a shared list, a recipe page, another phone): show it, and don't write over it.
  useEffect(() => {
    const on = () => setState(loadShopping());
    window.addEventListener("shopping-changed", on);
    window.addEventListener("state-synced", on);
    return () => {
      window.removeEventListener("shopping-changed", on);
      window.removeEventListener("state-synced", on);
    };
  }, []);

  const update = (next: ShoppingState) => {
    setState(next);
    saveShopping(next);
  };

  // Recipes on the list that still exist, with their chosen size.
  const localEntries = useMemo(
    () =>
      (all ?? []).length
        ? state.recipes
            .map(({ id, scale, skip }) => {
              const r = all!.find((x) => x.id === id);
              return { recipe: r && { ...r, ...applySwaps(r) }, scale, skip };
            })
            .filter((e): e is { recipe: SavedRecipe; scale: number; skip: number[] | undefined } => !!e.recipe)
        : [],
    [all, state.recipes],
  );
  // Shared: everyone's recipes (as copies of what to buy). Your own: your recipes plus copies kept from a list you shared.
  const entries = useMemo(
    () =>
      sharing
        ? (shared.entries ?? []).map((e) => ({ recipe: entryAsRecipe(e), scale: e.scale, skip: undefined as number[] | undefined }))
        : [...localEntries, ...(state.copies ?? []).map((c) => ({ recipe: entryAsRecipe(c), scale: c.scale, skip: undefined as number[] | undefined }))],
    [sharing, shared.entries, localEntries, state.copies],
  );
  const recipeItems = useMemo(() => combine(entries), [entries]);
  // "Always keep" staples that are out or low join the list by themselves. Once
  // ticked they stay (in the cart) until the list is cleared, so ticking can be undone.
  const stapleItems = feature("pantry") ? staplesToBuyOrTicked(state.checked, new Set(recipeItems.map((i) => i.key))) : [];
  const items = [...recipeItems, ...stapleItems];
  // Shared: ticks are everyone's (your "Always keep" staples stay yours).
  const stapleKeys = new Set(stapleItems.map((i) => i.key));
  const tickedBy = new Map(shared.ticks.map((t) => [t.key, t.by]));
  const checked = sharing ? new Set([...shared.ticks.map((t) => t.key), ...state.checked.filter((k) => stapleKeys.has(k))]) : new Set(state.checked);
  const nameOf = (uid: string) => shared.list?.names[uid] ?? "someone";
  // Taken off the shared list (or it was stopped): back to your own list.
  useEffect(() => {
    if (!sharing || shared.entries === null || shared.error) return;
    if (!shared.list || (myUid && !shared.list.members.includes(myUid))) {
      forgetSharedList();
      showToast("This list isn't shared with you any more — it's your own list again");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharing, shared.list, shared.entries, shared.error, myUid]);
  const sharedFail = () => showToast("Couldn't update the shared list — check your connection");
  // Ticks saved under the older matching rule move to the current item keys.
  useEffect(() => {
    const map = new Map(items.map((i) => [legacyNameKey(i.name), i.key]));
    const move = (k: string) => map.get(k) ?? k;
    const moved = (list?: string[]) => list && [...new Set(list.map(move))];
    const checkedNow = moved(state.checked)!;
    if (checkedNow.join() === state.checked.join() && (moved(state.opened) ?? []).join() === (state.opened ?? []).join()) return;
    const bought = Object.fromEntries(Object.entries(state.bought ?? {}).map(([k, v]) => [move(k), v]));
    update({ ...state, checked: checkedNow, opened: moved(state.opened), bought });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeItems]);

  const notChecked = items.filter((i) => !checked.has(i.key));
  // With the pantry off, nothing is "already in your pantry".
  const status = new Map(notChecked.map((i) => [i.key, feature("pantry") ? statusFor(i.key, i.name, i.need) : ({ kind: "none" } as const)]));
  // Enough already on hand → its own section, so the list to buy stays short.
  const inPantry = notChecked.filter((i) => status.get(i.key)?.kind === "enough");
  const remaining = notChecked.filter((i) => status.get(i.key)?.kind !== "enough");
  const got = items.filter((i) => checked.has(i.key));
  const [editing, setEditing] = useState<{ key: string; text: string; price: string } | null>(null);
  const defaultBought = (it: (typeof items)[number]) => (it.need ? formatQty(it.need) : it.amount);

  // Ticking = bought: it goes into your pantry (whoever ticks it). Unticking undoes that.
  const toggle = (key: string) => {
    const it = items.find((i) => i.key === key)!;
    const bought = { ...(state.bought ?? {}) };
    const onShared = sharing && !stapleKeys.has(key);
    if (checked.has(key)) {
      if (bought[key]) setItem(key, bought[key].before);
      if (bought[key]?.priceId) deletePrice(bought[key].priceId!);
      delete bought[key];
      update({ ...state, checked: state.checked.filter((k) => k !== key), bought });
      if (onShared) setTick(key, false).catch(sharedFail);
    } else {
      const text = defaultBought(it);
      bought[key] = { text, before: recordPurchase(it.name, text) };
      update({ ...state, checked: [...state.checked, key], bought });
      if (onShared) setTick(key, true).catch(sharedFail);
    }
  };

  // The recipes the list is for, each with who added it (shared) and a way to take it off.
  const forRows: { key: string; title: string; scale: number; link?: string; by?: string; remove: () => void }[] = sharing
    ? (shared.entries ?? []).map((e) => {
        const mine = e.addedBy === myUid && !!e.sourceId && (all ?? []).some((r) => r.id === e.sourceId);
        return {
          key: e.id,
          title: e.title,
          scale: e.scale,
          link: mine ? e.sourceId : undefined,
          by: e.addedBy === myUid ? undefined : e.addedByName,
          remove: () => {
            if (mine) update({ ...state, recipes: state.recipes.filter((r) => r.id !== e.sourceId) });
            removeEntry(e.id).catch(sharedFail);
          },
        };
      })
    : [
        ...localEntries.map(({ recipe, scale }) => ({
          key: recipe.id,
          title: recipe.title,
          scale,
          link: recipe.id,
          remove: () => update({ ...state, recipes: state.recipes.filter((r) => r.id !== recipe.id) }),
        })),
        ...(state.copies ?? []).map((c) => ({
          key: c.id,
          title: c.title,
          scale: c.scale,
          by: c.from,
          remove: () => update({ ...state, copies: (state.copies ?? []).filter((x) => x.id !== c.id) }),
        })),
      ];

  // "Change": what was really bought, and (optionally) what it cost.
  const changeBought = (key: string, text: string, priceText: string) => {
    const it = items.find((i) => i.key === key)!;
    const prev = state.bought?.[key];
    if (!prev || !text.trim()) return setEditing(null);
    setItem(key, prev.before); // undo the first guess, then record what was really bought
    recordPurchase(it.name, text.trim());
    if (prev.priceId) deletePrice(prev.priceId);
    const price = parsePrice(priceText);
    // Kept under the store chosen above the list, so prices compare by store.
    const priceId = price !== null ? addPrice(it.name, text.trim(), price, Date.now(), { store: storeInfo(store).name, storage: loadPantry()[key]?.storage }) : undefined;
    update({ ...state, bought: { ...state.bought, [key]: { text: text.trim(), before: prev.before, price: price ?? undefined, priceId } } });
    setEditing(null);
  };

  async function share() {
    const r = await shareText("Shopping list", shoppingToText(items, checked, (name) => { const g = guideFor(name); return g && prefLabel(g, prefs); }));
    if (r === "copied") showToast("List copied — paste it anywhere");
    if (r === "failed") showToast("Sharing isn't available in this browser");
  }

  const opened = new Set(state.opened ?? []);
  const [store, pickStore] = useState<string>(getStore);
  const copyName = (q: string) => {
    try {
      void navigator.clipboard.writeText(q).then(
        () => showToast(`“${q}” copied — paste it into H-E-B's search`),
        () => showToast(`Search H-E-B for “${q}”`),
      );
    } catch {
      showToast(`Search H-E-B for “${q}”`);
    }
  };
  const shop = storeInfo(store).button;
  const row = (it: (typeof items)[number]) => {
    const guide = guideFor(it.name);
    const pick = guide && prefLabel(guide, prefs);
    return (
    <li key={it.key} className="shop-row">
      <label className={checked.has(it.key) ? "checked" : ""}>
        <input type="checkbox" checked={checked.has(it.key)} onChange={() => toggle(it.key)} />
        <span>
          {it.amount && <span className="shop-amount">{convertText(it.amount, units, it.name)} </span>}
          {it.name}
          {it.optional && <span className="shop-optional"> optional</span>}
          {pick && !checked.has(it.key) && <span className="shop-pref">You like: {pick}</span>}
          {(entries.length > 1 || it.recipes[0]?.startsWith(ALWAYS_KEEP)) && <span className="shop-for">{it.recipes.join(", ")}</span>}
          {sharing && checked.has(it.key) && tickedBy.get(it.key) && tickedBy.get(it.key) !== myUid && (
            <span className="shop-for">Ticked by {nameOf(tickedBy.get(it.key)!)}</span>
          )}
          {!checked.has(it.key) && <PantryNote status={status.get(it.key)} />}
        </span>
      </label>
      {guide && !checked.has(it.key) && (
        <button className="link-btn small guide-link" aria-label={`How to pick ${it.name}`} onClick={() => setGuideFocus(guide.id)}>
          How to pick
        </button>
      )}
      {feature("walmart") && !checked.has(it.key) && opened.has(it.key) && (
        // Tapping the ✓ clears it ("not added yet") without opening the store again.
        <button
          className="store-undo"
          aria-label={`Mark ${it.name} as not added to the ${shop} cart yet`}
          onClick={() => update({ ...state, opened: (state.opened ?? []).filter((k) => k !== it.key) })}
        >
          <Icon name="check" size={14} />
        </button>
      )}
      {feature("walmart") && !checked.has(it.key) && (
        <a
          className={opened.has(it.key) ? "store-btn opened" : "store-btn"}
          href={storeSearchUrl(store, it.name)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Find ${it.name} at ${shop}`}
          onClick={() => {
            update({ ...state, opened: [...new Set([...(state.opened ?? []), it.key])] });
            // The H-E-B app can't be opened on a search, so the name goes on the clipboard to paste there.
            if (storeInfo(store).copyName) copyName(searchQuery(it.name));
          }}
        >
          {shop}
        </a>
      )}
      {checked.has(it.key) && state.bought?.[it.key] && (
        <div className="bought-line">
          {editing?.key === it.key ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                changeBought(it.key, editing.text, editing.price);
              }}
            >
              <input
                className="text-input"
                autoFocus
                aria-label={`How much ${it.name} did you buy?`}
                placeholder="e.g. 4 lb bag, 16 oz, 2 cans"
                value={editing.text}
                onChange={(e) => setEditing({ ...editing, text: e.target.value })}
              />
              {feature("budget") && <input
                className="text-input price-input"
                inputMode="decimal"
                aria-label={`What did ${it.name} cost?`}
                placeholder="$ price"
                value={editing.price}
                onChange={(e) => setEditing({ ...editing, price: e.target.value })}
              />}
              <button className="btn" type="submit">
                Save
              </button>
            </form>
          ) : (
            <span className="small muted">
              Bought {state.bought[it.key].text}
              {state.bought[it.key].price !== undefined && ` · ${dollars(state.bought[it.key].price!)}`} ·{" "}
              <button
                className="link-btn small"
                onClick={() =>
                  setEditing({
                    key: it.key,
                    text: state.bought![it.key].text,
                    price: state.bought![it.key].price !== undefined ? String(state.bought![it.key].price) : "",
                  })
                }
              >
                {state.bought[it.key].price === undefined && feature("budget") ? "Change or add price" : "Change"}
              </button>
            </span>
          )}
        </div>
      )}
    </li>
    );
  };

  return (
    <>
      <Header
        title="Shopping list"
        back={href({ name: "library" })}
        returnToPrevious
        actions={
          <>
            {feature("pantry") && (
              <a className="icon-btn" href={href({ name: "pantry" })} aria-label="Pantry">
                <Icon name="jar" />
              </a>
            )}
            {items.length > 0 && (
              <button className="icon-btn" onClick={share} aria-label="Share shopping list">
                <Icon name="share" />
              </button>
            )}
          </>
        }
      />
      <main className="page recipe">
        {receiptDone && <div className="callout small">{receiptDone}</div>}
        {feature("budget") && (
          <a className="btn receipt-btn" href={href({ name: "receipt" })}>
            <Icon name="camera" size={18} /> Import a receipt
          </a>
        )}
        {myUid && !sharing && <InvitesWaiting kinds={["shop"]} />}
        {myUid && <SharedListCard list={shared.list} toast={showToast} />}
        {(all === null || (sharing && shared.entries === null)) && <Loading />}
        {all !== null && !(sharing && shared.entries === null) && entries.length === 0 && stapleItems.length === 0 && (
          <div className="empty">
            <p className="empty-title">Your shopping list is empty.</p>
            <p className="muted">Open a recipe and tap “Add to shopping list”. Ingredients from several recipes are combined here.</p>
          </div>
        )}

        {(entries.length > 0 || stapleItems.length > 0) && (
          <>
            {entries.length > 0 && <h2 className="h3">For</h2>}
            <ul className="shop-recipes">
              {forRows.map((r) => (
                <li key={r.key}>
                  {r.link ? <a href={href({ name: "recipe", id: r.link })}>{r.title}</a> : <span>{r.title}</span>}
                  <span className="muted small">
                    {scaleLabel(r.scale)}
                    {r.by ? ` · from ${r.by}` : ""}
                  </span>
                  <button className="icon-btn small-btn" aria-label={`Remove ${r.title} from the list`} onClick={r.remove}>
                    <Icon name="close" size={18} />
                  </button>
                </li>
              ))}
            </ul>

            {feature("budget") && <SpendingEditor state={state} update={update} />}
            <h2 className="h3">To buy · {remaining.length}</h2>
            {remaining.length > 0 && feature("walmart") && (
              <>
                <StorePicker
                  value={store}
                  onChange={(id) => {
                    setStore(id);
                    pickStore(id);
                  }}
                />
                <details className="store-help">
                  <summary className="muted small">How the store buttons work</summary>
                <p className="muted small">
                  {store === "heb" ? (
                    <>
                      Tap <strong>H-E-B</strong>: the item's name is copied and the H-E-B app opens. Tap search there and
                      paste, then tick it off here. (No H-E-B app? Choose H-E-B website.)
                    </>
                  ) : store === "hebWeb" ? (
                    <>
                      Tap <strong>H-E-B</strong> to search heb.com for an item and add it to your cart (the same cart as the
                      app when you're signed in), then tick it off here.
                    </>
                  ) : (
                    <>
                      Tap <strong>{shop}</strong> to find an item at {storeInfo(store).name} and add it to your cart, then tick it
                      off here.
                    </>
                  )}{" "}
                  Tap the ✓ to clear it if you didn't add it. (If it opens the website instead of the app: in DuckDuckGo,
                  turn on Settings → General → Open Links in Associated Apps.)
                </p>
                </details>
              </>
            )}
            {remaining.length === 0 ? <p className="muted">All done.</p> : <ul className="ingredients">{remaining.map(row)}</ul>}

            {inPantry.length > 0 && (
              <>
                <h2 className="h3">Already in your pantry · {inPantry.length}</h2>
                <p className="muted small">
                  Left over from earlier shopping, so you shouldn't need to buy these. Tick one if you buy more anyway.
                </p>
                <ul className="ingredients">{inPantry.map(row)}</ul>
              </>
            )}

            {got.length > 0 && (
              <>
                <h2 className="h3">In the cart · {got.length}</h2>
                <p className="muted small">
                  {feature("pantry") ? "Ticked items go into your pantry. " : ""}Tap “Change” to enter the size you bought
                  {feature("budget") ? " and what you paid — prices add up your spending and show what recipes cost" : ""}.
                </p>
                <ul className="ingredients">{got.map(row)}</ul>
              </>
            )}

            <div className="button-row">
              <button
                className="btn"
                onClick={() => {
                  if (!confirm(sharing ? "Clear the whole list for everyone sharing it?" : "Clear the whole shopping list?")) return;
                  update({ recipes: [], checked: [], opened: [], copies: [] });
                  if (sharing) clearSharedList().catch(sharedFail);
                }}
              >
                Clear list
              </button>
            </div>
          </>
        )}
        <BuyingGuide focus={guideFocus} onFocused={guideFocused} />
      </main>
      {toast}
    </>
  );
}

/** "You should have ≈ ½ cup left from Nov 7 — buy ≈ ½ cup more." */
function PantryNote({ status }: { status: ReturnType<typeof statusFor> | undefined }) {
  if (!status || status.kind === "none") return null;
  const when = boughtWhen(status.item);
  const from = when ? ` from ${when}` : "";
  if (status.kind === "expired")
    return (
      <span className="pantry-note expired-note">
        <WarnIcon size={15} />
        The one in your pantry is {useByLabel(status.item.useBy!).toLowerCase()} — buy fresh
      </span>
    );
  if (status.kind === "enough")
    return <span className="pantry-note ok">Pantry: ≈ {formatQty(status.item.qty!)}{canNote(status.item)} left{from} — enough</span>;
  if (status.kind === "some")
    return (
      <span className="pantry-note">
        Pantry: ≈ {formatQty(status.item.qty!)}{canNote(status.item)} left{from} — buy ≈ {formatQty(status.short)}{canNote(status.item, status.short)} more
      </span>
    );
  return (
    <span className="pantry-note">
      Pantry: you should have {status.item.qty ? `≈ ${formatQty(status.item.qty)}` : "some"}
      {from} — check before buying
    </span>
  );
}
