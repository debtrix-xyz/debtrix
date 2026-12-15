/*
 * The signed bytes of a transaction, rebuilt from eth_getTransactionByHash (Robinhood Chain's RPC has no
 * eth_getRawTransactionByHash) and checked against the hash before use.
 */
import { keccak256, serializeTransaction, type Hex, type TransactionSerializable } from "viem";

export type RpcTx = {
  hash: string;
  type: string;
  chainId?: string;
  nonce: string;
  gas: string;
  gasPrice?: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  to: string | null;
  value: string;
  input: string;
  accessList?: { address: string; storageKeys: string[] }[];
  r: string;
  s: string;
  v: string;
  yParity?: string;
};

export function rawFromRpc(t: RpcTx): Hex {
  const type = Number(BigInt(t.type));
  const common = { nonce: Number(BigInt(t.nonce)), gas: BigInt(t.gas), to: (t.to ?? undefined) as Hex | undefined, value: BigInt(t.value), data: t.input as Hex };
  const r = t.r as Hex;
  const s = t.s as Hex;
  let tx: TransactionSerializable;
  let sig: { r: Hex; s: Hex; v?: bigint; yParity?: number };
  if (type === 2) {
    tx = { ...common, type: "eip1559", chainId: Number(BigInt(t.chainId!)), maxFeePerGas: BigInt(t.maxFeePerGas!), maxPriorityFeePerGas: BigInt(t.maxPriorityFeePerGas!), accessList: (t.accessList ?? []) as never };
    sig = { r, s, yParity: Number(BigInt(t.yParity ?? t.v)) };
  } else if (type === 1) {
    tx = { ...common, type: "eip2930", chainId: Number(BigInt(t.chainId!)), gasPrice: BigInt(t.gasPrice!), accessList: (t.accessList ?? []) as never };
    sig = { r, s, yParity: Number(BigInt(t.yParity ?? t.v)) };
  } else if (type === 0) {
    const v = BigInt(t.v);
    const chainId = v >= 35n ? Number((v - 35n) / 2n) : undefined;
    tx = { ...common, type: "legacy", gasPrice: BigInt(t.gasPrice!), ...(chainId !== undefined ? { chainId } : {}) };
    sig = { r, s, v };
  } else throw new Error(`Transaction type ${type} is not one the ledger reads.`);
  const raw = serializeTransaction(tx, sig as never);
  if (keccak256(raw).toLowerCase() !== t.hash.toLowerCase()) throw new Error("The rebuilt transaction does not hash to its hash; not usable as evidence.");
  return raw;
}
