import { diffLines, ingredientLines, stepLines, type DiffLine, type TryContent } from "../lib/tries";

/** What changed from one try to the next: added lines marked, removed ones struck through. */
export default function TryChanges({ before, after }: { before: TryContent; after: TryContent }) {
  const ing = diffLines(ingredientLines(before), ingredientLines(after));
  const steps = diffLines(stepLines(before), stepLines(after));
  const changed = (d: DiffLine[]) => d.some((x) => x.kind !== "same");
  // Not numbered: removed lines would throw the numbers off.
  const list = (d: DiffLine[]) => (
      <ul className="try-diff">
        {d.map((x, i) => (
          <li key={i} className={`diff-${x.kind}`}>
            {x.kind === "added" && <span className="sr-only">Added: </span>}
            {x.kind === "removed" && <span className="sr-only">Removed: </span>}
            {x.kind === "removed" ? <del>{x.text}</del> : x.kind === "added" ? <ins>{x.text}</ins> : x.text}
          </li>
        ))}
      </ul>
  );
  return (
    <div className="try-changes">
      {before.title !== after.title && (
        <p className="small">
          Title: <del>{before.title}</del> → <ins>{after.title}</ins>
        </p>
      )}
      {(before.time ?? "") !== (after.time ?? "") && (
        <p className="small">
          Time: <del>{before.time || "none"}</del> → <ins>{after.time || "none"}</ins>
        </p>
      )}
      {(before.servings ?? "") !== (after.servings ?? "") && (
        <p className="small">
          Servings: <del>{before.servings || "none"}</del> → <ins>{after.servings || "none"}</ins>
        </p>
      )}
      <p className="small muted">Ingredients{changed(ing) ? "" : " (no changes)"}</p>
      {changed(ing) && list(ing)}
      <p className="small muted">Steps{changed(steps) ? "" : " (no changes)"}</p>
      {changed(steps) && list(steps)}
    </div>
  );
}
