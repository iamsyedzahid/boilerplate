import { describe, expect, it } from "vitest";
import { escapeLike, searchSchema } from "./search";

describe("escapeLike", () => {
  it("escapes every ILIKE wildcard and the escape character", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
  it("leaves plain text alone", () => {
    expect(escapeLike("ann@example.test")).toBe("ann@example.test");
  });
});

describe("searchSchema", () => {
  it("trims and limits length", () => {
    expect(searchSchema.parse("  ann ")).toBe("ann");
    expect(searchSchema.safeParse("a".repeat(101)).success).toBe(false);
    expect(searchSchema.safeParse("   ").success).toBe(false);
  });
  it("refuses the PostgREST wildcard", () => {
    expect(searchSchema.safeParse("a*").success).toBe(false);
  });
});
