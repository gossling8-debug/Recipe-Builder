# Why things are the way they are

Short records of decisions that aren't obvious from the code — the "load-bearing walls".
Before changing one of these, read why it's there. Newest first; add one for any
Tier-3 decision.

### Recipes search also looks in your cookbooks (Dec 2026)
Searching on Recipes lists matching cookbook recipes under your own, with the cookbook's
name, and opens them directly. A cookbook's own search stays inside that cookbook. A
cookbook recipe is left out when your own copy of it (the one you shared, or a matching
recipe) is already in the results; otherwise it's shown. Anyone in a cookbook can search
it this way unless they turn Cookbooks off in Settings, even if their plan no longer
includes Cookbooks, the same as "Share to a cookbook" on a recipe. Cookbook recipes are
written by other members, so ones that aren't whole recipes are skipped. The cookbooks
are loaded once per visit, for the account signed in at the time.

### Food buying guide: written tips, matched by name, picks saved per food (Dec 2026)
The buying guide on the shopping list (`src/lib/buyingGuide.ts`) is written, well-known
guidance, not AI, so it works offline, costs nothing and says the same thing every time.
A list item gets "How to pick" when its name matches a guide food; processed forms
(paste, powder, canned, frozen, salt, grease…) and look-alikes (banana peppers, green
onions) are left out on purpose. The cook's picks (bananas: green) are saved under
`buyingPrefs`, which syncs to their other devices like other settings, and are added to the
list they share ("3 bananas (green)").

### Optional ingredients are marked by the word "optional", not a new field (Dec 2026)
An ingredient is optional when its note or name says "optional" ("chives, optional",
"paprika (optional)"). The Optional tick in the edit screen adds or removes that word.
Cardamix is told to put "optional" in the note when a recipe says so, both when reading
recipes and in Perfect it. Optional ingredients don't count as missing in "Cook with what I
have". On the shopping list they're labelled "optional", unless another recipe on the
list needs them. Why: recipes already write it this way, so recipes read from cards,
typed, shared or published in the Mix work without changing how recipes are stored or
the database rules. A new field would have needed all of those changed and old
recipes converted.

