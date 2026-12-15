// DebtrixLedger publisher. Builds each closed UTC day's leaves with the SAME code the site uses (src/lib/server/tape.ts +
// src/lib/tape), and publishes publishDay(day, root, totals) for days the ledger does not hold yet. Dry run by default: it prints
// what it would send and estimates gas; it sends only with --send.
//
//   NODE_OPTIONS=--conditions=react-server npx tsx keeper/publish.mts            (dry run)
//   NODE_OPTIONS=--conditions=react-server npx tsx keeper/publish.mts --send     (publish, from cron once a day after 00:10 UTC)
//   options: --max 30 (days per run)  --from 2026-07-10 (first day; default the first liquidation's day)  --day 2026-12-01 (one day)
//
// Environment (names only; values belong to the operator):
//   DEBTRIX_PUBLISHER_KEY_FILE  path to a file holding the publisher's private key (0x + 64 hex). Needed for --send and for the
//                               gas estimate. The key itself is never read from the environment and never printed.
//   ROBINHOOD_RPC_URL           optional RPC; default https://rpc.mainnet.chain.robinhood.com
//   DEBTRIX_LEDGER              optional ledger address; default DEPLOYED.ledger in src/config/contracts.ts
//   DEBTRIX_CORRUPT_TOTALS      local test chains only (127.0.0.1): "1" adds one cent to the seized total of the first day sent,
//                               so the end-to-end run has a wrong day to challenge. Refused on any other RPC.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, decodeFunctionResult, encodeFunctionData, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN, serverRpc } from "../src/config/brand.ts";
import { DEPLOYED } from "../src/config/contracts.ts";
import { LEDGER_ABI } from "../src/lib/ledger.ts";
import { getTape } from "../src/lib/server/tape.ts";
import { DAY_SECONDS, dayLabel, dayOf, leafHash, parseDay, rootOf, totalsOf, ZERO32 } from "../src/lib/tape/leaf.ts";
import { leavesOf } from "../src/lib/tape/model.ts";

const argv = process.argv.slice(2);
const opt = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const SEND = argv.includes("--send");
const MAX = Number(opt("max") ?? 30);
const rpcUrl = serverRpc();
const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(rpcUrl);
const ledger = (process.env.DEBTRIX_LEDGER || DEPLOYED.ledger || "").toLowerCase() as Hex | "";
const corrupt = process.env.DEBTRIX_CORRUPT_TOTALS === "1";
if (corrupt && !local) throw new Error("DEBTRIX_CORRUPT_TOTALS is for a local test chain only.");
if (ledger && !/^0x[0-9a-f]{40}$/.test(ledger)) throw new Error("DEBTRIX_LEDGER is not an address.");

const chain = { id: CHAIN.id, name: CHAIN.name, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } } as const;
const pub = createPublicClient({ chain, transport: http(rpcUrl, { timeout: 60_000 }) });
const keyFile = process.env.DEBTRIX_PUBLISHER_KEY_FILE;
const account = keyFile ? privateKeyToAccount(readFileSync(keyFile, "utf8").trim() as Hex) : null;
if (SEND && !account) throw new Error("--send needs DEBTRIX_PUBLISHER_KEY_FILE.");
if (SEND && !ledger) throw new Error("--send needs a deployed ledger (DEPLOYED.ledger or DEBTRIX_LEDGER).");

const chainId = await pub.getChainId();
if (chainId !== CHAIN.id) throw new Error(`RPC answers chain ${chainId}, expected ${CHAIN.id}.`);
if (ledger && account) {
  const p = (await pub.readContract({ address: ledger, abi: LEDGER_ABI, functionName: "publisher" })) as string;
  if (p.toLowerCase() !== account.address.toLowerCase()) throw new Error(`The key file's address ${account.address} is not the ledger's publisher ${p}.`);
}

const tape = await getTape();
if (tape.liveError || tape.unread.length) throw new Error(`The live read is incomplete (${tape.liveError ?? "unread ranges"}); nothing is published from a partial tape.`);
const headTs = Number((await pub.getBlock({ blockNumber: BigInt(tape.head) })).timestamp);
const lastClosed = dayOf(headTs) - 1; // the last day whose every block the tape has read
const firstDay = opt("from") ? parseDay(opt("from")!) : Math.min(...tape.data.liquidations.map((l) => dayOf(l.ts)));
const only = opt("day") ? parseDay(opt("day")!) : null;
if (firstDay === null || (opt("day") && only === null)) throw new Error("Dates are YYYY-MM-DD.");
const candidates: number[] = [];
for (let d = only ?? firstDay; d <= (only ?? lastClosed); d++) candidates.push(d);
console.log(`tape read to block ${tape.head} (${new Date(headTs * 1000).toISOString()}); ${candidates.length} candidate day(s); ledger ${ledger || "not deployed"}; ${SEND ? "SEND" : "dry run"}`);

const wallet = account && SEND ? createWalletClient({ chain, transport: http(rpcUrl, { timeout: 60_000 }), account }) : null;
let sent = 0;
let corrupted = false;
for (const day of candidates) {
  if (sent >= MAX) break;
  if (dayStartOk(day) === false) continue;
  if (ledger) {
    const raw = await pub.call({ to: ledger, data: encodeFunctionData({ abi: LEDGER_ABI, functionName: "getDay", args: [day] }) });
    const d = decodeFunctionResult({ abi: LEDGER_ABI, functionName: "getDay", data: raw.data! }) as { status: number };
    if (Number(d.status) === 1) continue; // Published: never overwritten
  }
  const leaves = leavesOf(day, tape.data.liquidations, tape.data);
  const t = totalsOf(leaves);
  const root = leaves.length ? rootOf(leaves.map(leafHash)) : ZERO32;
  const totals = { count: t.count, badDebtCount: t.badDebtCount, firstBlock: t.firstBlock, lastBlock: t.lastBlock, repaidUsd: t.repaidUsd, seizedUsd: t.seizedUsd, badDebtUsd: t.badDebtUsd };
  if (corrupt && !corrupted && leaves.length) {
    totals.seizedUsd += 10_000n; // one cent (6 decimals): a wrong total the totals challenge must catch
    corrupted = true;
    console.log(`  ${dayLabel(day)}: seized total raised by $0.01 on purpose (local test chain)`);
  }
  const data = encodeFunctionData({ abi: LEDGER_ABI, functionName: "publishDay", args: [day, root, totals] });
  let gas: bigint | null = null;
  if (ledger && account) gas = await pub.estimateGas({ account: account.address, to: ledger, data }).catch(() => null);
  console.log(`${dayLabel(day)} day=${day} leaves=${t.count} badDebt=${t.badDebtCount} root=${root} calldata=${(data.length - 2) / 2}B gas≈${gas ?? "n/a"}`);
  if (wallet) {
    const hash = await wallet.sendTransaction({ to: ledger as Hex, data, chain });
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`  sent ${hash} status=${r.status} gasUsed=${r.gasUsed}`);
    if (r.status !== "success") throw new Error("publishDay reverted; stopping.");
  }
  sent++;
}
console.log(`${sent} day(s) ${SEND ? "published" : "would be published"}.`);
process.exit(0);

function dayStartOk(day: number) {
  return (day + 1) * DAY_SECONDS <= headTs;
}
