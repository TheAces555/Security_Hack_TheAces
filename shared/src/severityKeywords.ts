/**
 * Severity keywords: a weighted Hebrew word list + a deterministic scorer for report text.
 *
 * Used by the add-event form (suggests a severity), and by the analysis pipeline / AI (Team C) as ONE
 * explainable risk factor and as the fallback when the AI is unavailable. It never decides alone.
 *
 * Shared file: changing a weight changes every team's numbers. Announce it and keep the tests green
 * (server/test/severityKeywords.test.ts). Weights are a prototype assumption, tuned by Team C.
 *
 * Security: report text is untrusted. Scoring is plain matching (no regex built from input), each
 * keyword counts once, and every group is capped, so repeating "כופר" cannot push a report to critical.
 */
import type { RiskLevel } from "./labels.ts";

export const KEYWORD_GROUPS = ["attack", "service", "scale", "state"] as const;
export type KeywordGroup = (typeof KEYWORD_GROUPS)[number];

export const KEYWORD_GROUP_HE: Record<KeywordGroup, string> = {
  attack: "סוג התקיפה",
  service: "שירות שנפגע",
  scale: "היקף",
  state: "מצב האירוע",
};

export interface SeverityKeyword {
  /** Display form (Hebrew). */
  term: string;
  /** Other spellings / inflections. A phrase is several words separated by spaces. */
  aliases?: string[];
  /** Points added to the score; negative lowers it (e.g. "נחסם", "תרגיל"). */
  weight: number;
  group: KeywordGroup;
}

/** Sum of one group's hits is clamped to [min, max] before the groups are added. */
export const GROUP_LIMITS: Record<KeywordGroup, { min: number; max: number }> = {
  attack: { min: 0, max: 40 },
  service: { min: 0, max: 35 },
  scale: { min: 0, max: 20 },
  state: { min: -50, max: 10 },
};

/** Score → suggested severity. */
export const KEYWORD_THRESHOLDS: { level: RiskLevel; min: number }[] = [
  { level: "critical", min: 70 },
  { level: "high", min: 45 },
  { level: "medium", min: 20 },
  { level: "low", min: 0 },
];

export const SEVERITY_KEYWORDS: SeverityKeyword[] = [
  // --- attack: what happened (Challenge 3 attack scenarios) ---
  { term: "כופר", aliases: ["כופרה", "ransomware", "קבצים מוצפנים", "מוצפנים", "הוצפנו"], weight: 35, group: "attack" },
  { term: "חדירה", aliases: ["פריצה", "נפרץ", "נפרצה", "נפרצו", "השתלטות", "השתלט", "השתלטו"], weight: 25, group: "attack" },
  { term: "השבתה", aliases: ["הושבת", "הושבתה", "הושבתו", "מושבת", "מושבתת", "מושבתים", "קריסה", "קרס", "קרסה", "קרסו"], weight: 25, group: "attack" },
  { term: "דליפת מידע", aliases: ["דליפה", "דלף", "דלפו", "זליגת מידע", "פרטים אישיים", "פרטי תושבים"], weight: 25, group: "attack" },
  { term: "מערכת שליטה", aliases: ["מערכות שליטה", "scada", "בקרים", "iot"], weight: 20, group: "attack" },
  { term: "מניעת שירות", aliases: ["dos", "ddos", "הצפה", "הצפת"], weight: 20, group: "attack" },
  { term: "זיוף", aliases: ["מזויף", "מזויפת", "מזויפות", "deepfake", "התחזות", "מתחזה", "דיסאינפורמציה"], weight: 15, group: "attack" },
  { term: "פישינג", aliases: ["phishing", "דיוג"], weight: 10, group: "attack" },
  { term: "שיבוש", aliases: ["שיבושים", "תקלה", "תקלות", "לא מגיב", "לא מגיבים", "לא מגיבה"], weight: 10, group: "attack" },

  // --- service: what it hurts for residents ---
  { term: "בית חולים", aliases: ["בתי חולים", "חדר מיון", "מד״א", "אמבולנס", "אמבולנסים"], weight: 30, group: "service" },
  { term: "אספקת מים", aliases: ["מים", "תחנת שאיבה", "תחנות שאיבה", "תחנות השאיבה", "מאגר מים"], weight: 25, group: "service" },
  { term: "חשמל", aliases: ["הפסקת חשמל", "שנאי", "תחנת משנה"], weight: 25, group: "service" },
  { term: "רמזורים", aliases: ["רמזור", "בקרי רמזורים", "צומת", "צמתים"], weight: 20, group: "service" },
  { term: "מוקד 106", aliases: ["106", "מוקד העירוני", "מוקד עירוני", "מוקד חירום"], weight: 20, group: "service" },
  { term: "פינוי", aliases: ["צירי פינוי", "ציר פינוי", "להתפנות", "התפנות"], weight: 15, group: "service" },
  { term: "תקשורת", aliases: ["סלולר", "טלפוניה", "אינטרנט", "קווי טלפון"], weight: 15, group: "service" },
  { term: "גבייה", aliases: ["תשלום", "תשלומים", "ארנונה", "אתר העירייה"], weight: 10, group: "service" },
  { term: "מצלמות", aliases: ["מצלמה", "מצלמות אבטחה"], weight: 10, group: "service" },
  { term: "חינוך", aliases: ["בית ספר", "בתי ספר", "גנים"], weight: 10, group: "service" },

  // --- scale: how many are affected / is it growing ---
  { term: "נפגעים", aliases: ["פצועים", "הרוגים"], weight: 20, group: "scale" },
  { term: "כל העיר", aliases: ["ברחבי העיר", "כלל העיר", "כלל התושבים"], weight: 20, group: "scale" },
  { term: "אלפי", aliases: ["אלפים", "רבבות"], weight: 15, group: "scale" },
  { term: "התפשטות", aliases: ["מתפשט", "מתפשטת", "מתפשטים", "התפשט", "מתרחב", "מתרחבת"], weight: 12, group: "scale" },
  { term: "עשרות", aliases: ["מאות"], weight: 8, group: "scale" },

  // --- state: is it urgent, contained, or not real ---
  { term: "דחוף", aliases: ["מיידי", "בהול"], weight: 10, group: "state" },
  { term: "ניסיון", aliases: ["ניסיונות", "חשד"], weight: -10, group: "state" },
  { term: "נחסם", aliases: ["נחסמה", "נחסמו", "נבלם", "נבלמה", "בודד", "בודדה", "בודדו"], weight: -15, group: "state" },
  { term: "טופל", aliases: ["טופלה", "הוסר", "הוסרה", "שוחזר", "שוחזרה", "חזר לפעול", "חוזר לפעול"], weight: -20, group: "state" },
  { term: "תרגיל", aliases: ["בדיקה מתוכננת", "סימולציה"], weight: -50, group: "state" },
];

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

