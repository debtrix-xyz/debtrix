import { test } from "node:test";
import assert from "node:assert/strict";

// A local endpoint keeps the client on this one URL (no public fallback), so the fake fetch below sees every call.
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";

test("a rate limit inside a 200 answer is retried, not taken as a failed read (F-05)", async () => {
  const { isBusyBody, rpc, rpcCapped } = await import("./feeds/rpc");
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: 429, message: "Too Many Requests" } }), true);
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: -32000, message: "execution reverted" } }), false);
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => {
    n++;
    const body = n < 3 ? { jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too Many Requests" } } : { jsonrpc: "2.0", id: 1, result: "0x10" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    assert.equal(await rpc<string>("eth_blockNumber", []), "0x10");
    assert.equal(n, 3);
    n = 0;
    assert.equal(await rpcCapped<string>("eth_getLogs", [{}], 10_000, () => new Error("too large")), "0x10");
    assert.equal(n, 3);
  } finally {
    globalThis.fetch = real;
  }
});

async function answerWith(body: unknown, method = "eth_call") {
  const { rpc, RpcError, REFUSED, REVERTED, cleanRevertData } = await import("./feeds/rpc");
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
  try {
    const e = await rpc(method, []).then(
      () => null,
      (x: unknown) => x,
    );
    assert.ok(e instanceof RpcError);
    // What the relay route sends to the browser for this error.
    const reverted = e.revert && e.message === REVERTED;
    const data = reverted ? cleanRevertData(e.data) : null;
    return { e, sent: JSON.stringify({ code: reverted ? 3 : -32000, message: reverted ? REVERTED : REFUSED, ...(data ? { data } : {}) }), REFUSED, REVERTED };
  } finally {
    globalThis.fetch = real;
  }
}

test("rule 1: a code-3 revert whose message carries a URL and key sends only the fixed text and clean data", async () => {
  const { sent, REVERTED } = await answerWith({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted: https://x.alchemy.com/v2/SECRETKEY123456789012345", data: "0x1234abcd" } });
  assert.ok(!/alchemy|SECRET/i.test(sent), sent);
  assert.ok(sent.includes(REVERTED) && sent.includes("0x1234abcd"));
});

test("rule 2: any other upstream error (code -32000 with a URL) sends only the generic text, for reads and estimates", async () => {
  for (const method of ["eth_call", "eth_estimateGas", "eth_sendRawTransaction"]) {
    const { e, sent, REFUSED } = await answerWith({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "upstream https://x.alchemy.com/v2/SECRETKEY123456789012345 failed", data: "0xdead" } }, method);
    assert.equal(JSON.parse(sent).message, REFUSED);
    assert.ok(!/alchemy|SECRET|0xdead/i.test(sent), sent);
    assert.ok(!/alchemy|SECRET/i.test(e.message));
  }
});

test("rule 3: revert data that is not clean hex (or too long) is dropped", async () => {
  for (const data of ["0x12g4", "0x123", "SECRET", `0x${"ab".repeat(2100)}`]) {
    const { sent } = await answerWith({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted", data } });
    assert.equal(JSON.parse(sent).data, undefined);
  }
});
