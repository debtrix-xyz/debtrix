// Single place to change project identity. Everything on the site reads from here.
// To publish the real token contract address, replace the value of CA below. The header pill, the footer, the token page
// and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of $DEBTRIX on Robinhood Chain (launched on Pons, set 16 Dec 2026). Anything that is not 0x + 40 hex reads as not launched. */
const CA: string = "0xba1cc97283fef70208be03ac6133a012b34dd32d";

/**
 * True once the domain serves this site. While false, pages carry noindex and a production *.vercel.app host is served as is
 * instead of redirecting to a domain that does not serve the site.
 * 16 Dec 2026: debtrix.xyz serves this site on Coolify (/api/health ok, www redirects), so true.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "DEBTRIX";
/** Short name for the nav and tight spaces. */
const SHORT = "DEBTRIX";
const SLUG = "debtrix";
/** Shown upper case everywhere. The only place the ticker is written; matches the on-chain symbol "DEBTRIX" (16 Dec 2026). */
const TICKER = "DEBTRIX";
const DOMAIN = "debtrix.xyz";
/** X account of the project (owner, 16 Dec 2026). Empty would hide X links, twitter:site and sameAs. */
const X_HANDLE: string = "debtrix_xyz";

export const BRAND = {
  name: NAME,
  short: SHORT,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  /** Token name as the owner wrote it ("debtrix"), shown with the brand spelling. */
  tokenName: "DEBTRIX",
  /** The owner's slogan, unchanged. */
  slogan:
    "Every liquidation on Robinhood Chain's stock-token loan markets, as it happens: what was seized, at what discount, by whom, and whether any bad debt was left behind.",
  /** Short line under the hero wordmark. */
  heroLine: "The liquidation tape for lending markets on Robinhood Chain",
  tagline:
    "DEBTRIX lists every liquidation on the Morpho Blue lending markets of Robinhood Chain: the collateral seized, the debt repaid, the discount the liquidator took, and any bad debt left to lenders. Data, not advice.",
  category: "Liquidation data for lending markets",
  chainName: "Robinhood Chain",
  description: `${NAME} lists every liquidation on the Morpho Blue lending markets of Robinhood Chain, read straight from the chain's Liquidate events: which collateral was seized, how much debt was repaid, the discount the liquidator received against published Chainlink prices, who called it, and whether bad debt was left for lenders. Each closed UTC day gets a Merkle root in the DebtrixLedger contract that anyone can rebuild and challenge. Data, not advice.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  /** Public source repository (GitHub Team account debtrix-xyz, 16 Dec 2026). Empty would hide the footer link, sameAs, llms.txt and /api/proof source. */
  github: "https://github.com/debtrix-xyz/debtrix" as string,
  /** Fallback address for private security reports. */
  securityEmail: `security@${DOMAIN}`,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository (owner/name), not empty or the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoints are the default. An operator can point the site at a private RPC with ROBINHOOD_RPC_URL
// (server) / NEXT_PUBLIC_ROBINHOOD_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /** Second public endpoint, used for reads only when the first one fails. */
  fallbackRpc: "https://robinhood-rpc.publicnode.com",
  /** Third read endpoint for server code (some networks intercept the official host). */
  spareRpc: "https://robinhood.drpc.org",
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, used when the wallet does not know the chain yet (error 4902). */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export function explorerAddress(address: string) {
  return `${CHAIN.explorer}/address/${address}`;
}
export function explorerToken(address: string) {
  return `${CHAIN.explorer}/token/${address}`;
}
export function explorerTx(hash: string) {
  return `${CHAIN.explorer}/tx/${hash}`;
}
export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/**
 * Chart links: DEXTools only. Robinhood Chain is listed there under the chain slug "robinhood".
 */
export const DEXTOOLS_CHAIN = "robinhood";
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/${DEXTOOLS_CHAIN}/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * Where $DEBTRIX launched: Pons on Robinhood Chain (CA set 16 Dec 2026). The buy link opens the token's Pons page; without a
 * valid CA it would open the launchpad home and say "At launch".
 * DEBTRIX never needs the token: the tape is free and a challenge costs only gas.
 */
export const LAUNCHPAD = {
  name: "Pons",
  home: "https://ponsfamily.com/launchpad",
  tokenUrl: (address: string) => `https://ponsfamily.com/launchpad/${address.toLowerCase()}`,
} as const;

export function buyUrl(): string {
  return isAddress(BRAND.ca) ? LAUNCHPAD.tokenUrl(BRAND.ca) : LAUNCHPAD.home;
}
