// Token launch radar — the value model.
//
// The snapshot is a frozen DefiLlama record. This module turns it into a
// ranked board of protocols that record no token yet. Nothing here names a
// protocol: every figure comes from the snapshot's own fields.

export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface SnapFile {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

export interface ModelBreakdown {
  growthFactor: number;
  maturityFactor: number;
  ageDays: number;
  growthPct: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  watchlist: boolean;
  listed_at: string | null;
  breakdown: ModelBreakdown;
}

export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
}

export interface BuiltBoard {
  asOf: string;
  floorUsd: number;
  rows: BoardRow[];
  live: LiveRow[];
}

// --- the exclusion rule -------------------------------------------------
// A protocol is off the board when it looks like a wrapped, staked or
// bridged product of a token that already trades, a centralised exchange,
// or a versioned re-release of something else.

const BLOCKED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

const EXCHANGE_BRANDS = [
  "binance",
  "coinbase",
  "bybit",
  "kraken",
  "bitget",
  "okx",
  "bitfinex",
  "gemini",
];

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function recordsNoToken(p: SnapProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

export function isExcluded(p: SnapProtocol): boolean {
  if (p.category !== null && BLOCKED_CATEGORIES.has(p.category)) return true;
  const name = p.name ?? "";
  if (VERSION_TAIL.test(name)) return true;
  if (WRAPPED_WORD.test(name)) return true;
  const firstWord = name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (EXCHANGE_BRANDS.includes(firstWord)) return true;
  return false;
}

// --- the value model ------------------------------------------------------
// Implied value = TVL x 0.25 x growth factor x maturity factor.
//   growth factor   = 1 + clamp(7d change, -60, +120) / 100 x 0.5
//   maturity factor = 0.6 + min(age in days, 1095) / 1095 x 0.4
// A protocol that has run a long time with no token and is still growing
// earns a higher multiple on its TVL; a shrinking one earns a lower one.

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function ageInDays(listedAt: string | null, asOf: string): number {
  if (!listedAt) return 0;
  const start = Date.parse(listedAt + "T00:00:00Z");
  const end = Date.parse(asOf + "T00:00:00Z");
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

export function impliedValue(p: SnapProtocol, asOf: string): {
  value: number;
  breakdown: ModelBreakdown;
} {
  const growthPct = p.change_7d ?? 0;
  const growthFactor = 1 + (clamp(growthPct, -60, 120) / 100) * 0.5;
  const days = ageInDays(p.listed_at, asOf);
  const maturityFactor = 0.6 + (Math.min(days, 1095) / 1095) * 0.4;
  const value = Math.round(p.tvl_usd * 0.25 * growthFactor * maturityFactor);
  return {
    value: Math.max(1, value),
    breakdown: { growthFactor, maturityFactor, ageDays: days, growthPct },
  };
}

// --- farm plans -----------------------------------------------------------
// Six steps per protocol. The weekly qualifying action depends on what the
// protocol does; the amounts and the clock depend on its size and age.

interface CategoryPlay {
  action: string;
  weekly: string;
  verb: string;
}

const PLAYS: Record<string, CategoryPlay> = {
  Dexs: {
    action: "swap through its pools",
    weekly: "swap a small amount through a different pool",
    verb: "trade",
  },
  Lending: {
    action: "supply collateral and borrow a small amount against it",
    weekly: "adjust the supplied collateral or the borrow slightly",
    verb: "lend",
  },
  RWA: {
    action: "mint or hold a tokenised real-world position",
    weekly: "top up the position or hold it through the week",
    verb: "hold",
  },
  Yield: {
    action: "deposit into its highest-TVL vault",
    weekly: "add a little more to the vault or move between its vaults",
    verb: "deposit",
  },
  "Yield Aggregator": {
    action: "deposit into its auto-compounding vault",
    weekly: "add a little more to the vault and let it compound",
    verb: "deposit",
  },
  Derivatives: {
    action: "open a small perpetual or options position",
    weekly: "open and close a small position on a different market",
    verb: "trade",
  },
  CDP: {
    action: "open a vault and mint a small amount of its stable asset",
    weekly: "mint or repay a small amount to keep the vault active",
    verb: "mint",
  },
  "Risk Curators": {
    action: "allocate to one of its curated vaults",
    weekly: "review the vault allocation and shift a little between curators",
    verb: "allocate",
  },
  "Onchain Capital Allocator": {
    action: "deposit into one of its allocator vaults",
    weekly: "check the vault's allocation and add a little more",
    verb: "allocate",
  },
  "Prediction Market": {
    action: "place a small trade on an open market",
    weekly: "trade a small amount on a fresh market",
    verb: "trade",
  },
  Payments: {
    action: "route a small real payment through the network",
    weekly: "send another small payment to a different counterparty",
    verb: "pay",
  },
  "Basis Trading": {
    action: "deposit into its basis vault",
    weekly: "add a little to the basis vault",
    verb: "deposit",
  },
  "Collateral Markets": {
    action: "supply collateral to one of its markets",
    weekly: "adjust the supplied collateral a little",
    verb: "supply",
  },
  "Staking Pool": {
    action: "stake a small amount in the pool",
    weekly: "add a little more stake or restake the rewards",
    verb: "stake",
  },
  Chain: {
    action: "bridge a small amount onto the chain and use a native app",
    weekly: "use another native app on the chain",
    verb: "use",
  },
  "CDP Manager": {
    action: "open a managed vault position",
    weekly: "rebalance the managed vault slightly",
    verb: "manage",
  },
};

const DEFAULT_PLAY: CategoryPlay = {
  action: "use its core feature with a small position",
  weekly: "repeat the core interaction with a slightly different input",
  verb: "use",
};

function playFor(category: string | null): CategoryPlay {
  return (category !== null && PLAYS[category]) || DEFAULT_PLAY;
}

function money(n: number): string {
  return "$" + n.toLocaleString("en-US");
}

export function farmPlan(p: SnapProtocol, ageDays: number): string[] {
  const play = playFor(p.category);
  const mainChain = p.chains[0] ?? "its home chain";
  const otherChain = p.chains[1];
  const big = p.tvl_usd >= 100_000_000;
  const stake = big ? "$500–$1,000" : "$200–$500";
  const floatNote = big ? "$50–$100" : "$25–$50";
  const holdWeeks = ageDays >= 365 ? "four weeks" : "two weeks";
  const chainLine = otherChain
    ? `, then repeat it once on ${otherChain}`
    : "";
  return [
    `Set up a fresh wallet on ${mainChain} and load it with ${floatNote} for gas plus a small farming float; keep this wallet separate from your main holdings so every ${p.name} interaction is easy to trace later. About ${floatNote} in gas, 10 minutes.`,
    `Make a first real interaction: ${play.action} on ${mainChain} with a small amount, around $25–$50, and confirm the transaction landed before doing anything else. About $25–$50 plus gas, 15 minutes.`,
    `Put a meaningful position to work: ${stake} into ${p.name}, and leave it in place for at least ${holdWeeks} so the position reads as a genuine user rather than a one-off test. About ${stake} of capital, 20 minutes to set up.`,
    `Do the weekly qualifying action: ${play.weekly} on ${mainChain}${chainLine}. Repeat it every week, same wallet, similar size, so the activity forms a steady pattern instead of a single burst. About $25–$50 a week plus gas, 15 minutes a week.`,
    `Use a second angle on the protocol: try its other feature, a different pool or vault, or its governance forum and docs, and keep a note of what you did and when. Free to a few dollars in gas, 30 minutes.`,
    `Track and exit cleanly: record your transaction hashes and dates, watch ${p.name} for a token or points announcement, and be ready to withdraw or claim within a day of any snapshot news. Free, 10 minutes a week of checking.`,
  ];
}

// --- the board -------------------------------------------------------------

export function buildBoard(snap: SnapFile): BuiltBoard {
  const watch = new Set(snap.watchlist);
  const candidates = snap.protocols.filter(
    (p) => recordsNoToken(p) && !isExcluded(p),
  );
  const rows: BoardRow[] = candidates
    .map((p) => {
      const { value, breakdown } = impliedValue(p, snap.as_of);
      return {
        slug: p.slug,
        name: p.name,
        rank: 0,
        implied_value_usd: value,
        farm_steps: farmPlan(p, breakdown.ageDays),
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        age_days: breakdown.ageDays,
        watchlist: watch.has(p.slug),
        listed_at: p.listed_at,
        breakdown,
      };
    })
    .sort(
      (a, b) =>
        b.implied_value_usd - a.implied_value_usd ||
        b.tvl_usd - a.tvl_usd ||
        a.slug.localeCompare(b.slug),
    );
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });

  const live: LiveRow[] = snap.protocols
    .filter((p) => p.mcap_usd !== null)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      change_7d: p.change_7d,
    }));

  return { asOf: snap.as_of, floorUsd: snap.floor_usd, rows, live };
}
