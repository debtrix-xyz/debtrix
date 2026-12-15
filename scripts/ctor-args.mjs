// Constructor arguments of DebtrixLedger: (address publisher, address morpho, address[] judgeable), ABI-encoded without 0x.
// The allowlist is contracts/judgeable.json. Same encoding as constructorArgs() in src/lib/ledger.ts.
import { readFileSync } from "node:fs";

export const JUDGEABLE = JSON.parse(readFileSync(new URL("../contracts/judgeable.json", import.meta.url), "utf8")).list.map((j) => j.address.toLowerCase());
const word = (v) => (typeof v === "number" ? v.toString(16) : v.toLowerCase().replace(/^0x/, "")).padStart(64, "0");
export const constructorArgs = (publisher, morpho, list = JUDGEABLE) => word(publisher) + word(morpho) + word(0x60) + word(list.length) + list.map(word).join("");
