/*
 * Fixed Robinhood Chain (4663) facts. Every address was read from the chain on 15 Dec 2026 (eth_getCode, symbol/decimals,
 * Chainlink description(), Morpho and factory events); see referensi/REVIEW.txt.
 */

/** Morpho Blue (lending markets; Liquidate / CreateMarket / Borrow events, market(id), position(id, user), idToMarketParams(id)). */
export const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010" as const;
/** Robinhood's stock-token factory: tokenAddress(uid) names the token it deployed for that uid. */
export const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046" as const;
/** Runtime code hash shared by every official stock token (a beacon proxy). */
export const STOCK_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630" as const;
/** Multicall3, canonical address (server reads only). */
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11" as const;
/** Chainlink ETH / USD and USDG / USD standard proxies on Robinhood Chain, 8 decimals. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9" as const;
export const USDG_USD_FEED = "0x61b7e5650328764b076a108eff5fa7282a1b9ad2" as const;
/** Loan tokens matched by address, never by symbol (several look-alike "USDG" tokens exist). */
export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168" as const;
export const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73" as const;

/** Liquidate(bytes32 indexed id, address indexed caller, address indexed borrower, uint256 repaidAssets, uint256 repaidShares,
 *  uint256 seizedAssets, uint256 badDebtAssets, uint256 badDebtShares). */
export const LIQUIDATE_TOPIC = "0xa4946ede45d0c6f06a0f5ce92c9ad3b4751452d2fe0e25010783bcab57a67e41" as const;
/** CreateMarket(bytes32 indexed id, MarketParams marketParams). */
export const CREATE_MARKET_TOPIC = "0xac4b2400f169220b0c0afdde7a0b32e775ba727ea1cb30b35f935cdaab8683ac" as const;
/** Borrow(bytes32 indexed id, address caller, address indexed onBehalf, address indexed receiver, uint256 assets, uint256 shares). */
export const BORROW_TOPIC = "0x570954540bed6b1304a87dfe815a5eda4a648f7097a16240dcd85c9b5fd42a43" as const;

/** Largest block span the official RPC accepts for one getLogs with an address filter. */
export const LOG_SPAN = 10_000_000;

/** Blockscout instance for Robinhood Chain. */
export const BLOCKSCOUT = "https://robinhoodchain.blockscout.com" as const;

/** Symbols read from chain that the site shows as a short address instead (they read as words the site does not use). */
export const HIDDEN_SYMBOLS: ReadonlySet<string> = new Set(["AI"]);
