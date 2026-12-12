import { Loading } from "./LogoLoader";
import { useEffect, useState } from "react";
import Header from "./Header";
import Icon from "./Icon";
import CopyBackedRecipe from "./CopyBackedRecipe";
import SearchBox from "./SearchBox";
import { LabelFilters, ListToolbar, allLabels, hasLabel, labelKey } from "./ListControls";
import { useToast } from "./Toast";
import { cloudState, subscribeCloud, type CloudState } from "../lib/cloud";
import { duplicatesOf } from "../lib/duplicates";
import { href, navigate } from "../lib/route";
import { fromPublishedBook, originLabel, type SavedRecipe, type ScannedRecipe } from "../lib/schema";
import { saveRecipe } from "../lib/db";
import { getApiKey } from "../lib/settings";
import { searchRecipe, type SearchScope } from "../lib/search";
import { applySwaps } from "../lib/swaps";
import {
  HIDE_AFTER_REPORTS,
  REPORT_REASONS,
  amAdmin,
  getMix,
  latestMix,
  mixRating,
  publicName,
  publishToMix,
  publishedInfo,
  rateMix,
  reportCount,
  reportMix,
  unpublish,
  myMixIds,
  myVote,
  ANONYMOUS_NAME,
  type MixRecipe,
} from "../lib/mix";
import { lazyPart } from "../lib/lazyScreen";
// Loaded on a tap; fetched in the background so an update can't break the button (lazyScreen.ts).
const loadMix = lazyPart(() => import("../lib/mix"));
const loadRewrite = lazyPart(() => import("../lib/rewrite"));

function useCloud(): CloudState {
  const [s, setS] = useState(cloudState());
  useEffect(() => subscribeCloud(setS), []);
  return s;
}
const signedIn = (s: CloudState) => s.status !== "off" && s.status !== "signed-out";
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const one = (n: number) => (Math.round(n * 10) / 10).toString();
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original site";
  }
};

function NeedsAccount({ s }: { s: CloudState }) {
  return (
    <div className="callout">
      {s.status === "off" ? (
        <>The Mix needs cloud accounts, which aren't set up in this app yet.</>
      ) : (
        <>
          The Mix uses your account. <a href={href({ name: "settings" })}>Sign in in Settings</a>, then come back.
        </>
      )}
    </div>
  );
}

function MixStars({ m }: { m: MixRecipe }) {
  const r = mixRating(m);
  if (!r) return null;
  return (
    <span className="muted small">
      {" · "}
      <span className="row-stars">★</span> {one(r.average)} ({r.count})
    </span>
  );
}

