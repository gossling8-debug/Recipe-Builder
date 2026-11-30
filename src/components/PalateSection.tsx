import { useEffect, useState } from "react";
import { addLikings, loadPalate, removeLiking } from "../lib/palate";

/** Settings → "What you like": what Cardamix knows about your taste, to see, add to and remove (lib/palate.ts). */
export default function PalateSection() {
  const [list, setList] = useState(loadPalate);
  const [text, setText] = useState("");
  useEffect(() => {
    const on = () => setList(loadPalate());
    window.addEventListener("palate-changed", on);
    window.addEventListener("state-synced", on);
    return () => {
      window.removeEventListener("palate-changed", on);
      window.removeEventListener("state-synced", on);
    };
  }, []);
  return (
    <section className="palate">
      <h2 className="h3">What you like</h2>
      <p className="muted small">
        Cardamix uses this as a guide when it writes or improves recipes for you. It adds what it learns from Perfect it; remove anything that's wrong.
      </p>
      {list.length === 0 ? (
        <p className="muted small">Nothing yet.</p>
      ) : (
        <ul className="palate-list">
          {list.map((l) => (
            <li key={l.text}>
              <span>
                {l.text}
                {l.from === "cardamix" && <span className="muted small"> · learned</span>}
              </span>
              <button className="link-btn small" aria-label={`Remove “${l.text}”`} onClick={() => removeLiking(l.text)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="palate-add"
        onSubmit={(e) => {
          e.preventDefault();
          addLikings([text], "you");
          setText("");
        }}
      >
        <label className="sr-only" htmlFor="palate-new">
          Add something you like
        </label>
        <input id="palate-new" className="text-input" maxLength={120} placeholder="e.g. I like things spicy" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}
