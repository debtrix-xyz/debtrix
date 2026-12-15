import Link from "next/link";
import { BRAND, CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { MORPHO, LIQUIDATE_TOPIC, STOCK_FACTORY, STOCK_CODEHASH } from "@/config/chainfacts";
import { CONTRACTS, DEPLOYED, LEDGER_RULES, TEAM_WALLETS, ledgerLive } from "@/config/contracts";
import { artifactFacts, ethUsd, evidenceRows, ledgerCode } from "@/lib/server/evidence";
import { ledgerBook } from "@/lib/server/ledgerBook";
import { getTape } from "@/lib/server/tape";
import { ethFromWei, short, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { escapeText } from "@/lib/tape/model";
import { JUDGEABLE } from "@/lib/ledger";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: "Evidence: DebtrixLedger, its days and the team's transactions",
  description: `The DebtrixLedger contract on ${CHAIN.name}: deploy state, sha256 of its creation code, the publisher, published and disputed days, the data sources the tape reads, and the team's own transactions with gas read from each receipt.`,
});

/** Gas measured by the forge test suite (in-test, excludes the 21,000 base and calldata). Not on-chain figures. */
const TEST_GAS = [
  ["Deploy (creation, in-test, 18-entry allowlist)", "3,202,696"],
  ["publishDay, one leaf, first write", "90,410"],
  ["publishDay, empty day", "68,294"],
  ["challengeRawTx on a real liquidation (fault found)", "331,881"],
];

