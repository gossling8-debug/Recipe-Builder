/**
 * The food buying guide on the shopping list: how to pick good meat, seafood, produce
 * and eggs, and the cook's own preferences ("bananas: green"), which show next to the
 * matching item on the list and in the list they share. Written, well-established
 * guidance (no AI), so it works offline and says the same thing every time.
 */
export interface GuideChoice {
  id: string;
  label: string;
}
export interface GuideItem {
  id: string;
  name: string;
  /** Shopping-list names this item is about (lowercase). */
  match: RegExp;
  /** Names that match but are a different food (banana peppers). */
  skip?: RegExp;
  tips: string[];
  /** Things people prefer differently; the cook's pick is saved. */
  prefer?: { question: string; choices: GuideChoice[] };
}
export interface GuideSection {
  title: string;
  items: GuideItem[];
}

const c = (id: string, label: string): GuideChoice => ({ id, label });

export const GUIDE: GuideSection[] = [
  {
    title: "Meat and poultry",
    items: [
      {
        id: "steak",
        name: "Steak",
        match: /\b(steaks?|rib ?eye|sirloin|new york strip|strip loin|filet mignon|tenderloin|t-bone|porterhouse|flank|skirt|flat iron|tri-tip)\b/,
        tips: [
          "USDA grades go Prime (most marbling), then Choice, then Select (leanest).",
          "Look for fine, even white flecks of fat through the meat (marbling): that's flavor and juiciness.",
          "Bright cherry-red. Vacuum-packed beef looks purplish and turns red once opened: that's normal.",
          "Firm, not slimy, with little liquid in the package. Thicker cuts (1–1½ inches) are easier to cook evenly.",
        ],
        prefer: { question: "How do you like it?", choices: [c("lean", "Leaner"), c("marbled", "Well-marbled")] },
      },
      {
        id: "groundBeef",
        name: "Ground beef",
        match: /\bground (beef|chuck|sirloin|round)\b|\bhamburger meat\b/,
        tips: [
          "The label gives lean to fat, e.g. 80/20. More fat is juicier (burgers, meatballs); leaner suits tacos and sauces.",
          "Red on the outside. The inside can be grayish-brown where air didn't reach: that's normal.",
          "Skip packages that are gray or brown all over, smell sour, or feel sticky. Check the date and buy it last.",
        ],
        prefer: { question: "Which mix?", choices: [c("93", "93/7"), c("85", "85/15"), c("80", "80/20")] },
      },
      {
        id: "chicken",
        name: "Chicken",
        match: /\bchicken\b/,
        tips: [
          "Pink, plump meat with no gray patches. Skin color (cream to yellow) comes from the feed, not quality.",
          "Cold, sealed package with little liquid. No smell, or only a faint one; sour or sulfur means no.",
          "Very large breasts with white stripes can be tough and stringy; medium ones are often more tender.",
        ],
      },
      {
        id: "pork",
        name: "Pork",
        match: /\bpork\b|\bpork chops?\b/,
        tips: [
          "Pinkish-red meat with firm, white fat; a little marbling adds flavor.",
          "Avoid meat that's pale, soft and sitting in liquid: it tends to cook up dry.",
        ],
      },
      {
        id: "bacon",
        name: "Bacon",
        match: /\bbacon\b/,
        tips: ["Look through the window for an even mix of lean and fat across the slices.", "Thick-cut holds up better in the oven and on sandwiches."],
        prefer: { question: "Which slices?", choices: [c("thin", "Regular"), c("thick", "Thick-cut")] },
      },
    ],
  },
  {
    title: "Seafood",
    items: [
      {
        id: "fish",
        name: "Fish",
        match: /\b(fish|salmon|cod|tilapia|halibut|trout|tuna steaks?|mahi|snapper|sea bass|haddock|catfish|swordfish)\b/,
        tips: [
          "It should smell like clean sea water, not fishy or sour.",
          "Firm flesh that springs back when pressed; moist and shiny, with no dry or browning edges.",
          "Whole fish: clear, bulging eyes and bright red gills.",
          "Frozen-at-sea fish is often as good as “fresh”, which has frequently been frozen and thawed already.",
        ],
      },
      {
        id: "shrimp",
        name: "Shrimp",
        match: /\b(shrimp|prawns?)\b/,
        tips: [
          "Most “fresh” shrimp was frozen; buying frozen lets you thaw it when you need it.",
          "Firm and slightly see-through, with no black spots or ammonia smell.",
          "The count (e.g. 21/25) is how many make a pound: lower numbers are bigger shrimp.",
        ],
        prefer: { question: "How do you buy it?", choices: [c("shell", "Shell-on"), c("peeled", "Peeled and deveined")] },
      },
    ],
  },
  {
    title: "Fruit",
    items: [
      {
        id: "banana",
        name: "Bananas",
        match: /\bbananas?\b/,
        skip: /\bbanana peppers?\b/,
        tips: [
          "Green-tipped bananas ripen in 2–4 days on the counter; a paper bag speeds it up.",
          "Brown spots mean sweeter and softer: great for baking.",
          "Skip split skins and mushy, very dark patches.",
        ],
        prefer: { question: "How ripe?", choices: [c("green", "Green"), c("yellow", "Yellow"), c("spotty", "Spotty")] },
      },
      {
        id: "avocado",
        name: "Avocados",
        match: /\bavocados?\b/,
        tips: [
          "Press gently near the stem: a ripe one gives a little; mushy is overripe.",
          "Flick off the little stem cap: green underneath is good, brown is past its best.",
          "Hass avocados darken as they ripen. Firm ones ripen in 2–5 days on the counter.",
        ],
        prefer: { question: "When will you use them?", choices: [c("firm", "Firm, to ripen at home"), c("ready", "Ready to eat")] },
      },
      {
        id: "apple",
        name: "Apples",
        match: /\bapples?\b/,
        tips: ["Firm, with no soft spots, bruises or wrinkled skin.", "Color depends on the variety, not ripeness."],
        prefer: { question: "Which kind?", choices: [c("tart", "Tart (e.g. Granny Smith)"), c("sweet", "Sweet (e.g. Fuji, Gala)")] },
      },
      {
        id: "berries",
        name: "Berries",
        match: /\b(berries|strawberr(y|ies)|blueberr(y|ies)|raspberr(y|ies)|blackberr(y|ies))\b/,
        tips: [
          "Check the bottom of the box for juice stains or mold.",
          "Plump, bright and dry. Strawberries should be red right up to the stem: they don't ripen after picking.",
          "Wash just before eating, not before storing.",
        ],
      },
      {
        id: "cantaloupe",
        name: "Cantaloupe and honeydew",
        match: /\b(cantaloupe|honeydew|muskmelon)\b/,
        tips: [
          "Heavy for its size.",
          "Cantaloupe: a sweet smell at the stem end, and tan (not green) under raised netting.",
          "Honeydew: slightly waxy skin and a little give at the end opposite the stem.",
        ],
      },
      {
        id: "watermelon",
        name: "Watermelon",
        match: /\bwatermelons?\b/,
        tips: ["Heavy for its size, with a dull rather than shiny skin.", "A creamy-yellow patch where it rested on the ground means it ripened in the field."],
      },
      {
        id: "citrus",
        name: "Lemons and limes",
        match: /\b(lemons?|limes?)\b/,
        tips: ["Heavy for their size means juicier.", "Smooth, thin, glossy skin that gives slightly when squeezed."],
      },
      {
        id: "peach",
        name: "Peaches and nectarines",
        match: /\b(peach(es)?|nectarines?)\b/,
        tips: [
          "Fragrant, and gives slightly near the stem.",
          "Look at the background color: yellow or gold, not green. The red blush is the variety, not ripeness.",
        ],
        prefer: { question: "How ripe?", choices: [c("firm", "Firm"), c("ripe", "Ripe and soft")] },
      },
    ],
  },
  {
    title: "Vegetables",
    items: [
      {
        id: "tomato",
        name: "Tomatoes",
        match: /\btomato(es)?\b/,
        tips: [
          "Heavy for their size, smooth, and fragrant at the stem.",
          "Deep, even color with a slight give. Keep them on the counter: the fridge dulls their flavor.",
        ],
        prefer: { question: "How ripe?", choices: [c("firm", "Firm"), c("ripe", "Soft and ripe")] },
      },
      {
        id: "onion",
        name: "Onions",
        match: /\b(onions?|shallots?)\b/,
        skip: /\b(green|spring) onions?\b/,
        tips: ["Firm, with dry, papery skins.", "Skip ones that are sprouting, soft or damp at the neck."],
      },
      {
        id: "garlic",
        name: "Garlic",
        match: /\bgarlic\b/,
        tips: ["Firm, tight heads with no soft or shriveled cloves.", "Green sprouts taste bitter; fresher heads have none."],
      },
      {
        id: "potato",
        name: "Potatoes",
        match: /\bpotato(es)?\b/,
        tips: [
          "Firm and smooth, with no sprouts or soft spots.",
          "Skip green patches: they taste bitter and can upset your stomach. Cut away any small ones.",
        ],
      },
      {
        id: "greens",
        name: "Lettuce and leafy greens",
        match: /\b(lettuce|romaine|spinach|kale|arugula|greens|chard|cabbage)\b/,
        tips: ["Crisp and bright, with no wilting, slimy leaves or brown edges.", "In bags and boxes, look for wet or mushy bits."],
      },
      {
        id: "corn",
        name: "Corn on the cob",
        match: /\b(corn on the cob|ears? of corn|sweet corn|corn)\b/,
        tips: [
          "Bright green husks wrapped tight, slightly damp.",
          "Silk at the top brown and a little sticky, not dry or black.",
          "Feel through the husk for plump kernels all the way to the tip.",
        ],
      },
      {
        id: "pepper",
        name: "Bell peppers",
        match: /\b(bell peppers?|(red|green|yellow|orange) peppers?)\b/,
        tips: ["Firm, glossy and heavy, with no wrinkles or soft spots.", "Red, yellow and orange are riper, sweeter versions of green."],
      },
      {
        id: "broccoli",
        name: "Broccoli and cauliflower",
        match: /\b(broccoli|cauliflower)\b/,
        tips: ["Tight, compact heads with no yellowing or dark spots.", "Firm stalks that aren't hollow or split."],
      },
      {
        id: "mushroom",
        name: "Mushrooms",
        match: /\bmushrooms?\b/,
        tips: ["Firm, dry and smooth.", "Skip slimy ones or ones with dark, wet spots."],
      },
    ],
  },
  {
    title: "Eggs",
    items: [
      {
        id: "eggs",
        name: "Eggs",
        match: /\beggs?\b/,
        tips: [
          "Open the carton: no cracked or dirty eggs.",
          "Check the date on the carton.",
          "Grade AA eggs have slightly firmer whites than Grade A; both are fine. Shell color doesn't change taste or nutrition.",
        ],
      },
    ],
  },
];

