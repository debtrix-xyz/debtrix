import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf, capacityOf, debtOf, usageOf } from "./near";

test("debt follows Morpho's virtual shares and rounds up", () => {
  // 1e6 shares of a market with 1e6 assets over 1e12 shares: 1e6 × (1e6 + 1) / (1e12 + 1e6) rounds up to 1
  assert.equal(debtOf(1_000_000n, 1_000_000n, 1_000_000_000_000n), 1n);
  assert.equal(debtOf(0n, 5n, 5n), 0n);
  assert.equal(debtOf(10n ** 18n, 10n ** 12n, 10n ** 18n), 10n ** 12n); // (1e30 + 1e18) / (1e18 + 1e6) is exact
});

test("capacity scales collateral by the oracle price (1e36) and LLTV (1e18)", () => {
  // 2 collateral units (18 dec) at an oracle price meaning 3000 loan units (6 dec) each, LLTV 86%
  const price = 3000n * 10n ** 6n * 10n ** 36n / 10n ** 18n;
  assert.equal(capacityOf(2n * 10n ** 18n, price, 86n * 10n ** 16n), 5160n * 10n ** 6n);
});

test("usage and buckets", () => {
  assert.equal(usageOf(0n, 100n), null);
  assert.equal(usageOf(5n, 0n), Infinity);
  assert.equal(usageOf(95n, 100n), 0.95);
  assert.equal(bucketOf(0.5), "lt80");
  assert.equal(bucketOf(0.85), "80");
  assert.equal(bucketOf(0.949999), "90");
  assert.equal(bucketOf(0.95), "95");
  assert.equal(bucketOf(1), "over");
  assert.equal(bucketOf(Infinity), "over");
});
