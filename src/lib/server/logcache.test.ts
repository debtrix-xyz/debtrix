import { test } from "node:test";
import assert from "node:assert/strict";
import { createLogCache, type LogSet } from "./logcache";

type L = { b: number };

function rig(headBlock: number) {
  let t = 1000;
  let stored: LogSet<L> | null = null;
  const calls = { head: 0, scan: 0 };
  const get = createLogCache<L>({
    load: async () => stored,
    save: async (s) => {
      stored = s;
    },
    head: async () => {
      calls.head++;
      return headBlock;
    },
    scan: async (from, to) => {
      calls.scan++;
      return { logs: from <= 5 && 5 <= to ? [{ b: 5 }] : [], gaps: [] };
    },
    blockOf: (l) => l.b,
    order: (a, b) => a.b - b.b,
    deployBlock: 1,
    maxLogs: 100,
    now: () => t,
  });
  return { get, calls, tick: (s: number) => (t += s), setHead: (n: number) => (headBlock = n), stored: () => stored };
}

test("many requests with a huge `after` cause at most one upstream read", async () => {
  const r = rig(10);
  await r.get(0); // first fill
  const base = { ...r.calls };
  await Promise.all(Array.from({ length: 200 }, () => r.get(1e12)));
  for (let i = 0; i < 50; i++) await r.get(Number.MAX_SAFE_INTEGER);
  assert.ok(r.calls.head - base.head <= 1, `head reads ${r.calls.head - base.head}`);
  assert.equal(r.calls.scan - base.scan, 0);
});

test("a real `after` within the head ends the fresh window once; forced refreshes keep a minimum gap", async () => {
  const r = rig(10);
  await r.get(0);
  r.setHead(12);
  r.tick(4); // past the head cache (3 s), inside the fresh window (12 s)
  const s1 = await r.get(12);
  assert.equal(s1.toBlock, 12);
  const scans = r.calls.scan;
  r.setHead(14);
  r.tick(1); // under the 2.5 s gap: served from cache even though 14 > 12
  const s2 = await r.get(14);
  assert.equal(s2.toBlock, 12);
  assert.equal(r.calls.scan, scans);
});

test("readAt is saved when nothing new exists, so the fresh window holds", async () => {
  const r = rig(10);
  await r.get(0);
  r.tick(20);
  await r.get(0);
  assert.equal(r.stored()!.readAt, 1020);
  const before = { ...r.calls };
  r.tick(5);
  await r.get(0);
  assert.deepEqual(r.calls, before);
});
