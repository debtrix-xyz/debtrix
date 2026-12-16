import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, DOMAIN_LIVE, TOKEN, buyUrl, hasGithub } from "../config/brand";

test("identity: ticker follows the chain, CA live on Pons, domain live", () => {
  assert.equal(BRAND.name, "DEBTRIX");
  assert.equal(BRAND.ticker, "DEBTRIX");
  assert.equal(BRAND.symbol, "$DEBTRIX");
  assert.equal(BRAND.domain, "debtrix.xyz");
  assert.equal(BRAND.x, "https://x.com/debtrix_xyz");
  assert.equal(hasGithub, true);
  assert.equal(BRAND.github, "https://github.com/debtrix-xyz/debtrix");
  assert.equal(BRAND.ca, "0xba1cc97283fef70208be03ac6133a012b34dd32d");
  assert.equal(TOKEN.isLive, true);
  assert.equal(TOKEN.explorerUrl, "https://robinhoodchain.blockscout.com/token/0xba1cc97283fef70208be03ac6133a012b34dd32d");
  assert.equal(buyUrl(), "https://ponsfamily.com/launchpad/0xba1cc97283fef70208be03ac6133a012b34dd32d");
  assert.equal(DOMAIN_LIVE, true);
});
