// Browser end-to-end run against an anvil fork of Robinhood Chain (chain id 4663) with an injected EIP-6963 wallet.
// Usage: anvil fork on 7341; node scripts/deploy-anvil.mjs > e2e.json; publish days with keeper/publish.mts --send (one day
// with DEBTRIX_CORRUPT_TOTALS=1, its date in e2e.json as "badDay", an honest one as "goodDay"); build and start the site with
// NEXT_PUBLIC_ROBINHOOD_RPC_URL / ROBINHOOD_RPC_URL = the anvil URL and NEXT_PUBLIC_DEBTRIX_LOCAL_LEDGER / _BLOCK; then
// node scripts/e2e-browser.mjs e2e.json  (needs playwright and a local Chrome; PLAYWRIGHT_DIR points at a folder with it).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(process.env.PLAYWRIGHT_DIR ? `${process.env.PLAYWRIGHT_DIR.replace(/\/$/, "")}/` : import.meta.url);
const { chromium } = require("playwright");
const E = JSON.parse(readFileSync(process.argv[2] ?? "e2e.json", "utf8"));
const BASE = process.env.BASE ?? "http://127.0.0.1:7340";
const ANVIL = process.env.ANVIL ?? "http://127.0.0.1:7341";
let fails = 0;
const ok = (name, cond, detail = "") => {
  if (!cond) fails++;
  console.log(cond ? "PASS" : "FAIL", name, detail);
};

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  // A real wallet remembers its network across page loads; so does this one.
  let chain = sessionStorage.getItem("__e2eChain") || "0x1";
  const setChain = (c) => { chain = c; sessionStorage.setItem("__e2eChain", c); };
  const mm = { isMetaMask: true, on() {}, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (!window.__added && !sessionStorage.getItem("__e2eChain")) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); setChain("0x1237"); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; setChain("0x1237"); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true });
await ctx.addInitScript(wallet(E.wallet));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fits = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll("header")].every((h) => h.scrollWidth <= h.clientWidth + 1));
const WIDTHS = [360, 390, 768, 1024, 1440];
const PAGES = ["/", "/tape", `/day/${E.badDay}`, "/near", "/day", `/market/${E.market}`, "/evidence", "/method", "/token", "/roadmap"];
const widthsFor = (p) => (["/", "/tape", `/day/${E.badDay}`].includes(p) ? WIDTHS : [360, 1440]);

for (const p of PAGES) for (const w of widthsFor(p)) {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto(BASE + p, { waitUntil: "load", timeout: 180000 });
  await page.waitForTimeout(600);
  ok(`no overflow before connect ${p} @${w}`, await fits());
}

// Wallet dialog: detected wallets, Phantom disabled, WalletConnect state, connect adds the chain.
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(BASE + "/tape", { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=nav-connect]");
await page.waitForSelector(".cx-modal-box");
ok("one dialog in body", (await page.locator("body > .cx-modal").count()) === 1);
ok("Phantom shown disabled", await page.locator(".cx-wrow", { hasText: "Phantom" }).first().evaluate((el) => el.disabled || el.getAttribute("aria-disabled") === "true"));
ok("WalletConnect row present", (await page.locator(".cx-modal-box", { hasText: "WalletConnect" }).count()) === 1);
ok("footer names the chain", (await page.locator(".cx-modal-foot").textContent()).includes("4663"));
await page.locator(".cx-wrow", { hasText: "MetaMask" }).first().click();
await page.waitForSelector("[data-testid=account-chip]", { timeout: 20000 });
ok("chain added on connect (4902 path)", await page.evaluate(() => window.__added?.chainId === "0x1237"));
ok("address chip shows", (await page.locator("[data-testid=account-chip]").textContent()).toLowerCase().includes(E.wallet.slice(2, 5)));
await page.click("[data-testid=account-chip]");
await page.waitForSelector("[data-testid=account-menu]");
await page.waitForFunction(() => /ETH/.test(document.querySelector("[data-testid=account-balance]")?.textContent ?? ""), null, { timeout: 30000 }).catch(() => null);
ok("menu shows balance in ETH", (await page.locator("[data-testid=account-balance]").textContent()).includes("ETH"));
await page.keyboard.press("Escape");

for (const p of ["/", `/day/${E.badDay}`]) for (const w of [360, 390, 1440]) {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto(BASE + p, { waitUntil: "load", timeout: 180000 });
  await page.waitForSelector("[data-testid=account-chip]");
  ok(`no overflow after connect ${p} @${w}`, await fits());
}
await page.setViewportSize({ width: 1280, height: 900 });

// One click, no wallet needed: rebuild the last liquidation from the chain.
await page.goto(BASE + "/", { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=rebuild-go]");
await page.waitForSelector("[data-testid=rebuild-result], [data-testid=rebuild-last] .cx-alert", { timeout: 180000 });
const rb = (await page.locator("[data-testid=rebuild-last]").textContent()) ?? "";
ok("rebuild of the last liquidation reads the chain", rb.includes("Read by this browser"), rb.slice(0, 200));
ok("rebuild compares with the server", /agree|newer than the server/.test(rb), rb.slice(-220));

// Day pages: the browser rebuild matches the server and the ledger; the honest day is consistent, the bad day is disputable.
await page.goto(`${BASE}/day/${E.goodDay}`, { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=day-rebuild]");
await page.waitForSelector("[data-testid=day-result]", { timeout: 300000 });
ok("good day: browser root matches the server", (await page.locator("[data-testid=day-vs-server]").textContent()).includes("Matches"));
ok("good day: browser root matches the ledger", (await page.locator("[data-testid=day-vs-chain]").textContent()).includes("Matches"));
await page.click("[data-testid=day-dryrun]");
await page.waitForSelector("[data-testid=day-candidates]", { timeout: 120000 });
const good = (await page.locator("[data-testid=day-candidates]").textContent()) ?? "";
ok("good day: the totals challenge finds nothing (consistent)", good.includes("consistent") && !good.includes("would dispute"), good.slice(0, 200));

await page.goto(`${BASE}/day/${E.badDay}`, { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=day-dryrun]");
await page.waitForSelector("[data-testid=day-candidates]", { timeout: 120000 });
const bad = (await page.locator("[data-testid=day-candidates]").textContent()) ?? "";
ok("bad day: the totals challenge would dispute", bad.includes("would dispute"), bad.slice(0, 200));
const sentBefore = await page.evaluate(() => window.__sent ?? 0);
await page.click("[data-testid=challenge-send]");
await page.waitForFunction(() => { const t = document.querySelector("[data-testid=challenge-state]")?.textContent ?? ""; return t && !/^(Estimating|Sent, waiting)/.test(t); }, null, { timeout: 120000 }).catch(() => null);
const st = (await page.locator("[data-testid=challenge-state]").textContent().catch(() => "no state")) ?? "";
ok("challenge sent from the wallet and included", st.includes("Included") && (await page.evaluate(() => window.__sent ?? 0)) === sentBefore + 1, st);
// The ledger now says Disputed (read straight from the chain).
const status = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: E.ledger, data: "0x" + E.getDaySelector + BigInt(E.badDayNumber).toString(16).padStart(64, "0") }, "latest"] }) }).then((r) => r.json());
ok("ledger marks the day disputed", Number(BigInt("0x" + status.result.slice(2 + 64 * 6, 66 + 64 * 6))) === 2, status.result?.slice(0, 20));

// Disconnect.
await page.click("[data-testid=account-chip]");
await page.click("[data-testid=account-disconnect]");
ok("disconnect returns the Connect button", await page.locator("[data-testid=nav-connect]").isVisible());
ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