// ---------- the list ----------
export function MixPage() {
  const s = useCloud();
  const on = signedIn(s);
  const [items, setItems] = useState<MixRecipe[] | null>(null);
  const [error, setError] = useState("");
  const [admin, setAdmin] = useState(false);
  const [mineIds, setMineIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [order, setOrder] = useState<"newest" | "az" | "rating">("newest");
  const [chosenLabel, setChosenLabel] = useState("all");
  useEffect(() => {
    if (!on) return;
    latestMix().then(setItems, (e) => setError(errText(e)));
    amAdmin().then(setAdmin, () => {});
    myMixIds().then(setMineIds, () => {});
  }, [on]);

  const q = query.trim();
  const found = new Map(q ? (items ?? []).map((m) => [m.id, searchRecipe({ ...m.recipe, tags: [...(m.recipe.tags ?? []), m.byName] }, q, scope)] as const) : []);
  const avg = (m: MixRecipe) => mixRating(m)?.average ?? -1;
  // Reported by several people: hidden until an admin looks (still shown to its cook and admins).
  const visible = (items ?? []).filter((m) => reportCount(m) < HIDE_AFTER_REPORTS || mineIds.has(m.id) || admin);
  // Filter by a label, as in your own recipes (a label no longer used shows everything).
  const labels = allLabels(visible.map((m) => m.recipe.tags));
  const label = labels.some((l) => labelKey(l) === labelKey(chosenLabel)) ? chosenLabel : "all";
  const shown = visible
    .filter((m) => (!q || found.get(m.id)?.match) && hasLabel(m.recipe.tags, label))
    .sort((a, b) =>
      order === "rating" ? avg(b) - avg(a) || b.ratingCount - a.ratingCount || b.at - a.at : order === "az" ? a.recipe.title.localeCompare(b.recipe.title) : b.at - a.at,
    );

  return (
    <>
      <Header title="The Mix" back={href({ name: "library" })} returnToPrevious />
      <main className="page">
        <p className="muted small">
          Recipes cooks everywhere have shared. Save the ones you like to your recipes. To share one of yours, open it and tap{" "}
          <strong>Publish to The Mix</strong>.
        </p>
        {!on && <NeedsAccount s={s} />}
        {on && items === null && !error && <Loading />}
        {items && items.length === 0 && <p className="muted">Nothing here yet. Be the first: open one of your recipes and publish it.</p>}
        {items && items.length > 0 && (
          <>
            <SearchBox query={query} scope={scope} onQuery={setQuery} onScope={setScope} />
            <LabelFilters labels={labels} value={label} onChange={setChosenLabel} />
            <ListToolbar
              count={shown.length}
              sort={order}
              options={[
                ["newest", "Newest"],
                ["az", "A–Z"],
                ["rating", "Top rated"],
              ]}
              onSort={setOrder}
            />
            {(q || label !== "all") && shown.length === 0 && (
              <p className="muted">No recipes match{q ? ` “${q}”` : ""}{label !== "all" ? ` with the label ${label}` : ""}.</p>
            )}
            <ul className="recipe-list">
              {shown.map((m) => (
                <li key={m.id} className="recipe-row">
                  <a className="recipe-card" href={href({ name: "mix", id: m.id })}>
                    <div className="thumb-placeholder" />
                    <div>
                      <div className="recipe-card-title">{m.recipe.title}</div>
                      <div className="muted small">
                        by {mineIds.has(m.id) ? (m.anonymous ? "you (anonymously)" : "you") : m.byName}
                        <MixStars m={m} />
                      </div>
                      {m.sourceUrl && <div className="muted small">From {host(m.sourceUrl)}</div>}
                      {(m.recipe.tags ?? []).length > 0 && <div className="muted small">{m.recipe.tags.join(" · ")}</div>}
                      {admin && reportCount(m) > 0 && <div className="small dup-flag">Reported by {reportCount(m)}</div>}
                      {q && (found.get(m.id)?.ingredientHits.length ?? 0) > 0 && (
                        <div className="small search-hit">Has: {found.get(m.id)!.ingredientHits.slice(0, 3).join(" · ")}</div>
                      )}
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <div className="callout error">{error}</div>}
      </main>
    </>
  );
}

// ---------- one recipe ----------
export function MixRecipePage({ id }: { id: string }) {
  const s = useCloud();
  const on = signedIn(s);
  const [m, setM] = useState<MixRecipe | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [admin, setAdmin] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [mine, setMine] = useState(false);
  // My own rating and report (private: only I can read them).
  const [mineVote, setMineVote] = useState<{ stars: number | null; reported: boolean }>({ stars: null, reported: false });
  const [toast, showToast] = useToast();
  useEffect(() => {
    if (!on) return;
    getMix(id).then(setM, (e) => setError(errText(e)));
    amAdmin().then(setAdmin, () => {});
    myMixIds().then((ids) => setMine(ids.has(id)), () => {});
    myVote(id).then(setMineVote, () => {});
  }, [on, id]);
  const run = (fn: () => Promise<void>) => () => fn().catch((e) => setError(errText(e)));
  const myStars = mineVote.stars ?? 0;
  const rate = (n: number) =>
    run(async () => {
      if (!m || !s.uid) return;
      setError("");
      const stars = myStars === n ? null : n;
      const before = { m, vote: mineVote };
      // Shown right away; put back if it doesn't go through.
      setM({ ...m, ratingSum: m.ratingSum - myStars + (stars ?? 0), ratingCount: m.ratingCount - (myStars ? 1 : 0) + (stars ? 1 : 0) });
      setMineVote({ ...mineVote, stars });
      try {
        await rateMix(m.id, stars);
      } catch (e) {
        setM(before.m);
        setMineVote(before.vote);
        throw e;
      }
    });
  const takeDown = run(async () => {
    if (!m) return;
    const msg = mine ? `Take “${m.recipe.title}” out of The Mix? Copies people saved stay theirs.` : `Take down “${m.recipe.title}” for everyone?`;
    if (!confirm(msg)) return;
    await unpublish(m.id);
    navigate({ name: "mix" }, true);
  });

  const copyrightDown = run(async () => {
    if (!m) return;
    const note = prompt(`Take down “${m.recipe.title}” after a copyright notice? It counts a strike against whoever published it (3 and they can't publish any more). Note (who complained):`);
    if (note === null) return;
    const { copyrightTakedown } = await loadMix();
    const r = await copyrightTakedown(m.id, note);
    alert(r.blocked ? `Taken down. That's strike ${r.strikes}: they can no longer publish to The Mix.` : `Taken down. Strike ${r.strikes} of 3 for whoever published it.`);
    navigate({ name: "mix" }, true);
  });

  const r = m ? mixRating(m) : null;
  const hidden = !!m && reportCount(m) >= HIDE_AFTER_REPORTS && !mine && !admin;
  const before = m && (
    <>
      <p className="muted small shared-note">
        Published by {mine ? (m.anonymous ? "you (anonymously)" : "you") : m.byName} · {new Date(m.at).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}
        {admin && reportCount(m) > 0 ? ` · reported by ${reportCount(m)}` : ""}
      </p>
      <section className="cookbook-rating">
        {!mine && (
          <div className="rating-row" role="group" aria-label="Your rating">
            <span className="small muted">Your rating</span>
            <span className="stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={n <= myStars ? "star-pick on" : "star-pick"} aria-label={`${n} ${n === 1 ? "star" : "stars"}`} aria-pressed={myStars === n} onClick={rate(n)}>
                  <Icon name="star" size={24} filled={n <= myStars} />
                </button>
              ))}
            </span>
          </div>
        )}
        {mine && <p className="small muted mix-own-note">You can't rate your own recipe. Other cooks' ratings show here.</p>}
        <p className="small mix-average">
          {r ? (
            <>
              <span className="row-stars">★</span> <strong>{one(r.average)}</strong> from {r.count} {r.count === 1 ? "cook" : "cooks"} in The Mix
            </>
          ) : (
            <span className="muted">No ratings yet.</span>
          )}
        </p>
      </section>
      {error && <div className="callout error">{error}</div>}
    </>
  );
  const buttons = m && (
    <>
      {!mine && (
        <button className="btn" onClick={() => setReporting(true)}>
          <Icon name="warning" size={18} /> Report
        </button>
      )}
      {(mine || admin) && (
        <button className="btn danger" onClick={takeDown}>
          <Icon name="trash" size={18} /> {mine ? "Take it out of The Mix" : "Take down"}
        </button>
      )}
      {admin && !mine && (
        <button className="btn danger" onClick={copyrightDown}>
          <Icon name="warning" size={18} /> Take down: copyright notice
        </button>
      )}
    </>
  );
  const sheet = m && reporting && (
    <ReportSheet
      onClose={() => setReporting(false)}
      onReport={async (reason) => {
        await reportMix(m.id, reason);
        if (!mineVote.reported) setM({ ...m, reportCount: m.reportCount + 1 });
        setMineVote({ ...mineVote, reported: true });
        setReporting(false);
        showToast("Thanks — it's been reported");
      }}
      already={mineVote.reported}
    />
  );

  // A full recipe: the same features as your own recipes.
  if (m && !hidden && !m.sourceUrl) {
    return (
      <CopyBackedRecipe
        recipe={m.recipe}
        progressKey={`mix-${id}`}
        findCopy={(all) => duplicatesOf({ ...m.recipe }, all)[0]?.recipe ?? null}
        title="The Mix"
        back={href({ name: "mix" })}
        offerSave={!mine}
        before={before}
        buttons={buttons}
      >
        {sheet}
        {toast}
      </CopyBackedRecipe>
    );
  }
  // Loading, gone, hidden, or a web recipe (a title and a link to the original).
  return (
    <>
      <Header title="The Mix" back={href({ name: "mix" })} returnToPrevious />
      <main className="page">
        {!on && <NeedsAccount s={s} />}
        {on && m === undefined && !error && <Loading />}
        {m === null && <div className="callout error">This recipe isn't in The Mix any more.</div>}
        {hidden && <div className="callout">This recipe was reported by several cooks and is hidden while it's checked.</div>}
        {m && !hidden && m.sourceUrl && (
          <>
            {before}
            <section>
              <h2 className="recipe-title">{m.recipe.title}</h2>
              <p>
                This recipe is from <strong>{host(m.sourceUrl)}</strong>. The Mix links to the original instead of copying it.
              </p>
              <div className="button-row">
                <a className="btn primary" href={m.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Open it on {host(m.sourceUrl)}
                </a>
              </div>
              <p className="muted small">To keep it, add it with Add Recipe → Website and paste the link.</p>
            </section>
            <div className="button-row print-link">{buttons}</div>
          </>
        )}
        {error && !m && <div className="callout error">{error}</div>}
      </main>
      {sheet}
      {toast}
    </>
  );
}

function ReportSheet(props: { onClose: () => void; onReport: (reason: string) => Promise<void>; already: boolean }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="sheet-backdrop" onClick={() => !busy && props.onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Report this recipe" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">Report this recipe</div>
        {props.already ? (
          <p>You've already reported it. Thank you.</p>
        ) : (
          <>
            <p className="muted small">What's wrong with it? Reports are private.</p>
            {REPORT_REASONS.map((r) => (
              <label key={r} className="pick-row">
                <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
                <span>{r}</span>
              </label>
            ))}
          </>
        )}
        {error && <div className="callout error small">{error}</div>}
        <div className="button-row add-to-book-actions">
          {!props.already && (
            <button
              className="btn primary"
              disabled={!reason || busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await props.onReport(reason);
                } catch (e) {
                  setError(errText(e));
                  setBusy(false);
                }
              }}
            >
              {busy ? "Sending…" : "Report"}
            </button>
          )}
          <button className="btn" disabled={busy} onClick={props.onClose}>
            {props.already ? "Close" : "Cancel"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- on your own recipe ----------
/** "Publish to The Mix" on one of your recipes. */
export function PublishToMix({ recipe }: { recipe: SavedRecipe }) {
  const s = useCloud();
  const on = signedIn(s);
  const [at, setAt] = useState<number | null | undefined>(undefined);
  const [pubId, setPubId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => publicName());
  const [title, setTitle] = useState(recipe.title);
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // From a published cookbook: only a version in fresh wording can go in The Mix.
  const [own, setOwn] = useState(!!recipe.ownWriting);
  const needsRewrite = fromPublishedBook({ ...recipe, ownWriting: own });
  const [rewritten, setRewritten] = useState<ScannedRecipe | null>(null);
  useEffect(() => {
    if (on)
      publishedInfo(recipe.id).then(
        (info) => {
          setAt(info?.at ?? null);
          setPubId(info?.id ?? null);
          if (info) {
            setTitle(info.title); // keep the name it's published under
            setAnonymous(info.anonymous);
          }
        },
        () => setAt(null),
      );
  }, [on, recipe.id]);
  if (!on || at === undefined) return null;
  const changed = at !== null && (recipe.updatedAt ?? recipe.createdAt) > at;

  async function publish() {
    setBusy(true);
    setError("");
    try {
      if (needsRewrite && !rewritten) throw new Error("Rewrite it in your own words first.");
      setPubId(await publishToMix(recipe, needsRewrite && rewritten ? rewritten : applySwaps(recipe), { name, anonymous, title }));
      setAt(Date.now());
      setOpen(false);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  }
  async function takeOut() {
    if (!confirm(`Take “${recipe.title}” out of The Mix? Copies people saved stay theirs.`)) return;
    setBusy(true);
    try {
      if (pubId) await unpublish(pubId);
      setAt(null);
      setPubId(null);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  }

  return (
    <section className="mix-publish">
      <h2 className="h3">The Mix</h2>
      {at !== null ? (
        <p className="small">
          <Icon name="check" size={16} /> Published in <a href={href({ name: "mix", id: pubId ?? "" })}>The Mix</a>
          {anonymous ? " anonymously" : ""}.{" "}
          {changed && (
            <button className="link-btn small" disabled={busy} onClick={() => setOpen(true)}>
              Update with my changes
            </button>
          )}{" "}
          <button className="link-btn small" disabled={busy} onClick={takeOut}>
            Take it out
          </button>
        </p>
      ) : !open ? (
        <button className="btn" onClick={() => setOpen(true)}>
          <Icon name="share" size={18} /> Publish to The Mix
        </button>
      ) : null}
      {open && (
        <div className="plan-card">
          {needsRewrite && (
            <div className="callout small mix-copyright">
              <p>
                <strong>This came from {originLabel(recipe.origin)}.</strong> The author's writing is theirs, so The Mix only takes a version
                in fresh wording: Cardamix rewrites the steps (same dish, amounts and method), keeps the ingredient list, and credits the book.
              </p>
              {!rewritten ? (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      const { rewriteForMix } = await loadRewrite();
                      const r = await rewriteForMix(getApiKey(), applySwaps(recipe), recipe.origin);
                      setRewritten(r);
                      setTitle(r.title);
                    } catch (e) {
                      setError(errText(e));
                    }
                    setBusy(false);
                  }}
                >
                  {busy ? "Rewriting…" : "Rewrite in my own words"}
                </button>
              ) : (
                <details open>
                  <summary>The version that will be published</summary>
                  <ol className="small">
                    {rewritten.steps.map((s, i) => (
                      <li key={i}>{s.segments.map((g) => g.text).join("")}</li>
                    ))}
                  </ol>
                  <p className="muted small">{rewritten.notes}</p>
                </details>
              )}
              <button
                className="link-btn small"
                disabled={busy}
                onClick={async () => {
                  if (!confirm("Is this recipe your own writing (you wrote it, not the cookbook's author)? Publishing someone else's cookbook text isn't allowed.")) return;
                  await saveRecipe({ ...recipe, ownWriting: true, updatedAt: Date.now() });
                  setOwn(true);
                }}
              >
                It's my own writing
              </button>
            </div>
          )}
          <p className="small">
            {recipe.source ? (
              <>
                This recipe came from <strong>{host(recipe.source)}</strong>, so The Mix will show its title and a link to the original —
                not the recipe itself.
              </>
            ) : (
              <>
                Anyone using Cardamix will be able to see this recipe (as you cook it, with your swaps), the name below and when you
                published it. Your photos and notes stay private.
              </>
            )}
          </p>
          <label className="field">
            <span>Recipe name</span>
            <input className="text-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="check-line">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            <span>
              Publish anonymously
              <span className="muted small"> — shown as “by {ANONYMOUS_NAME}”. Nobody can tell it's yours.</span>
            </span>
          </label>
          {!anonymous && (
            <label className="field">
              <span>Your name (shown as the cook)</span>
              <input className="text-input" value={name} maxLength={40} placeholder="e.g. Grandma Carlson's Kitchen" onChange={(e) => setName(e.target.value)} />
              <span className="muted small">Shown as “by …” on your recipes in The Mix. It's remembered for next time.</span>
            </label>
          )}
          <p className="muted small">
            By publishing you agree to the <a href={href({ name: "terms" })}>rules for The Mix</a>: recipes only, nothing offensive, no spam,
            and only what you have the right to share.
          </p>
          <div className="button-row">
            <button className="btn primary" disabled={busy || (!anonymous && !name.trim()) || !title.trim() || (needsRewrite && !rewritten)} onClick={publish}>
              {busy ? "Publishing…" : at !== null ? "Update" : "Publish"}
            </button>
            <button className="btn" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <div className="callout error small">{error}</div>}
    </section>
  );
}
