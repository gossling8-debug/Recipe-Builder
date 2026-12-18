import { useEffect, useState } from "react";
import { GUIDE, loadPrefs, prefLabel, setPref } from "../lib/buyingGuide";

/** The cook's saved picks, kept up to date when they change here, elsewhere or on another device. */
export function useBuyingPrefs(): Record<string, string> {
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => {
    const on = () => setPrefs(loadPrefs());
    window.addEventListener("buying-prefs-changed", on);
    window.addEventListener("state-synced", on);
    return () => {
      window.removeEventListener("buying-prefs-changed", on);
      window.removeEventListener("state-synced", on);
    };
  }, []);
  return prefs;
}

/**
 * "Food buying guide" on the shopping list: how to pick each food, and the cook's own
 * preference (bananas: green). `focus` opens the guide at one item ("How to pick" on a row).
 */
export default function BuyingGuide({ focus, onFocused }: { focus: string | null; onFocused: () => void }) {
  const prefs = useBuyingPrefs();
  const [open, setOpen] = useState(false);
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!focus) return;
    setOpen(true);
    setOpenItems((s) => new Set([...s, focus]));
    // After it has opened: bring that item into view.
    requestAnimationFrame(() => document.getElementById(`guide-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    onFocused();
  }, [focus, onFocused]);

  const toggleItem = (id: string, isOpen: boolean) =>
    setOpenItems((s) => {
      if (isOpen === s.has(id)) return s;
      const next = new Set(s);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <details className="fold buying-guide" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        Food buying guide <span className="fold-summary muted small">How to pick good meat, fish and produce</span>
      </summary>
      <div className="fold-body">
        <p className="muted small">
          Tap a food for what to look for. Save how you like it (green bananas, thick-cut bacon…) and it shows next to that
          item on your list.
        </p>
        {GUIDE.map((sec) => (
          <section key={sec.title}>
            <h3 className="guide-section">{sec.title}</h3>
            {sec.items.map((it) => {
              const pick = prefLabel(it, prefs);
              return (
                <details
                  key={it.id}
                  id={`guide-${it.id}`}
                  className="guide-item"
                  open={openItems.has(it.id)}
                  onToggle={(e) => toggleItem(it.id, e.currentTarget.open)}
                >
                  <summary>
                    {it.name}
                    {pick && <span className="guide-pick"> · You like: {pick}</span>}
                  </summary>
                  <ul className="guide-tips">
                    {it.tips.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  {it.prefer && (
                    <fieldset className="guide-prefer">
                      <legend>{it.prefer.question}</legend>
                      {[...it.prefer.choices, { id: "", label: "No preference" }].map((ch) => (
                        <label key={ch.id || "none"}>
                          <input
                            type="radio"
                            name={`pref-${it.id}`}
                            checked={(pick ? prefs[it.id] : "") === ch.id}
                            onChange={() => setPref(it.id, ch.id || null)}
                          />{" "}
                          {ch.label}
                        </label>
                      ))}
                    </fieldset>
                  )}
                </details>
              );
            })}
          </section>
        ))}
        <p className="muted small">General guidance; check labels and use-by dates too.</p>
      </div>
    </details>
  );
}
