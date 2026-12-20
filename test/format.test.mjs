import { test } from "node:test";
import assert from "node:assert/strict";
import { money, price, table } from "../src/format.mjs";

test("price: zero is free, small amounts in micro-USD, larger in dollars", () => {
  assert.equal(price(0), "free");
  assert.equal(price(50), "50 µ$");
  assert.equal(price(400), "400 µ$");
  assert.equal(price(9999), "9999 µ$");
  assert.equal(price(10000), "$0.01");
  assert.equal(price(1_000_000), "$1");
  assert.equal(price(1_234_500), "$1.2345");
});

test("price: basis is shown unless it is per call or on success", () => {
  assert.equal(price(20000, "per_second"), "$0.02 / second");
  assert.equal(price(50, "per_call"), "50 µ$");
  assert.equal(price(50, "success"), "50 µ$");
});

test("price: a missing or broken amount is never shown as free", () => {
  for (const v of [undefined, null, NaN, "abc"]) {
    assert.notEqual(price(v), "free", `price(${String(v)})`);
    assert.equal(price(v), "unknown");
  }
});

test("money: spend amounts read $0, not free", () => {
  assert.equal(money(0), "$0");
  assert.equal(money(undefined), "$0");
  assert.equal(money(50), "50 µ$");
  assert.equal(money(2_000_000), "$2");
});

test("table: columns are padded to the widest cell", () => {
  const out = table([{ a: "x", b: "long value" }, { a: "longer", b: "y" }], [
    { label: "A", get: (r) => r.a },
    { label: "B", get: (r) => r.b },
  ]);
  assert.equal(out, ["A       B", "x       long value", "longer  y"].join("\n"));
});
