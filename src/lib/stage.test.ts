import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGE1_DAYS, ledgerStage, plural } from "./stage";

const base = { live: true, publishedDays: 0, disputedDays: 0, challenges: 0, readError: false };

test("plural picks the singular only for exactly one", () => {
  assert.equal(plural(1, "leaf", "leaves"), "1 leaf");
  assert.equal(plural(0, "leaf", "leaves"), "0 leaves");
  assert.equal(plural(2, "day"), "2 days");
  assert.equal(plural(1200, "day"), "1,200 days");
});

test("no address: built, not deployed", () => {
  const s = ledgerStage({ ...base, live: false });
  assert.equal(s.chip, "Built, not deployed");
  assert.doesNotMatch(s.status, /published on chain/);
});

test("deployed with no root yet never claims a published day", () => {
  const s = ledgerStage(base);
  assert.equal(s.chip, "Deployed, no day published yet");
  assert.match(s.status, /No daily root has been published yet/);
  assert.match(s.status, /0 challenges recorded/);
});

test("read error with nothing known does not claim zero days", () => {
  const s = ledgerStage({ ...base, readError: true });
  assert.doesNotMatch(s.status, /No daily root/);
  assert.match(s.status, /could not be read/);
});

test("progress follows the published day count", () => {
  assert.equal(ledgerStage({ ...base, publishedDays: 1 }).chip, `Publishing: 1 of ${STAGE1_DAYS} days`);
  assert.match(ledgerStage({ ...base, publishedDays: 1 }).status, /1 day published/);
  const done = ledgerStage({ ...base, publishedDays: STAGE1_DAYS, challenges: 1, disputedDays: 1 });
  assert.equal(done.tone, "ok");
  assert.match(done.status, /1 challenge recorded, 1 day disputed/);
});
