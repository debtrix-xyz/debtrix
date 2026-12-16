# DEBTRIX

Lending markets on Robinhood Chain liquidate borrowers every week, and the only record is a stream of raw events that few people read. DEBTRIX turns them into one public tape: for every liquidation on the chain's Morpho Blue markets it shows what collateral was seized, what debt was repaid, the discount the liquidator took, who called it, and whether bad debt was left for lenders. Each closed UTC day is then reduced to a Merkle root in a small contract, `DebtrixLedger`, so anyone can rebuild the day from the chain and challenge a wrong root.

Every liquidation, on one public tape. Data, not advice.

## Read this before anything else

This repository is the working code behind https://debtrix.xyz.

- **What runs today.** The tape (`/tape`), market pages, day pages, the aggregate "close to liquidation" view (`/near`, counts and totals only, never an address), and a one-click "Rebuild the last liquidation" that has your browser read the newest Liquidate event, the market, the token decimals and the Chainlink round itself, then compare with the server's figure. No wallet is needed for any of it.
- **Where the data comes from.** Robinhood Chain's official RPC: Morpho Blue `Liquidate`, `CreateMarket` and `Borrow` events, `market()`, `position()`, each market's oracle, and Chainlink price feeds. A backfill from 2026-07-10 ships in `src/data/`; the server extends it from the chain while it runs.
- **The contract is deployed, no day is published yet.** `DebtrixLedger` is live on Robinhood Chain at `0xcc170685f6cff6ae0b22e2ac381d7285b230865e` (block 138,874,102, 4,172,704 gas); its source is in `contracts/` and verified on Blockscout. The publisher has not sent a daily root yet; until it does, the day pages say "not published" and there is nothing to challenge.
- **Planned, not built.** Notifications for large liquidations or new bad debt, a history API for builders, and more lending protocols. They are listed on `/roadmap` as planned.
- **What nothing here claims.** A consistent day, a matching rebuild or a quiet board is not a safety guarantee for any market or position, and nothing here is advice. $DEBTRIX has no promised value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router): tape, market, day, near, evidence, method, roadmap, token, `/api/*`, `llms.txt`. |
| `src/components/` | Interface components: tape tables, in-browser rebuild and challenge panels, the wallet dialog, the hero scene. |
| `src/config/` | `brand.ts` (name, ticker, token address, links) and `contracts.ts` (deployed contract address and block). Every brand value is read from here. |
| `src/lib/` | Chain reads, the tape model (leaf encoding, Merkle tree, pricing), the RPC relay rules, and the logic the tests cover. |
| `src/data/` | Backfilled tape (`tape.json`) and open borrower pairs (`borrowers.json`), written by the index scripts. |
| `contracts/` | Solidity source of `DebtrixLedger` (`src/`) and Foundry tests (`test/`). |
| `keeper/` | `publish.mts`: builds each closed day and publishes its root. Dry run unless `--send`. |
| `scripts/` | Index scripts, `verify-deployment`, contract artifacts, explorer verification kit, local fork tools. |
| `public/` | Static images, wallet logos and icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The fork tests read the real chain when `DEBTRIX_FORK_URL` points at a Robinhood Chain RPC; without it they are skipped.

### What was checked for this snapshot

2026-12-15 (UTC), Node.js 25.8, forge 1.5.1:

