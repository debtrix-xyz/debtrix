"use client";

import { useMemo, useState } from "react";
import { CHAIN, explorerAddress, explorerTx, isAddress } from "@/config/brand";
import { explain, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

const enc = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");

async function sha256Hex(hex: string) {
  const bytes = new Uint8Array(hex.replace(/^0x/, "").match(/../g)!.map((b) => parseInt(b, 16)));
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Sends the creation transaction of DebtrixLedger (code + publisher + Morpho Blue) from the owner's wallet. */
export function DeployPanel({ code, morpho }: { code: string; morpho: string }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [publisher, setPublisher] = useState("");
  const [dataSha, setDataSha] = useState<string | null>(null);
  const [state, setState] = useState<{ msg: string; hash?: string; address?: string; block?: number } | null>(null);
  const deployData = useMemo(() => (isAddress(publisher) ? `${code}${enc(publisher)}${enc(morpho)}` : null), [publisher, code, morpho]);
  async function onPublisher(v: string) {
    setPublisher(v.trim());
    setDataSha(isAddress(v.trim()) ? await sha256Hex(`${code}${enc(v.trim())}${enc(morpho)}`) : null);
  }
  async function deploy() {
    if (!deployData) return setState({ msg: "Enter the publisher address first (0x + 40 hex)." });
    if (!w.address) return open();
    if (!w.onChain) return setState({ msg: `Switch the wallet to ${CHAIN.name} first.` });
    try {
      setState({ msg: "Estimating gas, then confirm in your wallet…" });
      const hash = await w.sendTransaction({ data: deployData });
      setState({ msg: "Sent, waiting for the block…", hash });
      const r = await waitForReceipt(hash, 300_000);
      setState({ msg: r.ok ? "Deployed. Put the address, block, tx and publisher into src/config/contracts.ts (DEPLOYED)." : "The deploy reverted.", hash, address: r.contractAddress ?? undefined, block: r.blockNumber });
    } catch (e) {
      setState({ msg: explain(e) });
    }
  }
  return (
    <div className="cx-card grid gap-3 p-6">
      <h2 className="cx-h3">Deploy from the connected wallet</h2>
      <p className="text-[14.5px] text-[var(--color-muted)]">
        The publisher is fixed forever at deploy: it is the only address that can publish days. Use the publisher key&apos;s address (the key file stays
        on the server that runs keeper/publish.mjs), not the deployer. No owner: after this transaction the deployer has no power in the contract.
      </p>
      <label className="grid gap-1">
        <span className="cx-label">Publisher address</span>
        <input className="cx-field cx-mono" value={publisher} onChange={(e) => void onPublisher(e.target.value)} placeholder="0x…" spellCheck={false} data-testid="deploy-publisher" />
      </label>
      {dataSha ? (
        <p className="cx-note cx-mono text-[12.5px] [overflow-wrap:anywhere]" data-testid="deploy-data-sha">
          deploy data {(deployData!.length - 2) / 2} bytes, sha256 {dataSha} (same as `node scripts/contracts-artifacts.mjs --publisher {publisher}`)
        </p>
      ) : null}
      <button type="button" className="cx-btn primary justify-self-start" onClick={() => void deploy()} disabled={!deployData} data-testid="deploy-go">
        {w.address ? "Deploy DebtrixLedger" : "Connect wallet"}
      </button>
      {state ? (
        <div className="cx-note grid gap-1" data-testid="deploy-state">
          <span>{state.msg}</span>
          {state.hash ? (
            <a className="cx-link cx-mono [overflow-wrap:anywhere]" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
              {state.hash}
            </a>
          ) : null}
          {state.address ? (
            <a className="cx-link cx-mono" href={explorerAddress(state.address)} target="_blank" rel="noreferrer">
              {state.address} (block {state.block})
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
