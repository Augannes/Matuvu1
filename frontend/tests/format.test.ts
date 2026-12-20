import { describe, expect, it } from "vitest";
import { centsToInput, money, parseMoney, parseWeight, percentFromBp, rate, weight } from "../src/lib/format";

describe("money", () => {
  it("formats integer cents in HTG with thin-space grouping", () => {
    expect(money(847750)).toBe("8\u202f477,50 HTG");
    expect(money(5)).toBe("0,05 HTG");
    expect(money(-123456)).toBe("-1\u202f234,56 HTG");
    expect(money(null)).toBe("—");
    expect(money(1000, "USD")).toBe("10,00 USD");
  });
});

describe("parseMoney", () => {
  it.each([
    ["1 234,56", 123456], ["1234.5", 123450], ["0,1", 10], ["8\u202f477,50 HTG", 847750], ["12", 1200], ["-3,25", -325],
  ])("parses %s", (input, cents) => expect(parseMoney(input)).toBe(cents));
  it.each(["", "abc", "1,234,56", "1.999"])("rejects %s", (input) => expect(parseMoney(input)).toBeNull());
  it("round-trips with centsToInput", () => {
    for (const c of [0, 1, 99, 100, 847750, -2500]) expect(parseMoney(centsToInput(c))).toBe(c);
  });
});

describe("weights, rates, percentages", () => {
  it("parses weights to lb x100", () => {
    expect(parseWeight("1,5")).toBe(150);
    expect(parseWeight("2")).toBe(200);
    expect(parseWeight("")).toBe(0);
    expect(parseWeight("x")).toBeNull();
    expect(weight(150)).toBe("1,50 lb");
  });
  it("formats rates and basis points", () => {
    expect(rate(1305000)).toBe("130,50");
    expect(percentFromBp(1000)).toBe("10 %");
    expect(percentFromBp(650)).toBe("6,5 %");
  });
});
