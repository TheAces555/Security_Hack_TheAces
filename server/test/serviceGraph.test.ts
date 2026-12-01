import { describe, expect, it } from "vitest";
import { createsCycle } from "../src/admin/serviceGraph.ts";

const list = [
  { key: "power", depends_on: [] },
  { key: "net", depends_on: ["power"] },
  { key: "hotline", depends_on: ["net"] },
];

describe("createsCycle", () => {
  it("detects direct, indirect and self loops", () => {
    expect(createsCycle(list, "power", ["net"])).toBe(true);
    expect(createsCycle(list, "power", ["hotline"])).toBe(true);
    expect(createsCycle(list, "net", ["net"])).toBe(true);
  });
  it("allows ordinary dependencies and a new service", () => {
    expect(createsCycle(list, "hotline", ["net", "power"])).toBe(false);
    expect(createsCycle(list, "new", ["hotline"])).toBe(false);
  });
});
