"use client";

import { useState } from "react";
import { LIQUIDATE_TOPIC, MORPHO } from "@/config/chainfacts";
import { rpcCall } from "@/lib/client";
import { amount, spct, usdc } from "@/lib/format";
import type { LiquidateLog } from "@/lib/tape/chain";
import { rebuildOne, type FeedMap } from "@/lib/tape/rebuild";
import type { Row } from "@/lib/tape/model";

/* Paste a transaction hash: this tab reads its receipt and rebuilds every Liquidate event in it. */
export function TxLookup({ feedMap }: { feedMap: FeedMap }) {
  const [hash, setHash] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const h = hash.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(h)) return setMsg("A transaction hash is 0x followed by 64 hex characters.");
    setBusy(true);
    setRows(null);
    setMsg("Reading the receipt…");
    try {
      const r = await rpcCall<{ logs: (LiquidateLog & { address: string })[] } | null>("eth_getTransactionReceipt", [h]);
      if (!r) return setMsg("No receipt for that hash on Robinhood Chain.");
      const liq = r.logs.filter((l) => l.address.toLowerCase() === MORPHO && l.topics[0]?.toLowerCase() === LIQUIDATE_TOPIC);
      if (!liq.length) return setMsg("That transaction has no Morpho Blue Liquidate event.");
      const out: Row[] = [];
      for (const l of liq) {
        const row = await rebuildOne(l, feedMap, setMsg);
        if (row) out.push(row);
      }
      setRows(out);
      setMsg(`${out.length} liquidation${out.length === 1 ? "" : "s"} in this transaction, read by this browser.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "The chain could not be read just now.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <form onSubmit={(e) => void go(e)} className="flex flex-col gap-3 sm:flex-row" data-testid="tx-lookup">
        <label className="sr-only" htmlFor="txh">
          Transaction hash
        </label>
        <input id="txh" className="cx-field cx-mono flex-1" placeholder="0x… transaction hash" value={hash} onChange={(e) => setHash(e.target.value)} spellCheck={false} />
        <button className="cx-btn dark lg" disabled={busy} type="submit">
          {busy ? "Reading…" : "Read it"}
        </button>
      </form>
      {msg ? (
        <p className="text-[14px] font-medium" aria-live="polite" data-testid="tx-lookup-msg">
          {msg}
        </p>
      ) : null}
      {rows?.length ? (
        <div className="panel grid gap-2 rounded-[5px] bg-black/85 p-4 text-[14px]">
          {rows.map((r) => (
            <p key={r.key} className="cx-mono">
              {amount(r.seized, r.collateral.label)} seized ({usdc(r.seizedUsd)}) for {amount(r.repaid, r.loan.label)} ({usdc(r.repaidUsd)}), discount{" "}
              {r.discount === null ? "n/a" : spct(r.discount)}
              {r.hasBadDebt ? `, bad debt ${amount(r.badDebt, r.loan.label)}` : ""}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
