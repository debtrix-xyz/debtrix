import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { MULTICALL3 } from "@/config/chainfacts";

export type Call = { to: string; data: string };
export type Exec = (calls: Call[]) => Promise<(string | null)[]>;

const ABI = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);

/** Cuts calls into Multicall3 aggregate3 chunks (failures allowed) and runs each through `ethCall`. */
export function multicallExec(ethCall: (to: string, data: string) => Promise<string>, chunk = 60): Exec {
  return async (calls: Call[]) => {
    const out: (string | null)[] = [];
    for (let i = 0; i < calls.length; i += chunk) {
      const part = calls.slice(i, i + chunk);
      const data = encodeFunctionData({ abi: ABI, functionName: "aggregate3", args: [part.map((c) => ({ target: c.to as `0x${string}`, allowFailure: true, callData: c.data as `0x${string}` }))] });
      const raw = await ethCall(MULTICALL3, data);
      const res = decodeFunctionResult({ abi: ABI, functionName: "aggregate3", data: raw as `0x${string}` });
      for (const r of res) out.push(r.success && r.returnData.length > 2 ? r.returnData : null);
    }
    return out;
  };
}
