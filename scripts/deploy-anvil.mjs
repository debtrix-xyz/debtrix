#!/usr/bin/env node
// Local chain only: deploys DebtrixLedger (this repository's creation code, publisher = anvil dev account 1, Morpho Blue) to an
// anvil node that forks Robinhood Chain with --chain-id 4663. Prints the address, deploy tx, block, publisher and gas as JSON.
// Uses anvil's well-known public dev keys; refuses any RPC that is not on localhost. Publishing is done by keeper/publish.mts.
//   anvil --fork-url <Robinhood Chain RPC> --chain-id 4663 --port 7341
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7341
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const url = process.argv[2] ?? "http://127.0.0.1:7341";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
// anvil default accounts 0 (deployer) and 1 (publisher): public test keys printed by anvil itself.
const KEYS = ["0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"];
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const [deployer, publisher] = KEYS.map((k) => privateKeyToAccount(k));
const pub = createPublicClient({ chain, transport: http(url) });
const wallet = createWalletClient({ chain, transport: http(url), account: deployer });
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
if ((await pub.getChainId()) !== 4663) throw new Error("anvil must run with --chain-id 4663");
const enc = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const data = `${art.DebtrixLedger}${enc(publisher.address)}${enc(art.morpho)}`;
const hash = await wallet.sendTransaction({ data });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed");
console.log(JSON.stringify({ ledger: r.contractAddress.toLowerCase(), deployTx: hash, deployBlock: Number(r.blockNumber), publisher: publisher.address.toLowerCase(), publisherKeyIndex: 1, gas: { deploy: Number(r.gasUsed) } }));
