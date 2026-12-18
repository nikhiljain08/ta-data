import { describe, expect, it } from "vitest";
import { ENTITY_ORDER, ENTITY_SPECS, type EntityName } from "../src/tally/entities";

const DEPS: Record<Exclude<EntityName, "companies">, EntityName[]> = {
  ledger_groups: [],
  units: [],
  stock_groups: [],
  godowns: [],
  voucher_types: [],
  stock_items: ["stock_groups", "units"],
  ledgers: ["ledger_groups"],
  vouchers: ["ledgers", "stock_items", "voucher_types", "godowns"],
  purchase_orders: ["ledgers", "stock_items", "godowns"],
};

describe("ENTITY_ORDER", () => {
  it("has every entity exactly once", () => {
    expect([...ENTITY_ORDER].sort()).toEqual(Object.keys(DEPS).sort());
    expect(new Set(ENTITY_ORDER).size).toBe(ENTITY_ORDER.length);
  });
  it("puts every dependency before its dependants (v1 FK order)", () => {
    for (const [e, deps] of Object.entries(DEPS) as [Exclude<EntityName, "companies">, EntityName[]][])
      for (const d of deps) expect(ENTITY_ORDER.indexOf(d)).toBeLessThan(ENTITY_ORDER.indexOf(e));
  });
  it("matches the v1 order ledger_groups, units, stock_groups, godowns, voucher_types, stock_items, ledgers, vouchers, purchase_orders", () => {
    expect([...ENTITY_ORDER]).toEqual(["ledger_groups", "units", "stock_groups", "godowns", "voucher_types", "stock_items", "ledgers", "vouchers", "purchase_orders"]);
  });
  it("is frozen", () => {
    expect(Object.isFrozen(ENTITY_ORDER)).toBe(true);
  });
});

describe("ENTITY_SPECS", () => {
  it("every field has at least one path and a fetch name", () => {
    for (const e of ENTITY_ORDER) for (const f of ENTITY_SPECS[e].fields) {
      expect(f.paths.length).toBeGreaterThan(0);
      expect(f.fetch).toMatch(/^[A-Za-z][A-Za-z0-9.]*$/);
    }
  });
  it("natural keys are fields of the entity", () => {
    for (const e of ENTITY_ORDER) for (const k of ENTITY_SPECS[e].key) expect(ENTITY_SPECS[e].fields.map((f) => f.out)).toContain(k);
  });
});
