"use client";

import { useState } from "react";
import { encodeFunctionData, type Hex } from "viem";
import { CONTRACTS } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { ChainError, explain, rpcCall, waitForReceipt } from "@/lib/client";
import { explorerTx } from "@/config/brand";
import { LEDGER_ABI } from "@/lib/ledger";
import { leafFromJson, leafHash, proofFor, rootOf, ZERO32, type Leaf, type LeafJson } from "@/lib/tape/leaf";
import { rebuildDay, type DayRebuild, type FeedMap } from "@/lib/tape/rebuild";
import { rawFromRpc, type RpcTx } from "@/lib/tape/rawtx";
import { short } from "@/lib/format";

type Props = {
  day: number;
  date: string;
  feedMap: FeedMap;
  serverRoot: string;
  serverLeaves: LeafJson[];
  chain: { root: string; status: string; count: number; seizedUsd6: string; repaidUsd6: string; badDebtUsd6: string; badDebtCount: number } | null;
  ledgerLive: boolean;
  closed: boolean;
};

type Candidate = { label: string; data: Hex; verdict: "would dispute" | "consistent" | "cannot judge" | "error"; reason: string };

const enc = (fn: string, args: unknown[]) => encodeFunctionData({ abi: LEDGER_ABI, functionName: fn, args } as never);

/*
 * Rebuild in this browser, then (when the ledger has a root for the day) dry-run each challenge the evidence allows with eth_call
 * from the visitor's address. Only a dry run that would mark the day disputed can be sent, from the visitor's own wallet.
 */