### Perfect it: replying sends the conversation in one message (Dec 2026)
When none of the suggestions is right, the cook can reply ("remove the chives, keep the
paprika optional"). The reply goes in a single request together with the earlier
exchanges: what the cook said, what was suggested and any food-safety warning. A long
conversation keeps the first exchange (the cook's goal) and the 3 most recent. It isn't
sent as a chat history. The answer keeps the same strict suggestions format, so ticking and
"Make the new version" work the same way, and the new version is written from
everything the cook asked for. Each reply is one more AI use, the same as asking
again. Why: cooks wanted something none of the suggestions offered, and starting over
lost what they had already said.

### "Combine all ingredients" is worked out by the app, not the AI (Dec 2026)
When a step says "all ingredients", "the remaining ingredients", "the rest of the ingredients"
or "everything else" (`src/lib/stepIngredients.ts`), the app lists the ones it means: those no
step names. Ones used earlier are already in; ones used later aren't part of "all" yet. Doing it in
the app works on every recipe already saved, costs nothing, and can't be undone by an AI reading
differently. Changing the reading instructions instead would only fix new readings. A wrong
list is worse than none, so it stays quiet when unsure. It only lists for steps that put things
together ("combine", "add", "stir in"…, not "Gather all ingredients"). It stays within the step's
section, and shows nothing if the section can't be told. Garnishes and "for serving" lines are
left out. Each ingredient is listed once, and the rest of a "divided" one shows as "remaining".
"All the dry ingredients" is left alone, because which ones are "dry" isn't known.

### Fixing past meals and the pantry (Dec 2026)
"Earlier this week" (Week page) and "Made it on another day…" (recipe page) mark a meal made
after the fact. Taking what it used out of the pantry is a ticked choice, with the change shown
first, because the cook may have already fixed the pantry by hand; taking it twice would be
worse than not at all. It's taken from today's pantry (we don't keep a pantry history to go
back to). Whenever Cardamix takes from the pantry for a meal, it remembers how much
(`src/lib/pantryUse.ts`, synced, kept 30 days), so undoing "made" later puts exactly that back,
added to what's there now. Restoring the old amounts instead would erase anything bought since.
An item the meal used up comes back with its dates and storage. Only that meal's "food saved"
credit is taken back, and a meal marked on an earlier day earns none (whether the food was
about to go bad then isn't known). The recipe is saved before the pantry changes, so a failed
save changes nothing and trying again can't take the food twice. Marking a day that wasn't
marked replaces any leftover record for it; clearing a recipe's history forgets its records.
The 12-hour undo right after "I made this" (or cooking mode's pantry update) still restores the
snapshot, as before, and takes only its own amounts off the record. A meal marked with "Made it today" (no pantry change), before this change,
or more than 30 days ago has nothing to put back; its undo only removes the mark.

### Perfecting a recipe: tries, Perfect it, and "What you like" (Nov 2026)
- **Tries** (`src/lib/tries.ts`): every change to a recipe keeps the version before it, so the cook
  sees where it started and goes back. Only the text is kept (no photos), because each recipe is one
  cloud document with a ~1 MB limit. The first try always stays; then the most recent, 30 in all
  and ~350 KB at most. Hand edits within 30 minutes with no note are one try, so typo fixes don't
  pile up. A new version from Perfect it starts with no stars (it hasn't been cooked); the old
  stars stay on the try it replaced, and going back brings that try's stars back. Hand edits keep
  the stars. Free, like notes and ratings.
- **Perfect it** (`src/lib/perfect.ts`, Plus): two requests. The first gets suggestions, and the
  cook ticks the ones to try. The second writes the new version with only those changes, and the
  cook sees what changes before keeping it. One request that returned finished versions would cost
  more and couldn't combine the cook's picks. The cook's title, notes and labels are kept by the
  code, not left to the AI. The server refuses this feature for free accounts already (it isn't in
  `FREE_LIMITS`).
- **"Food science yet to be discovered"**: the AI can't discover science, and presenting guesses as
  fact would mislead people. It may offer at most one untested idea, always labelled "Untested
  idea" and never ticked for the cook. Food safety (temperatures, raw eggs and meat, canning,
  fermenting, curing, cooling, allergens) is never an experiment.
- **"What you like"** (`src/lib/palate.ts`, synced): short notes about the cook's taste. Perfect it
  may add up to 2 per answer, only about food (never health, religion or other personal matters).
  Each is shown when it's learned and listed in Settings, where it can be removed. Used as a guide
  by Perfect it, Create and Cook with what I have. Nothing hidden is kept about anyone.
- **Not done: learning from other cooks.** It would mean using other people's data. It needs an
  opt-in, anonymous counts with a minimum group size, and a privacy-page change, and it's only
  useful once many people use Perfect it. Revisit then.
- Not testable here against the real AI (its key is only on the server).

### Your kitchen: recipes Cardamix writes may use your devices, only when they suit the dish (Nov 2026)
Setup and Settings ask which devices you have beyond the basics (air fryer, slow cooker,
Instant Pot, stand mixer, food processor, Dutch oven, grill, sous vide; `src/lib/kitchen.ts`,
synced like the avoid list). "Create a recipe" and "Cook with what I have" are told "My kitchen
also has: …" and may use one when it makes the dish easier, faster or better, never just because
it's there, and never one you didn't tick. Not used to hide or filter recipes: a recipe only
sometimes says what it needs, so filtering would hide the wrong ones. Not testable here against
the real AI (its key is only on the server).

### Amounts given only in the steps are shown beside the list line (Nov 2026)
A magazine page listed "Kosher salt and freshly ground black pepper" and "Good olive oil" with
no amounts; the steps gave them (2 Tbsp + 1 tsp salt, 1 tsp pepper, 1½ Tbsp oil), and the list
stayed empty (reported by the owner). The stored list stays exactly as the source printed it:
the pantry, costs and shopping list read the first number and unit of an amount, so writing
"2 Tbsp + 1 tsp" into it would undercount (independent review). Instead the app shows what the
steps use in front of the line like any other amount ("2 Tbsp + 1 tsp kosher salt · from the steps"), adding up amounts in the same
unit, on screen, in print and in shared text (`src/lib/stepAmounts.ts`). The reading instructions gained only
one rule: a list line naming two things the steps measure separately ("salt and pepper") becomes
two ingredients; older readings with one combined line show the amounts per thing ("salt …,
black pepper …"), never added together. The printed-cookbook PDF (server) doesn't show them yet.

### Free every scanner canvas as soon as it's used (Nov 2026)
After scanning, a user's screen went black while the app kept working underneath (they saved a
recipe blind). iPhone Safari has a small total budget for canvas memory; past it, canvases and
the screen go blank. The live scanner made a new canvas ~8 times a second while aiming and kept
three full-size frames per picture; a short test scan left 7.5 million pixels (~30 MB) behind,
and a real phone with 4K frames and longer aiming far more. Now one canvas is reused for aiming,
frames are at most 2560 px, and every temporary canvas is released (`src/lib/canvas.ts`). The
click-through test "scanning leaves no big drawing surfaces behind" checks it (under 0.5 MP).
Not reproduced on an iPhone here; this is the most likely cause, and the fix is safe either way.

### Card outlines: show nothing rather than a wrong shape (Nov 2026)
On a real phone, a card on a chair was outlined as a sliver or a lopsided slice running onto the
chair (reported by the owner). An outline is now accepted only if it's card-shaped (no corner
sharper than 60° or wider than 120°, opposite sides within 2:1, not folded over itself), doesn't
run along the border of the picture, and has a real edge along at least 70% of each side
(`src/lib/docscan.ts`). The corners are joined going round the shape, so they can't cross. If
nothing passes, the scanner shows the corners to aim at. The fallback method behind "Choose from
photos" gets the same checks.
On busy backgrounds (carpet, wood grain) a card's edges blur into the pattern, so it's also
spotted as paper: a bright, colourless area (`findPage` in `src/lib/opencv.ts`). Measured on
frames made from the owner's own carpet, cabinet and chair photos (varied in position, zoom,
angle, blur and light): with nothing in view the old finder outlined something in 42 of 300
frames and the new one in none; of cards fully in view on those backgrounds the old one found
17 of 83 correctly (and drew 23 wrong shapes), the new one 45 of 83 with no wrong shapes.
A real page in a plastic sleeve was then missed: its outline ran between the paper's and the
sleeve's edges. An edge up to 6 px across from a side now counts, and to keep patterns like
carpet out, the shape must be lighter or darker than what's around it on every side (by 25+
shades). On the same frames: the owner's page found, nothing outlined on carpet or cabinets,
cards found as before. Once found, the white aiming corners move onto the card's corners.

### Live scanner: keep the sharpest of 3 frames; no "this photo is blurry" warning (Nov 2026)
Deciding whether one photo is blurry wasn't reliable: two methods tried on test cards (dark ink,
faded pencil, big lettering, a mostly blank card, focus blur and hand shake) either flagged a
sharp real photo as soft or missed clearly blurry ones. Comparing photos of the same card is
reliable, so the scanner takes 3 frames ~90 ms apart and keeps the sharpest
(`src/lib/sharpness.ts`). The outline eases toward each new detection and only jumps to a far-off
shape when two frames agree, so a one-frame mistake never flashes up. Photos taken with the
phone's own camera or chosen from the library get no sharpness check.
Instead, when the AI says part of a photo was hard to read, its "Double-check" note offers
"Retake the photo": new photos are read into the same recipe (`src/lib/retake.ts`), keeping the
cook's star, labels, notes, dish photo and who-likes-what. The retake counts as a reading like any
other (for the free plan, a recipe add).

