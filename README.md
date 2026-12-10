# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/QLJolly/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/QLJolly/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: pre-token protocols ranked by implied value. Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## Run it

```sh
node main.ts --input /path/to/snapshot.json
```

With no `--input`, the program reads `/input/snapshot.json` and writes to `/output` (or `$MAKEFUN_OUTPUT_DIR`). It writes `board.json` (the ranked board), `data.js` (the dashboard's data), copies `dashboard/` and `screenshots/` to the output, and writes `dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. Open `dashboard/index.html` from the output in a browser — the page renders with no network, from `file://`.

## Method

The program reads the sealed DefiLlama snapshot (758 protocols, snapshot 2026-11-14) and scores every protocol that records no token. A row is genuine when it passes the watchlist's own exclusion rule on the snapshot's fields: no Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX category; no versioned name; no wrapped, staked or staking word; no exchange-branded name. That keeps wrapped and staked products of tokens that already trade — WBTC, Binance staked ETH — off a board about launches that have not happened yet. The snapshot carries no parent protocol, so the rule reads the fields it has, and the board says a protocol records no token, never that it has none.

Implied value follows from the snapshot's own figures, one function for every row (model `radar-2`; the value formula is the house model, unchanged from `radar-1`):

```
implied = round( tvl_usd x 0.25
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4) )
```

Age is the time since the protocol was first listed — how long it has run with no token; an unlisted age scores as 365 days. The board covers all 40 watchlist protocols plus 158 genuine pre-token protocols the list leaves out (198 rows), and sets the 24 largest live-token protocols aside with their market caps, so the market's own values are never mixed into the ranking. Each row carries a six-step farm plan derived from its category, chains, TVL and age, with what each step costs and how long it takes.

The dashboard shows a top-5 spotlight, the sortable board, a chain and category filter, a watchlist-only scope, a live-token tab, and a detail view per protocol with the model's inputs, why the row ranks where it does, and its farm plan.

---

<sub>Entered on [make.fun](https://make.fun/?ref=qjsvexkp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