export function DayCheck(p: Props) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [step, setStep] = useState<string | null>(null);
  const [mine, setMine] = useState<DayRebuild | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [sent, setSent] = useState<{ msg: string; hash?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function rebuild() {
    setBusy(true);
    setErr(null);
    setMine(null);
    try {
      const r = await rebuildDay(p.day, p.feedMap, setStep);
      setMine(r);
      setStep(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The chain could not be read just now.");
    } finally {
      setBusy(false);
    }
  }

  async function dryRun() {
    if (!p.chain) return;
    setBusy(true);
    setCands(null);
    setSent(null);
    const from = w.address ?? "0x0000000000000000000000000000000000000001";
    const leaves = p.serverLeaves.map(leafFromJson);
    const hashes = leaves.map(leafHash);
    const out: Candidate[] = [];
    const probe = async (label: string, data: Hex) => {
      try {
        await rpcCall<string>("eth_call", [{ from, to: CONTRACTS.ledger, data }, "latest"]);
        out.push({ label, data, verdict: "would dispute", reason: "The ledger accepts this evidence: sending it marks the day disputed." });
      } catch (e) {
        const why = e instanceof ChainError ? explain(e) : e instanceof Error ? e.message : "failed";
        const verdict = /NoFault|consistent/i.test(why) ? "consistent" : /cannot judge|NotDirect|not a direct/i.test(why) ? "cannot judge" : "error";
        out.push({ label, data, verdict, reason: why });
      }
    };
    try {
      const rootMatches = (leaves.length ? rootOf(hashes) : ZERO32).toLowerCase() === p.chain.root.toLowerCase();
      if (!rootMatches) {
        out.push({
          label: "Published leaves",
          data: "0x",
          verdict: "error",
          reason: "This site's leaves do not hash to the published root, so they cannot serve as evidence. A challenge needs the leaves the publisher used.",
        });
      } else {
        if (leaves.length && leaves.length <= 512) await probe(`Totals: rebuild all ${leaves.length} leaves on chain and compare the sums`, enc("challengeTotals", [p.day, leaves]));
        // Raw-transaction checks for every leaf this browser read differently from the published one.
        const differs = mine ? leaves.filter((l) => !mine.leaves.some((m) => leafHash(m) === leafHash(l))) : [];
        for (const l of differs.slice(0, 5)) {
          setStep(`Rebuilding the signed transaction ${short(l.txHash)}`);
          const t = await rpcCall<RpcTx | null>("eth_getTransactionByHash", [l.txHash]);
          if (!t) continue;
          const raw = rawFromRpc(t);
          const nb: Leaf[] = [];
          const np: Hex[][] = [];
          // Another leaf claiming the same outer liquidation (same transaction, caller, borrower and market) proves a repeat.
          const lc = (x: string) => x.toLowerCase();
          const j = leaves.findIndex((o, k) => k !== l.index && o.txHash === l.txHash && lc(o.caller) === lc(l.caller) && lc(o.borrower) === lc(l.borrower) && o.marketId === l.marketId);
          if (j >= 0) {
            nb.push(leaves[j]);
            np.push(proofFor(hashes, j));
          }
          await probe(`Transaction of leaf ${l.index} (${short(l.txHash)})`, enc("challengeRawTx", [p.day, l, proofFor(hashes, l.index), nb, np, raw]));
        }
      }
      setCands(out);
      setStep(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The dry run failed.");
    } finally {
      setBusy(false);
    }
  }

  async function send(c: Candidate) {
    if (!w.address) return open();
    try {
      setSent({ msg: "Estimating gas, then confirm in your wallet…" });
      const hash = await w.sendTransaction({ to: CONTRACTS.ledger, data: c.data });
      setSent({ msg: "Sent, waiting for the block…", hash });
      const r = await waitForReceipt(hash);
      setSent({ msg: r.ok ? "Included. The day is now marked disputed on chain." : "The challenge reverted.", hash });
    } catch (e) {
      setSent({ msg: explain(e) });
    }
  }

  const agree = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return (
    <div className="grid gap-5" data-testid="day-check">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="cx-btn primary lg" onClick={() => void rebuild()} disabled={busy || !p.closed} data-testid="day-rebuild">
          {busy && !cands ? "Reading the chain…" : "Rebuild this day in my browser"}
        </button>
        <button
          type="button"
          className="cx-btn lg"
          onClick={() => void dryRun()}
          disabled={busy || !p.chain || !p.ledgerLive}
          data-testid="day-dryrun"
          title={!p.ledgerLive ? "The ledger is not deployed yet" : !p.chain ? "No root published for this day" : undefined}
        >
          Dry-run a challenge
        </button>
      </div>
      {!p.closed ? <p className="cx-note">This UTC day has not closed yet; a root can only be published after 00:00 UTC.</p> : null}
      {!p.ledgerLive ? (
        <p className="cx-note" data-testid="day-ledger-state">
          The DebtrixLedger contract is not deployed yet, so there is no on-chain root to compare or challenge. The rebuild still works and compares with this
          site&apos;s server.
        </p>
      ) : !p.chain ? (
        <p className="cx-note" data-testid="day-ledger-state">The ledger has no root for this day yet.</p>
      ) : null}
      {step ? (
        <p className="cx-label" aria-live="polite">
          {step}
        </p>
      ) : null}
      {err ? <p className="cx-alert">{err}</p> : null}
      {mine ? (
        <div className="cx-card grid gap-2 p-5" data-testid="day-result">
          <p className="cx-label">
            Read by this browser: blocks {mine.fromBlock.toLocaleString("en-US")} to {mine.toBlock.toLocaleString("en-US")}, {mine.leaves.length} leaves
          </p>
          <p className="cx-mono text-[13px] [overflow-wrap:anywhere]" data-testid="day-root-browser">
            root {mine.leaves.length ? mine.root : ZERO32}
          </p>
          <p className={agree(mine.leaves.length ? mine.root : ZERO32, p.serverRoot) ? "cx-ok" : "cx-warn"} data-testid="day-vs-server">
            {agree(mine.leaves.length ? mine.root : ZERO32, p.serverRoot) ? "Matches this site's server." : "Differs from this site's server: the chain is the reference; please report it."}
          </p>
          {p.chain ? (
            <p className={agree(mine.leaves.length ? mine.root : ZERO32, p.chain.root) ? "cx-ok" : "cx-warn"} data-testid="day-vs-chain">
              {agree(mine.leaves.length ? mine.root : ZERO32, p.chain.root) ? "Matches the root in DebtrixLedger." : "Differs from the root in DebtrixLedger. Run the dry run to see which challenge applies."}
            </p>
          ) : null}
          <p className="text-[13px] text-[var(--color-dim)]">A matching root is not a safety guarantee for any market; it only shows the record is complete and unchanged.</p>
        </div>
      ) : null}
      {cands ? (
        <div className="grid gap-3" data-testid="day-candidates">
          {cands.length === 0 ? <p className="cx-note">No evidence to test: nothing differs from the published leaves.</p> : null}
          {cands.map((c) => (
            <div key={c.label} className="cx-card grid gap-2 p-4">
              <p className="font-medium">{c.label}</p>
              <p className={c.verdict === "would dispute" ? "cx-bad" : c.verdict === "consistent" ? "cx-ok" : "cx-warn"} data-testid="candidate-verdict">
                {c.verdict}: {c.reason}
              </p>
              {c.verdict === "would dispute" ? (
                <button type="button" className="cx-btn primary justify-self-start" onClick={() => void send(c)} data-testid="challenge-send">
                  {w.address ? "Send this challenge" : "Connect a wallet to send"}
                </button>
              ) : null}
            </div>
          ))}
          {sent ? (
            <p className="cx-note" data-testid="challenge-state">
              {sent.msg}{" "}
              {sent.hash ? (
                <a className="cx-link cx-mono" href={explorerTx(sent.hash)} target="_blank" rel="noreferrer">
                  {short(sent.hash, 10, 6)}
                </a>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
