/* Display helpers. Prices arrive as 8-decimal integer strings and are formatted without floating-point drift. */

export function usd8(p: string | bigint | null | undefined, digits = 2): string {
  if (p === null || p === undefined) return "—";
  const v = BigInt(p);
  const scale = 10n ** BigInt(8 - digits);
  const r = (v + scale / 2n) / scale;
  const whole = r / 10n ** BigInt(digits);
  const frac = (r % 10n ** BigInt(digits)).toString().padStart(digits, "0");
  return `$${whole.toLocaleString("en-US")}${digits ? `.${frac}` : ""}`;
}

export const num8 = (p: string | bigint) => Number(BigInt(p)) / 1e8;

export function bps(b: number | null | undefined): string {
  if (b === null || b === undefined || !Number.isFinite(b)) return "—";
  const pct = b / 100;
  const s = Math.abs(pct) < 0.01 && pct !== 0 ? pct.toFixed(3) : pct.toFixed(2);
  return `${pct > 0 ? "+" : ""}${s}%`;
}

export function age(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "—";
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
}

export function utc(t: number | null | undefined): string {
  if (!t) return "—";
  return new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function ethFromWei(wei: string | bigint | null | undefined, digits = 6): string {
  if (wei === null || wei === undefined) return "—";
  const v = BigInt(wei);
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, digits).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export const short = (h: string | null | undefined, a = 6, b = 4) => (!h ? "—" : h.length <= a + b + 2 ? h : `${h.slice(0, a)}…${h.slice(-b)}`);

/** "$552.3K" style for USD amounts in tables and stats; "$0" for zero, "—" for unknown. */
export function usdc(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v === 0) return "$0";
  if (Math.abs(v) < 1) return `$${v.toFixed(2)}`;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: v >= 1000 ? 1 : 0 }).format(v);
}

/** USD with cents, for prices. */
export function usdp(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Fraction to percent: 0.625 -> "62.5%". */
export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = (v * 100).toFixed(digits).replace(/\.0+$/, "");
  return `${s}%`;
}

/** Signed percent for deviations: +0.12%. */
export function spct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const r = (v * 100).toFixed(digits);
  if (Number(r) === 0) return `${(0).toFixed(digits)}%`;
  return `${v > 0 ? "+" : ""}${r}%`;
}

/** Token amount in whole units, compact. */
export function amount(v: number, symbol: string): string {
  if (!Number.isFinite(v)) return "—";
  const s = new Intl.NumberFormat("en-US", { notation: v >= 10_000 ? "compact" : "standard", maximumFractionDigits: v >= 1 ? 2 : 6 }).format(v);
  return `${s} ${symbol}`;
}
