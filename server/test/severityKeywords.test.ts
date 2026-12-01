import { describe, expect, it } from "vitest";
import { scoreText, tokenize } from "@ccc/shared";

const terms = (text: string) => scoreText(text).hits.map((h) => h.term);

describe("tokenize", () => {
  it("drops niqqud and gershayim, unifies final letters", () => {
    expect(tokenize("מַיִם מד״א")).toEqual(["מימ", "מדא"]);
  });
});

describe("scoreText: matching", () => {
  it("matches words behind Hebrew prefixes", () => {
    expect(terms("התקפה ובכופר על השרתים")).toContain("כופר");
    expect(terms("פגיעה במים")).toContain("אספקת מים");
  });
  it("matches phrases, with a prefix on any word", () => {
    expect(terms("עומס לכיוון בית החולים")).toContain("בית חולים");
    expect(terms("השבתת המוקד העירוני")).toContain("מוקד 106");
  });
  it("does not match a keyword inside a longer word", () => {
    expect(terms("הימים האחרונים")).not.toContain("אספקת מים");
    expect(terms("ביקור לבקר את המוקד")).toEqual([]); // "לבקר" is not "בקרים"; "מוקד" alone is not a keyword
  });
  it("counts each keyword once and caps a group (keyword stuffing)", () => {
    const r = scoreText("כופר כופר כופר כופרה ransomware קבצים מוצפנים");
    expect(r.hits).toHaveLength(1);
    expect(r.score).toBe(35);
    expect(r.level).toBe("medium");
  });
  it("returns low with no hits for unrelated or empty text", () => {
    expect(scoreText("")).toEqual({ score: 0, level: "low", hits: [] });
    expect(scoreText("ישיבת צוות שבועית").level).toBe("low");
  });
});

describe("scoreText: levels for Challenge 3 scenarios", () => {
  it.each([
    ["מתקפת כופר מתפשטת לבית החולים", "critical"],
    ["מתקפת כופר על מערכות המוקד העירוני", "high"],
    ["ניסיון חדירה למערכת השליטה של תחנות השאיבה", "high"],
    ["בקרי הרמזורים בצומת אינם מגיבים", "medium"],
    ["אתר מתחזה לתשלום ארנונה", "medium"],
    ["ניסיון פישינג לעובדי העירייה", "low"],
  ])("%s → %s", (text, level) => {
    expect(scoreText(text).level).toBe(level);
  });

  it("lowers the score when the attack was blocked or is an exercise", () => {
    const live = scoreText("כופר בבית החולים").score;
    expect(scoreText("כופר בבית החולים נבלם").score).toBeLessThan(live);
    expect(scoreText("תרגיל: כופר בבית החולים").level).toBe("low");
  });

  it("never leaves 0–100", () => {
    const all = "כופר חדירה השבתה דליפה scada ddos זיוף פישינג תקלה בית חולים מים חשמל רמזורים 106 פינוי סלולר ארנונה מצלמות בית ספר נפגעים כל העיר אלפי מתפשט עשרות דחוף";
    expect(scoreText(all).score).toBe(100);
    expect(scoreText("תרגיל טופל נחסם ניסיון").score).toBe(0);
  });
});
