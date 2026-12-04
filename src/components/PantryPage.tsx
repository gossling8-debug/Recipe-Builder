import Fold from "./Fold";
import { useEffect, useState } from "react";
import { listRecipes } from "../lib/db";
import LeftoversList from "./LeftoversList";
import StaplesSection from "./StaplesSection";
import { addStaple, isStaple, removeStaple, useStaples } from "../lib/staples";
import WarnIcon from "./WarnIcon";
import CookWithWhatIHave from "./CookWithWhatIHave";
import { whatCanIMake, type CanMake } from "../lib/canMake";
import { addToShopping, loadShopping } from "../lib/shopping";
import Header from "./Header";
import Icon from "./Icon";
import { href } from "../lib/route";
import { boughtWhen, canNote, hideUseSoon, loadPantry, setItem, useSoon, type PantryItem, type UseSoon } from "../lib/pantry";
import { STORAGE_KINDS, freshness, fromDateInput, guessStorage, toDateInput, useByFor, useByLabel, type StorageKind } from "../lib/shelfLife";
import { formatQty, parseQty } from "../lib/qty";
import { nameKey } from "../lib/shopping";

/** What should be on hand: added when shopping, used up by cooking. Fix anything that's off. */
export default function PantryPage() {
  useStaples(); // re-render when the always-keep list changes
  const [items, setItems] = useState(() => Object.values(loadPantry()).sort((a, b) => a.name.localeCompare(b.name)));
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [ideas, setIdeas] = useState<CanMake[] | null>(null);
  const [soon, setSoon] = useState<UseSoon[]>([]);
  const [dateFor, setDateFor] = useState<string | null>(null); // item key whose date is being edited
  const [storageFor, setStorageFor] = useState<string | null>(null); // item key whose fresh/frozen/canned/dry is being changed
  const [show, setShow] = useState<StorageKind | "all">("all");
  const [newStorage, setNewStorage] = useState<StorageKind | null>(null); // chosen for "Add something you have"
  const kept = (it: PantryItem): StorageKind => it.storage ?? guessStorage(it.name);
  /** Changing how it's kept re-estimates the date, unless the cook set one. */
  function setStorage(it: PantryItem, storage: StorageKind) {
    const reestimate = it.useByEstimated || (!it.useBy && !it.noUseBy);
    const useBy = reestimate ? (useByFor(it.name, storage, it.boughtAt ?? Date.now()) ?? undefined) : it.useBy;
    setItem(it.key, { ...it, storage, useBy, useByEstimated: reestimate ? useBy !== undefined : it.useByEstimated, updatedAt: Date.now() });
    setStorageFor(null);
    refresh();
  }
  const [listed, setListed] = useState(() => new Set(loadShopping().recipes.map((r) => r.id)));
  const loadIdeas = () =>
    listRecipes().then(
      (rs) => {
        setIdeas(whatCanIMake(rs.filter((r) => r.makeAgain !== false)));
        setSoon(useSoon(rs));
      },
      () => setIdeas([]),
    );
  useEffect(() => {
    void loadIdeas();
  }, []);
  const refresh = () => {
    setItems(Object.values(loadPantry()).sort((a, b) => a.name.localeCompare(b.name)));
    void loadIdeas();
  };

  function save(item: PantryItem, text: string) {
    setItem(item.key, { ...item, qty: text.trim() ? parseQty(text, item.name) : null, updatedAt: Date.now() });
    setEditing(null);
    refresh();
  }

  function addItem() {
    if (!name.trim()) return;
    const key = nameKey(name);
    const storage = newStorage ?? guessStorage(name);
    const useBy = useByFor(name, storage) ?? undefined;
    setItem(key, {
      key,
      name: name.trim(),
      qty: amount.trim() ? parseQty(amount, name) : null,
      updatedAt: Date.now(),
      useBy,
      useByEstimated: useBy !== undefined,
      storage,
    });
    setName("");
    setAmount("");
    setNewStorage(null);
    refresh();
  }

  return (
    <>
      <Header
        title="Pantry"
        back={href({ name: "library" })}
        returnToPrevious
        actions={
          <a className="icon-btn" href={href({ name: "shopping" })} aria-label="Shopping list">
            <Icon name="bag" />
          </a>
        }
      />
      <main className="page">
        <p className="muted small">What's on hand: ticking the shopping list adds to it, making a recipe uses it up. Tap an amount to correct it.</p>

        <section>
          <h2 className="list-heading h3">Add something you have</h2>
          <div className="pantry-add">
            <input className="text-input" placeholder="Ingredient, e.g. sugar" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="text-input" placeholder="Amount, e.g. 4 lb" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {name.trim() && (
              <div className="storage-chips" role="radiogroup" aria-label="How it's kept">
                {STORAGE_KINDS.map((k) => {
                  const on = (newStorage ?? guessStorage(name)) === k.id;
                  return (
                    <button key={k.id} type="button" role="radio" aria-checked={on} className={on ? "chip active" : "chip"} onClick={() => setNewStorage(k.id)}>
                      {k.label}
                    </button>
                  );
                })}
              </div>
            )}
            <button className="btn" onClick={addItem} disabled={!name.trim()}>
              <Icon name="plus" size={18} /> Add
            </button>
          </div>
        </section>

        <LeftoversList />

        {soon.length > 0 && (
          <section className="use-soon">
            <h2 className="list-heading h3">Use soon</h2>
            <ul>
              {soon.map(({ item, recipes }) => (
                <li key={item.key} className={`fresh-${freshness(item.useBy!)}`}>
                  <button
                    className="icon-btn use-soon-hide"
                    aria-label={`Hide the alert for ${item.name}`}
                    title="Hide (it stays in your pantry)"
                    onClick={() => {
                      hideUseSoon(item);
                      setSoon((all) => all.filter((x) => x.item.key !== item.key));
                    }}
                  >
                    ✕
                  </button>
                  <div>
                    {freshness(item.useBy!) === "past" && <WarnIcon />}
                    <strong>{item.name}</strong>{" "}
                    <span className="use-by-text">{useByLabel(item.useBy!)}</span>
                  </div>
                  {recipes.length > 0 ? (
                    <div className="small">
                      Use it in:{" "}
                      {recipes.slice(0, 3).map((r, i) => (
                        <span key={r.id}>
                          {i > 0 && ", "}
                          <a href={href({ name: "recipe", id: r.id })}>{r.title}</a>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="muted small">None of your recipes use it.</div>
                  )}
                </li>
              ))}
            </ul>
            <p className="muted small">Estimated dates are typical fridge life — trust your eyes and nose. ✕ hides an alert; the item stays in your pantry below (tap “Used up” if it's gone).</p>
          </section>
        )}

        {items.length > 0 && ideas && ideas.length > 0 && (
          <section className="ideas">
            <h2 className="list-heading h3">What can I make?</h2>
            {(
              <ul className="idea-list">
                {ideas.slice(0, 8).map((c) => {
                  const gaps = [...c.missing, ...c.short];
                  const allGood = gaps.length === 0 && c.expired.length === 0;
                  return (
                    <li key={c.recipe.id}>
                      <a className="idea-title" href={href({ name: "recipe", id: c.recipe.id })}>
                        {c.recipe.title}
                      </a>
                      <div className="small">
                        {allGood ? (
                          <span className="idea-ready">You have everything</span>
                        ) : gaps.length > 0 ? (
                          <span>Need: {gaps.join(" · ")}</span>
                        ) : null}
                        {c.expired.map((name) => (
                          <span key={name} className="expired-line">
                            <WarnIcon size={16} />
                            {name} is past its date
                          </span>
                        ))}
                        {c.check.length > 0 && <span className="muted"> · check you have enough {c.check.join(", ")}</span>}
                      </div>
                      {!allGood &&
                        (listed.has(c.recipe.id) ? (
                          <span className="muted small">On your shopping list</span>
                        ) : (
                          <button
                            className="link-btn small"
                            onClick={() => {
                              addToShopping(c.recipe.id, 1);
                              setListed(new Set([...listed, c.recipe.id]));
                            }}
                          >
                            Add to shopping list
                          </button>
                        ))}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="muted small">Salt, pepper and water are assumed. Uses each recipe at its normal size.</p>
          </section>
        )}


        {items.length === 0 ? (
          <div className="empty">
            <p className="empty-title">Your pantry is empty.</p>
            <p className="muted">Tick items on your shopping list as you buy them, or add what you already have below.</p>
          </div>
        ) : (
          <>
          <div className="segmented storage-filter" role="radiogroup" aria-label="Show">
            {([["all", "All"], ...STORAGE_KINDS.map((k) => [k.id, k.label])] as [StorageKind | "all", string][]).map(([v, label]) => {
              const n = v === "all" ? items.length : items.filter((it) => kept(it) === v).length;
              return (
                <button key={v} role="radio" aria-checked={show === v} className={show === v ? "chip active" : "chip"} onClick={() => setShow(v)} disabled={v !== "all" && n === 0}>
                  {label}
                  {v !== "all" && n > 0 ? ` · ${n}` : ""}
                </button>
              );
            })}
          </div>
          <ul className="pantry-list">
            {items.filter((it) => show === "all" || kept(it) === show).map((it) => (
              <li key={it.key}>
                <div className="pantry-main">
                  <div className="pantry-name">{it.name}</div>
                  {editing?.key === it.key ? (
                    <form
                      className="pantry-edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(it, editing.text);
                      }}
                    >
                      <input
                        className="text-input"
                        autoFocus
                        aria-label={`How much ${it.name} do you have?`}
                        placeholder="e.g. 2 cups, 1 lb, 3"
                        value={editing.text}
                        onChange={(e) => setEditing({ key: it.key, text: e.target.value })}
                      />
                      <button className="btn" type="submit">
                        Save
                      </button>
                    </form>
                  ) : (
                    <button className="link-btn pantry-amount" onClick={() => setEditing({ key: it.key, text: it.qty ? formatQty(it.qty) : "" })}>
                      {it.qty ? `≈ ${formatQty(it.qty)}${canNote(it)}` : "Some (amount unknown)"}
                    </button>
                  )}
                  {boughtWhen(it) && <div className="muted small">Bought {boughtWhen(it)}</div>}
                  {storageFor === it.key ? (
                    <div className="storage-chips" role="radiogroup" aria-label={`How ${it.name} is kept`}>
                      {STORAGE_KINDS.map((k) => (
                        <button key={k.id} role="radio" aria-checked={kept(it) === k.id} className={kept(it) === k.id ? "chip active" : "chip"} onClick={() => setStorage(it, k.id)}>
                          {k.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button className="link-btn small storage-tag" onClick={() => setStorageFor(it.key)} aria-label={`${STORAGE_KINDS.find((k) => k.id === kept(it))!.label} — change how ${it.name} is kept`}>
                      {STORAGE_KINDS.find((k) => k.id === kept(it))!.label}
                    </button>
                  )}
                  <button
                    className={isStaple(it.key) ? "link-btn small keep-on" : "link-btn small"}
                    aria-pressed={isStaple(it.key)}
                    onClick={() => (isStaple(it.key) ? removeStaple(it.key) : addStaple(it.name))}
                  >
                    {isStaple(it.key) ? "✓ Always keep" : "Always keep"}
                  </button>
                  {dateFor === it.key ? (
                    <div className="date-edit">
                      <input
                        type="date"
                        className="text-input"
                        aria-label={`Use-by date for ${it.name}`}
                        defaultValue={it.useBy ? toDateInput(it.useBy) : ""}
                        onChange={(e) => {
                          const t = fromDateInput(e.target.value);
                          if (t) {
                            setItem(it.key, { ...it, useBy: t, useByEstimated: false, noUseBy: false, updatedAt: Date.now() });
                            setDateFor(null);
                            refresh();
                          }
                        }}
                      />
                      <button
                        className="link-btn small"
                        onClick={() => {
                          setItem(it.key, { ...it, useBy: undefined, useByEstimated: false, noUseBy: true, updatedAt: Date.now() });
                          setDateFor(null);
                          refresh();
                        }}
                      >
                        No date
                      </button>
                    </div>
                  ) : (
                    <button className={`link-btn small use-by fresh-${it.useBy ? freshness(it.useBy) : "none"}`} onClick={() => setDateFor(it.key)}>
                      {it.useBy && freshness(it.useBy) === "past" && <WarnIcon size={16} />}
                      {it.useBy
                        ? `${useByLabel(it.useBy)}${it.useByEstimated ? " (estimated)" : ""}`
                        : "Add a use-by date"}
                    </button>
                  )}
                </div>
                <button
                  className="btn pantry-used"
                  onClick={() => {
                    setItem(it.key, null);
                    refresh();
                  }}
                >
                  Used up
                </button>
              </li>
            ))}
          </ul>
          </>
        )}

        {items.length > 0 && (
          <Fold title="Cook with what I have" className="fold-single">
            <CookWithWhatIHave />
          </Fold>
        )}
        <Fold title="Always keep" className="fold-single">
          <StaplesSection />
        </Fold>

      </main>
    </>
  );
}