### App Check: watch first, turn away later (Nov 2026)
The app's Firebase settings are public, so a script could call the server as if it were the app.
App Check (reCAPTCHA Enterprise) lets the server tell the real app apart. It starts watch-only:
the server counts each request as from the app, no check, or failed check (owner dashboard), and
turns nothing away, so people on an older copy of the app or with reCAPTCHA blocked aren't locked
out. Turning requests away is a separate change, once a week of counts shows real use is all
"from the app". The site key is public like the other settings (`src/lib/firebaseConfig.ts`); the
emulator never uses it. Book PDFs open as plain links and can't carry the token: they stay
protected by the sign-in token in the link, which the server checks. (`functions/lib/appCheck.js`)

### Shrinkflation: same item, same store, a 3–30% smaller package, 3%+ more per unit (Nov 2026)
Comparing across stores would flag normal size choices (Costco's big box vs the regular one),
a shrink over 30% is a different size bought on purpose, and a price that fell as much as the
size isn't shrinkflation. Only each store's latest purchase vs the one before counts, so the
flag goes away once the package is back to its size. (`src/lib/prices.ts` shrinkBetween)

### Node 22 everywhere, and its type definitions stay on 22 (Nov 2026)
The server (`functions/package.json` engines) and the build and test workflows use Node 22, so
`.github/dependabot.yml` ignores major updates of `@types/node`. When moving to a newer Node,
change all of these together and remove that ignore rule. (The database-rules test job uses
Node 24 only because its testing library requires it.)

### Sample recipes: new accounts only, and only once the box is known to be empty (Nov 2026)
An existing account was offered the samples while its recipes were still downloading in a new
browser, and one tap added them (reported by the owner). Now an empty list counts as an empty box
only after this account's recipes have been fully downloaded here (`fullSyncAt`, set by the full
sync only — not by small uploads, and not when the download failed). Samples are offered only to
accounts created in the last 14 days, and adding them re-checks all of it. If the download stalls
or fails, the screen says so and offers "Add a recipe" instead. (INVARIANTS S4)