// Not what the guide is about: tomato paste, garlic powder, chicken broth, frozen corn…
const NOT_FRESH =
  /\b(frozen|canned|can of|dried|powder|powdered|paste|sauce|juice|zest|extract|broth|stock|bouillon|chips|flakes|puree|purée|jam|jelly|ketchup|salsa|soup|seasoning|oil|vinegar|meal|flour|starch|syrup|cream of|bread|cake|pie|mix|tortillas?|noodles|pasta|jarred|roasted|cider|lemon pepper|crackers|bits|rinds|salt|grease|drippings)\b/;

/** The guide entry for a shopping-list item, if there is one. */
export function guideFor(name: string): GuideItem | null {
  const s = name.toLowerCase();
  if (NOT_FRESH.test(s)) return null;
  for (const sec of GUIDE) for (const it of sec.items) if (it.match.test(s) && !it.skip?.test(s)) return it;
  return null;
}

// ---------- the cook's preferences ----------
const KEY = "recipe-builder.buyingPrefs"; // synced between devices (stateSync.ts)

export function loadPrefs(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Saves (or, with null, clears) the cook's pick for one item. */
export function setPref(itemId: string, choiceId: string | null): Record<string, string> {
  const next = { ...loadPrefs() };
  if (choiceId) next[itemId] = choiceId;
  else delete next[itemId];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* this visit only */
  }
  window.dispatchEvent(new Event("buying-prefs-changed"));
  return next;
}

/** The cook's pick for an item, as words ("Green"), if they've made one. */
export function prefLabel(item: GuideItem, prefs: Record<string, string>): string | null {
  const id = prefs[item.id];
  return item.prefer?.choices.find((ch) => ch.id === id)?.label ?? null;
}

/** "bananas" → "Green", for the shopping list and the list you share. */
export function prefFor(name: string, prefs: Record<string, string>): string | null {
  const it = guideFor(name);
  return it ? prefLabel(it, prefs) : null;
}