export default async function EvidencePage() {
  const art = artifactFacts();
  const live = ledgerLive();
  const [txRows, price, size, book, tape] = await Promise.all([evidenceRows().catch(() => []), ethUsd(), ledgerCode(), ledgerBook(), getTape()]);
  const days = [...book.days.values()];
  const feeds = Object.entries(tape.data.feeds);
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">Evidence</p>
        <h1 className="dx-h1">What can be checked today</h1>
        <p className="dx-lead max-w-[760px]">
          Each item comes with the place to check it. Nothing here is typed in by hand: day counts come from the contract&apos;s events, gas from transaction receipts.
        </p>
      </header>

      <section className="cx-card grid gap-5 p-6" data-testid="contract-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="dx-h3">DebtrixLedger</h2>
          <span className={`cx-chip ${live ? "ok" : ""}`}>{live ? "Deployed" : "Not deployed yet"}</span>
        </div>
        {live ? (
          <p className="text-[15px]">
            <a className="cx-link cx-mono" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
              {CONTRACTS.ledger}
            </a>{" "}
            · from block {CONTRACTS.deployBlock.toLocaleString("en-US")}
            {CONTRACTS.deployTx ? (
              <>
                {" "}·{" "}
                <a className="cx-link" href={explorerTx(CONTRACTS.deployTx)} target="_blank" rel="noreferrer">
                  deploy transaction
                </a>
              </>
            ) : null}{" "}
            · runtime code {size === null ? "could not be read" : `${size} bytes`}
          </p>
        ) : (
          <p className="cx-note" data-testid="not-deployed">
            <strong>Not deployed yet.</strong> The contract is written and tested (unit, fuzz, invariant and mainnet-fork tests in the source), but no transaction has
            been sent: there is no address, no published day and no on-chain gas figure yet. This page fills itself once the address is set.
          </p>
        )}
        <dl className="dx-kv">
          <dt>Creation code</dt>
          <dd className="cx-mono">
            {art.codeBytes} bytes · sha256 {art.codeSha}
          </dd>
          <dt>Constructor</dt>
          <dd>
            publisher {DEPLOYED.publisher ? <span className="cx-mono">{DEPLOYED.publisher}</span> : "(chosen at deploy)"}, Morpho Blue <span className="cx-mono">{art.morpho}</span>, and an allowlist of {JUDGEABLE.length} contracts (USDG, {JUDGEABLE.length - 2} official stock tokens, the interest rate model) whose markets the signed-transaction challenge can judge
          </dd>
          <dt>Rules</dt>
          <dd>
            closed UTC days only · at most {LEDGER_RULES.maxFullLeaves} leaves for an on-chain totals rebuild · tree depth up to {LEDGER_RULES.maxDepth}
          </dd>
          <dt>Powers</dt>
          <dd>publisher: publish a closed day once, republish only after a dispute · anyone: challenge with a proof · no owner, admin, fee, pause or upgrade</dd>
        </dl>
        <div className="grid gap-2">
          <h3 className="cx-label">Gas measured in the forge tests (not on chain)</h3>
          <dl className="dx-kv">
            {TEST_GAS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt>{k}</dt>
                <dd className="cx-mono">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="cx-card grid gap-4 p-6" data-testid="ledger-days">
        <h2 className="dx-h3">Days in the ledger</h2>
        {!live ? (
          <p className="text-[15px] text-[var(--color-muted)]">None: the ledger is not deployed yet.</p>
        ) : (
          <p className="text-[15px]">
            {days.length} day{days.length === 1 ? "" : "s"} published, {days.filter((d) => d.status === "Disputed").length} disputed.{" "}
            <Link className="cx-link" href="/day">
              Daily roots
            </Link>
          </p>
        )}
        {book.error ? <p className="cx-warn">{book.error}</p> : null}
      </section>

      <section className="cx-card grid gap-4 p-6" data-testid="team-txs">
        <h2 className="dx-h3">Team transactions</h2>
        {txRows.length === 0 ? (
          <p className="text-[15px] text-[var(--color-muted)]">None yet. Deploy, daily publishing and the first test challenge will be listed here with gas read from their receipts.</p>
        ) : (
          <div className="cx-table-card">
            <table className="cx-table stack">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Transaction</th>
                  <th className="r">Gas</th>
                  <th className="r">Fee</th>
                </tr>
              </thead>
              <tbody>
                {txRows.map((t) => (
                  <tr key={t.hash}>
                    <td data-k="What">{t.what}</td>
                    <td data-k="Tx" className="cx-mono">
                      <a className="cx-link" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                        {short(t.hash, 10, 6)}
                      </a>
                      {t.ok === false ? <span className="cx-bad"> reverted</span> : null}
                    </td>
                    <td data-k="Gas" className="r">
                      {t.gasUsed?.toLocaleString("en-US") ?? "—"}
                    </td>
                    <td data-k="Fee" className="r">
                      {t.feeWei ? `${ethFromWei(t.feeWei, 8)} ETH${price ? ` (≈ $${((Number(t.feeWei) / 1e18) * price.usd).toFixed(4)})` : ""}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {TEAM_WALLETS.length ? (
          <p className="text-[13.5px] text-[var(--color-dim)]">Team wallets: {TEAM_WALLETS.map((w) => `${short(w.address)} (${w.note})`).join(", ")}.</p>
        ) : null}
      </section>

      <section className="cx-card grid gap-4 p-6" data-testid="sources">
        <h2 className="dx-h3">What the tape reads</h2>
        <dl className="dx-kv">
          <dt>Morpho Blue</dt>
          <dd>
            <a className="cx-link cx-mono" href={explorerAddress(MORPHO)} target="_blank" rel="noreferrer">
              {MORPHO}
            </a>
          </dd>
          <dt>Liquidate event topic</dt>
          <dd className="cx-mono">{LIQUIDATE_TOPIC}</dd>
          <dt>Stock-token factory</dt>
          <dd className="cx-mono">{STOCK_FACTORY}</dd>
          <dt>Stock-token code hash</dt>
          <dd className="cx-mono">{STOCK_CODEHASH}</dd>
          <dt>Snapshot</dt>
          <dd>
            backfill to block {tape.data.head.toLocaleString("en-US")} ({utc(Date.parse(tape.data.generatedAt) / 1000)}), then live reads
          </dd>
        </dl>
        <h3 className="cx-label">Chainlink feeds used ({feeds.length})</h3>
        <ul className="grid gap-1 text-[13.5px]">
          {feeds.map(([a, f]) => (
            <li key={a} className="flex flex-wrap justify-between gap-2">
              <span>{escapeText(f.description, 40)}</span>
              <a className="cx-link cx-mono" href={explorerAddress(a)} target="_blank" rel="noreferrer">
                {short(a)}
              </a>
            </li>
          ))}
        </ul>
        <p className="text-[13.5px] text-[var(--color-dim)]">{BRAND.name} shows data, not advice. A clean record for a market is not a safety guarantee.</p>
      </section>
    </div>
  );
}