### Test stand-ins only inside the emulator (Nov 2026)
`*_BASE_URL` settings point the server at fake Claude, Stripe and Lulu for tests. They are
honoured only when the emulator is running *and* the project is a `demo-` project
(`functions/lib/testHooks.js`), so even copying the test settings into production can't
send payments, AI requests or print orders anywhere else. (INVARIANTS M6)

### Who likes what lives on the cook's recipes, by name (Nov 2026)
Each household member has their own recipe box, so a mark can't attach to "the same
recipe" across accounts. Names on the cook's recipes also cover children without accounts.

### Waiting cards are kept in IndexedDB (Nov 2026)
A phone can close the app at any time; photos waiting to be read are kept on the phone so
none are lost, and reading resumes on the next open. Done cards drop their photos.

### Plus → Family: amount first, charged now, only if paid (Nov 2026)
`always_invoice` with the same `proration_date` as the preview makes the charge equal the
amount shown; `pending_if_incomplete` means a declined card leaves the plan unchanged.
Previously the difference was silently added to the next bill. (INVARIANTS M4)

### Stripe webhook plus checking on open (Nov 2026)
The server re-reads a subscription from Stripe on each signed webhook message and when the
app opens. Stripe stays the source of truth; the app never decides its own plan. (M3)

### Card details only on Stripe's pages
Stripe Checkout and the billing portal handle every card. This keeps Cardamix out of
storing card data at all (PCI DSS SAQ A). (M2)

### The Mix: anonymous publishing via `mixOwners`
A published recipe has a random id and no account id; who published it is in a separate
document only that person can read. Votes go through the server so each vote stays
private. (D8)

### Database rules are closed by default
Every collection is listed explicitly; anything else is denied. Plans, AI usage,
customers, households and orders are written only by the server. (D4, M1)
