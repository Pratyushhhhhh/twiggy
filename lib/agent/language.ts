/**
 * What the user said, read by code instead of by the model.
 * Diet and allergens can only get STRICTER than the profile, so a misread is safe.
 * The price limit is the user's own, so they can change it at any time.
 */
import { ALLERGEN_WORDS, normalizeAllergens, type Diet } from "../domain";

export type Stated = { allergens: string[]; diet: Diet | null; hardCap: number | null; /** The user said the budget changed, but not to what. */ budgetUnclear: boolean };
export const NOTHING_STATED: Stated = { allergens: [], diet: null, hardCap: null, budgetUnclear: false };

const allergenWord = `(?:${Object.keys(ALLERGEN_WORDS).sort((a, b) => b.length - a.length).join("|")})(?:s|es)?`;
/** One or more allergens joined by commas, "or", "and": "peanuts, soy or dairy". */
const allergenList = `((?:any\\s+)?${allergenWord}(?:\\s*(?:,|/|or|and|&)\\s*(?:or\\s+|and\\s+)?${allergenWord})*)\\b`;
const ALLERGY_PATTERNS = [
  new RegExp(`\\b(?:no|without|avoid|allerg(?:ic|y) to|intolerant to|can'?t (?:eat|have)|cannot (?:eat|have)|don'?t eat)\\s+${allergenList}`, "gi"),
  new RegExp(`\\b(${allergenWord})(?:\\s+|-)(?:free|allergy|allergic|intolerant|intolerance)\\b`, "gi"),
];
const CAP_PATTERN = /(?:\b(?:under|below|within|less than|max(?:imum)?|up ?to|at most|not more than)\s*(?:₹|rs\.?|inr|rupees)?\s*|<\s*₹?\s*)(\d[\d,]*)(?!\s*(?:min|hour|hr|km|star|people|items?|\d))\b|\b(\d[\d,]*)\s*(?:₹|rs\.?|rupees|rupaye)?\s*(?:se kam|ke andar|ke niche|tak)\b/gi;
const CAP_REMOVED = /\b(?:no (?:budget|limit)|any (?:budget|price)|forget the (?:budget|limit)|ignore the (?:budget|limit)|(?:ok|okay|fine) to go over|go over (?:the )?(?:budget|limit)|(?:budget|limit) (?:is )?(?:not an? (?:issue|problem)|unlimited)|unlimited budget|price doesn'?t matter)\b/i;

const AMOUNT = "(\\d[\\d,]*)(k)?\\b(?!\\s*(?:min|hour|hr|km|star|people|items?))";
/** "my budget now is 300", "raise it to 500", "300 ka budget". */
const CAP_CHANGED = [
  new RegExp(`\\b(?:budget|limit)\\b[^\\d.?!]{0,30}${AMOUNT}`, "i"),
  new RegExp(`\\b(?:raise|increase|make|change|set) (?:it|that)\\b[^\\d.?!]{0,10}${AMOUNT}`, "i"),
  new RegExp(`${AMOUNT}\\s*(?:₹|rs\\.?|rupees|rupaye)?\\s*(?:is |as |ka |ki )?(?:my |the |new )*budget\\b`, "i"),
];
const ANY_AMOUNT = new RegExp(AMOUNT, "i");
const ONLY_AMOUNT = new RegExp(`^\\W*(?:(?:ok|okay|yes|to|around|about|haan|rs\\.?|inr)\\W*)*${AMOUNT}\\W*(?:rs\\.?|rupees|rupaye|max|hai|now)?\\W*$`, "i");
const MORE = "(?:increas|improv|rais|larg|big|huge|high|more|better|chang|extend|badh|badha|zyada|jyada|bada)\\w*";
const CAP_CHANGED_VAGUELY = new RegExp(`\\b(?:budget|limit)\\b[^.?!]{0,30}\\b${MORE}|\\b${MORE}\\b[^.?!]{0,20}\\b(?:budget|limit)\\b`, "i");
const NEGATED = /\b(?:don'?t|do not|not|never|mat|nahi)\b/i;

const STRICTNESS: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];
export const stricterDiet = (a: Diet, b: Diet | null): Diet => (b && STRICTNESS.indexOf(b) > STRICTNESS.indexOf(a) ? b : a);

export function readConstraints(text: string, before: Stated): Stated {
  const allergens = new Set(before.allergens);
  for (const pattern of ALLERGY_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const found = m[1].toLowerCase().replace(/^any\s+/, "").split(/\s*(?:,|\/|&|\bor\b|\band\b)\s*/).filter(Boolean);
      normalizeAllergens(found).forEach((a) => allergens.add(a));
    }
  }

  let diet = before.diet;
  const say = (d: Diet) => (diet = stricterDiet(d, diet));
  if (/\bjain\b/i.test(text) && !/\b(?:not|non)[- ]jain\b/i.test(text)) say("jain");
  if (/\b(?:i'?m|i am|we'?re|we are|pure|only)\s+(?:a\s+|pure\s+)*veg(?:etarian)?\b|\bshakahari\b|\bvegetarian\b/i.test(text) && !/\bnon[- ]?veg/i.test(text)) say("veg");
  if (/\bvegan\b/i.test(text)) {
    say("veg");
    allergens.add("dairy").add("egg");
  }

  let hardCap = before.hardCap;
  if (CAP_REMOVED.test(text)) hardCap = null;
  for (const m of text.matchAll(CAP_PATTERN)) {
    const amount = Number((m[1] ?? m[2]).replace(/,/g, ""));
    if (amount >= 50) hardCap = amount; // smaller numbers are minutes, kilometres or quantities
  }
  const removed = CAP_REMOVED.test(text);
  const asked = before.budgetUnclear;
  const plain = text.replace(/\bfrom\s*(?:₹|rs\.?)?\s*\d[\d,]*/gi, ""); // "from 150 to 300" means 300
  const m = CAP_CHANGED.map((p) => p.exec(plain)).find(Boolean) ?? (asked ? ANY_AMOUNT.exec(plain) : before.hardCap ? ONLY_AMOUNT.exec(plain) : null);
  const amount = m ? Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1) : 0;
  if (amount >= 50) hardCap = amount;
  const settled = removed || amount >= 50 || hardCap !== before.hardCap;
  const budgetUnclear = !settled && CAP_CHANGED_VAGUELY.test(text) && !NEGATED.test(text);
  return { allergens: [...allergens], diet, hardCap, budgetUnclear };
}

const YES = /\b(?:yes|yeah|yep|yup|ya|ok|okay|sure|confirm|confirmed|go ahead|proceed|do it|place (?:it|the order|order|my order)|order it|haan|han|haa|ji|theek hai|thik hai|kar do|kardo|bilkul|done)\b|हाँ|हां|जी|ठीक है|कर दो/i;
const NOT_JUST_YES = /\b(?:no|not|don'?t|nahi|nahin|mat|wait|hold|but|instead|change|swap|replace|make it|add|remove|cancel|later|without|lekin|aur|only if|what|which|how|why|budget|limit|raise|increase)\b|\?|नहीं|मत|लेकिन/i;

/** True only for a clear, unconditional yes. "Yes but make it two" is an edit, not a confirmation. */
export const isClearYes = (text: string) => YES.test(text) && !NOT_JUST_YES.test(text);