- `npm run typecheck`: exit 0.
- `npm test`: 50 pass, 0 fail (partial liquidation, liquidation with bad debt, a WETH loan, a token with no feed, leaf and proof encoding, the fixture root shared with the contract, strict dates, look-alike and confusable token symbols, relay rules, raw transaction rebuild).
- `forge test`: 61 passed: `DebtrixLedger.t.sol` 53 (incl. fuzz), `DebtrixInvariant.t.sol` 4 invariants, `DebtrixFork.t.sol` 4 (skipped without a fork URL; 4 of 4 passed against the chain the same day).
- `npm run build`: every route built.
- A browser run (Chrome, injected test wallet) against a local fork: 52 checks, including no sideways overflow from 360 to 1440 px before and after connecting, the wallet dialog, adding the network, a deliberately wrong day published on the fork, the dry run saying "would dispute", the challenge sent from the wallet, and the day read back as disputed.
- 2026-12-16: `npm run verify-deployment` against the deployed contract: every check passed (creation code, constructor arguments, publisher, Morpho Blue, the 18-entry allowlist, constants, no ETH held).
- Not run: publishing on mainnet. No daily root has been sent to the deployed contract yet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7340. The tape, day pages and browser rebuild work with no configuration. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` the wallet dialog shows WalletConnect as "Not configured"; the ledger parts read the deployed contract from `src/config/contracts.ts`.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| `DebtrixLedger` | `0xcc170685f6cff6ae0b22e2ac381d7285b230865e` | [Blockscout](https://robinhoodchain.blockscout.com/address/0xcc170685f6cff6ae0b22e2ac381d7285b230865e) |

`DebtrixLedger` stores one record per UTC day: the Merkle root of that day's liquidations, the leaf count, totals (seized USD, repaid USD, bad-debt USD) and a status. Only the publisher address fixed at deployment can publish, only for a closed day, and it cannot overwrite a published day; a day can be published again only after it was disputed. Anyone can challenge with a proof: a leaf outside the day, leaves out of order, totals that do not add up (up to 512 leaves), or a signed transaction that contradicts a leaf. The signed-transaction challenge judges only transactions in scope: a call from the signer straight to Morpho's `liquidate()` with empty callback data, on a market whose loan token, collateral token and interest rate model are in the allowlist fixed at deploy (`contracts/judgeable.json`: USDG, official stock tokens, the interest rate model). In scope the call emits exactly one Liquidate event, so a leaf naming it with another caller, borrower or market, a different fixed input amount, or a second leaf naming it, is a fault. This rests on three assumptions: Morpho Blue reads the oracle through a view call (STATICCALL), the allowlisted tokens have no transfer hooks, and the rate model makes no outside calls. Stock tokens can be upgraded by their issuer; if one gains a hook, a new ledger with a new list has to be deployed. The contract has no owner, no admin, no fee, no pause, no upgrade and holds no funds.

What a challenge cannot prove is written in the contract header and on `/method`: liquidations that go through routers or liquidator contracts (most of them), markets outside the allowlist and callbacks cannot be checked field by field on chain, amounts Morpho computes inside the call cannot be re-derived, events left out of a day cannot be proven missing, and a challenge needs the published leaves (the site serves them at `/api/day/<YYYY-MM-DD>`).

## Verify a deployment

```
npm run verify-deployment -- --ledger 0x<address> --tx 0x<deploy transaction>
```

The script compares the bytecode on Robinhood Chain with the build in this repository, checks the constructor arguments, the allowlist and the contract's constants, and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Chain RPC.** All data is read from Robinhood Chain. The official RPC keeps no historical state, so a price "at a block" is the Chainlink round that was current at that block's time, found with `getRoundData`; its age is shown.
- **Prices.** USD values come only from Chainlink feeds on the chain. A token without a feed shows token units and "—" in dollars; the tape says how many rows are priced.
- **Tokens.** Identity is the address. Official stock tokens are recognised by code hash and factory, never by ticker; tokens copying an official symbol (including confusable or hidden characters) are labelled "look-alike".
- **Caching.** The server re-reads the tape every 45 seconds and open positions every 10 minutes. When the chain does not answer, the page says the read is incomplete instead of showing a partial number as complete.
- **Close to liquidation** is an aggregate by usage bucket per market; it never lists borrowers.

## Token

$DEBTRIX is the DEBTRIX token on Robinhood Chain, launched on Pons. Contract address: `0xba1cc97283fef70208be03ac6133a012b34dd32d` (the only one; also shown on https://debtrix.xyz/token). It has no promised value. Token features (notifications, a history API) are Concept until they ship; reading the tape stays free.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`), or build the included `Dockerfile` (it serves `/api/health` for health checks).
2. Optional environment variables (names and formats only):

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Server-side chain reads | https URL; default is the official RPC |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Browser chain reads (set at build time) | https URL; default is the official RPC |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN`, or `KV_REDIS_URL` | Shared rate limits across instances | REST URL + token, or `redis://` / `rediss://` URL |

3. Contract: deploy `DebtrixLedger(publisher, morpho, judgeable)` with Morpho Blue `0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010` and the list in `contracts/judgeable.json`, put the address and block in `src/config/contracts.ts`, then `npm run verify-deployment`.
4. Keeper: `NODE_OPTIONS=--conditions=react-server npx tsx keeper/publish.mts` prints what it would publish. With `--send` it reads the publisher key from the file named in `DEBTRIX_PUBLISHER_KEY_FILE` (a path, never the key itself). Run it once a day after 00:10 UTC.
5. After the deploy: `/` returns 200 and `/api/health` returns JSON.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the API routes, the RPC relay and the keeper are in scope; wallets, RPC providers and explorers are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The self-hosted Geist, Geist Mono and Sora fonts are under the SIL Open Font License 1.1; wallet logos belong to their projects and are used only to identify the wallet. The DEBTRIX name, logo and artwork belong to the project and are not licensed for reuse as a brand.