const FINAL_LETTERS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
/** One-letter Hebrew prefixes (ו, ה, ב, ל, מ, ש, כ); up to two may stack ("ובכופר", "שהמים"). */
const PREFIXES = new Set(["ו", "ה", "ב", "ל", "מ", "ש", "כ"]);

/** Lower-case, drop niqqud and geresh/gershayim, unify final letters, split on anything else. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[֑-ׇ]/g, "") // niqqud and cantillation
    .replace(/[״׳"'`]/g, "") // מד״א → מדא
    .replace(/[ךםןףץ]/g, (c) => FINAL_LETTERS[c] ?? c)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** True when `token` is `word`, optionally behind up to two Hebrew prefixes. */
function tokenMatches(token: string, word: string): boolean {
  if (token === word) return true;
  for (let i = 1; i <= 2 && i < token.length; i++) {
    if (!PREFIXES.has(token[i - 1]!)) return false;
    if (token.slice(i) === word) return true;
  }
  return false;
}

function phraseAt(tokens: string[], start: number, phrase: string[]): boolean {
  if (start + phrase.length > tokens.length) return false;
  return phrase.every((w, j) => tokenMatches(tokens[start + j]!, w));
}

interface CompiledKeyword {
  keyword: SeverityKeyword;
  phrases: string[][];
}

const COMPILED: CompiledKeyword[] = SEVERITY_KEYWORDS.map((k) => ({
  keyword: k,
  phrases: [k.term, ...(k.aliases ?? [])].map(tokenize).filter((p) => p.length > 0),
}));

export interface KeywordHit {
  term: string;
  group: KeywordGroup;
  weight: number;
}

export interface KeywordScore {
  /** 0–100. */
  score: number;
  level: RiskLevel;
  /** Each keyword at most once, strongest first. */
  hits: KeywordHit[];
}

/** Deterministic severity estimate for free text (title + description). Pure; safe on untrusted input. */
export function scoreText(text: string, keywords: readonly SeverityKeyword[] = SEVERITY_KEYWORDS): KeywordScore {
  const compiled = keywords === SEVERITY_KEYWORDS ? COMPILED : keywords.map((k) => ({ keyword: k, phrases: [k.term, ...(k.aliases ?? [])].map(tokenize).filter((p) => p.length > 0) }));
  const tokens = tokenize(text.slice(0, 5000));
  const hits: KeywordHit[] = [];

  for (const { keyword, phrases } of compiled) {
    const found = phrases.some((p) => tokens.some((_, i) => phraseAt(tokens, i, p)));
    if (found) hits.push({ term: keyword.term, group: keyword.group, weight: keyword.weight });
  }

  let score = 0;
  for (const group of KEYWORD_GROUPS) {
    const sum = hits.filter((h) => h.group === group).reduce((a, h) => a + h.weight, 0);
    const { min, max } = GROUP_LIMITS[group];
    score += Math.min(max, Math.max(min, sum));
  }
  score = Math.min(100, Math.max(0, score));

  const level = KEYWORD_THRESHOLDS.find((t) => score >= t.min)?.level ?? "low";
  hits.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  return { score, level, hits };
}
