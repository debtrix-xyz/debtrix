// Writes contracts/test/Fixtures.sol: leaves + root + proofs computed by the site's TypeScript code (src/lib/tape/leaf.ts),
// transactions signed by a throwaway test key in every envelope DebtrixLedger decodes, and one REAL Robinhood Chain
// transaction (a direct Morpho liquidate call, rebuilt from eth_getTransactionByHash and checked against its hash).
// forge then proves the contract hashes and decodes exactly like the site.
//   npx tsx scripts/make-fixtures.mts
import { writeFileSync } from "node:fs";
import { keccak256, serializeTransaction, encodeFunctionData, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { leafHash, rootOf, proofFor, type Leaf } from "../src/lib/tape/leaf.ts";

// Throwaway signer derived from a public phrase: it exists only to sign test fixtures and is funded nowhere.
const KEY = keccak256(new TextEncoder().encode("debtrix fixture signer"));
const acct = privateKeyToAccount(KEY);
const MORPHO = "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010" as Hex;
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as Hex;
const NVDA = "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC" as Hex;
const abi = parseAbi(["function liquidate((address,address,address,address,uint256),address,uint256,uint256,bytes)"]);
const params = [USDG.toLowerCase() as Hex, NVDA.toLowerCase() as Hex, "0xed29d310cfa91778a5850538da28ed42234cb78c", "0x2bd3d5965b26b51814ac95127b2b80dd6ccc0fa1", 625000000000000000n] as const;
const BORROWER = "0x00000000000000000000000000000000000b0b01" as Hex;
const input = encodeFunctionData({ abi, functionName: "liquidate", args: [params, BORROWER, 0n, 123456789n, "0x"] });

const base = { to: MORPHO.toLowerCase() as Hex, data: input, nonce: 7, gas: 500_000n, value: 0n } as const;
const signed: Record<string, Hex> = {
  TX_1559: await acct.signTransaction({ ...base, chainId: 4663, type: "eip1559", maxFeePerGas: 30_000_000n, maxPriorityFeePerGas: 0n }),
  TX_2930: await acct.signTransaction({ ...base, chainId: 4663, type: "eip2930", gasPrice: 30_000_000n, accessList: [] }),
  TX_155: await acct.signTransaction({ ...base, chainId: 4663, type: "legacy", gasPrice: 30_000_000n }),
  TX_OTHER_CHAIN: await acct.signTransaction({ ...base, chainId: 1, type: "eip1559", maxFeePerGas: 30_000_000n, maxPriorityFeePerGas: 0n }),
  TX_NOT_MORPHO: await acct.signTransaction({ ...base, to: USDG.toLowerCase() as Hex, chainId: 4663, type: "eip1559", maxFeePerGas: 30_000_000n, maxPriorityFeePerGas: 0n }),
};
// The same liquidate call with a non-empty callback `data` (Morpho would call back the sender), and the same calldata sent to
// a router contract instead of Morpho: neither can be judged by the contract.
const inputCb = encodeFunctionData({ abi, functionName: "liquidate", args: [params, BORROWER, 0n, 123456789n, "0x01"] });
signed.TX_CALLBACK = await acct.signTransaction({ ...base, data: inputCb, chainId: 4663, type: "eip1559", maxFeePerGas: 30_000_000n, maxPriorityFeePerGas: 0n });
signed.TX_VIA_ROUTER = await acct.signTransaction({ ...base, to: "0x00000000000000000000000000000000000000c0" as Hex, chainId: 4663, type: "eip1559", maxFeePerGas: 30_000_000n, maxPriorityFeePerGas: 0n });
// Pre-EIP-155 legacy transaction (v = 27/28): viem signs it when chainId is omitted.
signed.TX_PRE155 = await acct.signTransaction({ ...base, type: "legacy", gasPrice: 30_000_000n });

// The real direct liquidation: block 0x5fb1dab, Robinhood Chain (fields copied from eth_getTransactionByHash).
const real = {
  hash: "0xaeb50b260078a7778c3b36e74f8e8eefc410d9c95476b840f607e874d0ba5984" as Hex,
  from: "0x0a0d8a2bcf95be327edf42ce89dca911a9eb545f" as Hex,
  tx: {
    type: "eip1559" as const,
    chainId: 0x1237,
    nonce: 4,
    maxPriorityFeePerGas: 0n,
    maxFeePerGas: 0x2fa15c0n,
    gas: 0x7bcd5n,
    to: "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010" as Hex,
    value: 0n,
    data: "0xd8eabcb80000000000000000000000005fc5360d0400a0fd4f2af552add042d716f1d168000000000000000000000000f23942801cd33c75a2d6e4832bc2fb05ca1044ec00000000000000000000000074bcb2e87637bb605e1d1ce8652d666bb25f89980000000000000000000000002bd3d5965b26b51814ac95127b2b80dd6ccc0fa10000000000000000000000000000000000000000000000000557cb75ce868000000000000000000000000000f444db8c5c3ebbb9abf6c3cca5af5d378761d633000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002d7eb63a931200000000000000000000000000000000000000000000000000000000000001200000000000000000000000000000000000000000000000000000000000000000" as Hex,
    accessList: [],
  },
  sig: { r: "0xb0d2cc63ad065f5c57939cf5657aa6a1fd57583443b7ec74513d2ef4367639ee" as Hex, s: "0x1a01a6b62f55baa11a5b0874cb8f4fbc528290f9697ba773a5bf257e0b800243" as Hex, yParity: 0 },
};
const realRaw = serializeTransaction(real.tx, real.sig);
if (keccak256(realRaw) !== real.hash) throw new Error("rebuilt raw transaction does not hash to the real hash");

// Five leaves over two blocks, as the publisher builds them.
const day = 20_437;
const leaves: Leaf[] = Array.from({ length: 5 }, (_, i) => ({
  day,
  index: i,
  blockNumber: 100_000_000n + BigInt(Math.floor(i / 2)),
  timestamp: BigInt(day * 86_400 + 3600 + i),
  logIndex: 3 + i,
  txHash: keccak256(`0x${(i + 1).toString(16).padStart(2, "0")}`),
  marketId: "0x8b16891f0b4d1d7a8e1b5b3d5ffb0a5f5d5c0e7d6b0b3a2b1c0d9e8f7a6b5c4d",
  caller: "0x5e76996acbd304093a9c2f6f7f9b3d3de96dfd28",
  borrower: `0x${(0xb0b0 + i).toString(16).padStart(40, "0")}` as Hex,
  repaidAssets: 1_050_000_000n + BigInt(i),
  repaidShares: 1_049_000_000_000_000n + BigInt(i),
  seizedAssets: 3_200_000_000_000_000_000n + BigInt(i),
  badDebtAssets: i === 4 ? 12_000_000n : 0n,
  badDebtShares: i === 4 ? 11_900_000_000_000n : 0n,
  repaidUsd: 1_050_000_000n,
  seizedUsd: 1_100_400_000n,
  badDebtUsd: i === 4 ? 12_000_000n : 0n,
}));
const hashes = leaves.map(leafHash);
const root = rootOf(hashes);

const sol = (l: Leaf) =>
  `DebtrixLedger.Leaf({day: ${l.day}, index: ${l.index}, blockNumber: ${l.blockNumber}, timestamp: ${l.timestamp}, logIndex: ${l.logIndex}, txHash: ${l.txHash}, marketId: ${l.marketId}, caller: ${checksum(l.caller)}, borrower: ${checksum(l.borrower)}, repaidAssets: ${l.repaidAssets}, repaidShares: ${l.repaidShares}, seizedAssets: ${l.seizedAssets}, badDebtAssets: ${l.badDebtAssets}, badDebtShares: ${l.badDebtShares}, repaidUsd: ${l.repaidUsd}, seizedUsd: ${l.seizedUsd}, badDebtUsd: ${l.badDebtUsd}})`;
function checksum(a: string) {
  const lower = a.toLowerCase().slice(2);
  const h = keccak256(new TextEncoder().encode(lower)).slice(2);
  return "0x" + [...lower].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}
const arr = (xs: Hex[]) => `[${xs.map((x) => `bytes32(${x})`).join(", ")}]`;

const out = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Generated by scripts/make-fixtures.mts from the site's TypeScript code. Do not edit by hand.
import {DebtrixLedger} from "../src/DebtrixLedger.sol";

library Fixtures {
    address constant SIGNER = ${checksum(acct.address)};
    address constant BORROWER = ${checksum(BORROWER)};
    uint256 constant REPAID_SHARES_IN = 123456789;
${Object.entries(signed).map(([k, v]) => `    bytes constant ${k} = hex"${v.slice(2)}";`).join("\n")}

    bytes constant REAL_RAW = hex"${realRaw.slice(2)}";
    bytes32 constant REAL_HASH = ${real.hash};
    address constant REAL_FROM = ${checksum(real.from)};
    address constant REAL_BORROWER = 0xF444Db8c5C3eBBb9abF6C3cCA5Af5D378761d633;
    bytes32 constant REAL_MARKET = 0xedc213c29e117c66ae8deb3b53af2ce3b66a9011c2152e83e412b2c5cd40ea3e;
    uint256 constant REAL_REPAID_ASSETS = 0x302ee7d;
    uint256 constant REAL_REPAID_SHARES = 0x2d7eb63a9312;
    uint256 constant REAL_SEIZED = 0x6cd9e92c13edf7;
    uint64 constant REAL_BLOCK = 0x5fb1dab;
    uint64 constant REAL_TIMESTAMP = 0x6ae257d5;

    uint32 constant DAY = ${day};
    bytes32 constant ROOT = ${root};

    function leaves() internal pure returns (DebtrixLedger.Leaf[] memory l) {
        l = new DebtrixLedger.Leaf[](${leaves.length});
${leaves.map((l, i) => `        l[${i}] = ${sol(l)};`).join("\n")}
    }

    function hashes() internal pure returns (bytes32[${hashes.length}] memory) {
        return ${arr(hashes)};
    }

${leaves.map((_, i) => `    function proof${i}() internal pure returns (bytes32[] memory p) {\n        bytes32[${proofFor(hashes, i).length}] memory f = ${arr(proofFor(hashes, i))};\n        p = new bytes32[](f.length);\n        for (uint256 i; i < f.length; ++i) p[i] = f[i];\n    }`).join("\n\n")}
}
`;
writeFileSync(new URL("../contracts/test/Fixtures.sol", import.meta.url), out);
console.log("Fixtures.sol written; root", root, "signer", acct.address, "real tx ok");
