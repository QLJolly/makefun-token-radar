// Token launch radar — entrypoint.
//
// Reads the sealed DefiLlama snapshot, builds the ranked board, and writes
// everything the grade reads: board.json, data.js for the dashboard,
// dashboard/ and screenshots/ copied into the output, and dossier.json
// built by the kit's vendor/makefun-board.ts.
//
//   node main.ts --input input/snapshot.json --output out
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
//
// Defaults: input /input/snapshot.json, output /output (or
// MAKEFUN_OUTPUT_DIR when set). Standard library only; Node 22+.
//
// The build is checked before anything is written: the board's ranks,
// ordering, watchlist coverage and farm steps are asserted, and the board
// is built twice to prove the run is deterministic — the grade runs the
// program twice and both runs must write the same bytes.

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBoard } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

function copyTree(src: string, dest: string): void {
  if (!existsSync(src)) return;
  if (resolve(src) === resolve(dest)) return;
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}

// Every invariant the gate checks on the board, asserted before writing.
function checkBoard(board: ReturnType<typeof buildBoard>, watchlist: string[]): void {
  const rows = board.rows;
  if (rows.length < 100) throw new Error(`board too small: ${rows.length} rows`);
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    if (r.rank !== i + 1) throw new Error(`rank gap at ${r.slug}: ${r.rank} != ${i + 1}`);
    if (seen.has(r.slug)) throw new Error(`duplicate slug ${r.slug}`);
    seen.add(r.slug);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      throw new Error(`bad implied value for ${r.slug}`);
    }
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) {
      throw new Error(`board not sorted at ${r.slug}`);
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      throw new Error(`bad farm step count for ${r.slug}`);
    }
    for (const s of r.farm_steps) {
      const n = s.trim().length;
      if (n < 20 || n > 600) throw new Error(`bad farm step length for ${r.slug}: ${n}`);
    }
  });
  const missing = watchlist.filter((s) => !seen.has(s));
  if (missing.length) throw new Error(`watchlist missing: ${missing.join(", ")}`);
  if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) {
    throw new Error("board ranks nothing: all implied values equal");
  }
}

function main(): void {
  const argv = process.argv.slice(2);
  const inputPath = flag(argv, "--input") ?? "/input/snapshot.json";
  const outDir =
    flag(argv, "--output") ??
    process.env.MAKEFUN_OUTPUT_DIR ??
    "/output";

  const snap = JSON.parse(readFileSync(inputPath, "utf8"));

  // Build twice: the two runs must agree byte for byte.
  const first = buildBoard(snap);
  const second = buildBoard(snap);
  if (JSON.stringify(first) !== JSON.stringify(second)) {
    throw new Error("board build is not deterministic");
  }
  checkBoard(first, snap.watchlist);
  const board = first;

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, "dashboard"), { recursive: true });
  mkdirSync(join(outDir, "screenshots"), { recursive: true });

  // The ranked board, minified to one line.
  const boardDoc = {
    competition: "token-radar-01",
    as_of: board.asOf,
    floor_usd: board.floorUsd,
    rows: board.rows,
  };
  writeFileSync(join(outDir, "board.json"), JSON.stringify(boardDoc) + "\n", "utf8");

  // The dashboard's data, loaded by dashboard/index.html as ../data.js.
  const dataDoc = {
    asOf: board.asOf,
    floorUsd: board.floorUsd,
    rows: board.rows,
    live: board.live,
  };
  writeFileSync(
    join(outDir, "data.js"),
    "window.RADAR = " + JSON.stringify(dataDoc) + ";\n",
    "utf8",
  );

  // The page and its screenshots travel with the entry.
  copyTree(join(HERE, "dashboard"), join(outDir, "dashboard"));
  copyTree(join(HERE, "screenshots"), join(outDir, "screenshots"));

  // The dossier is whatever the kit library writes from those files.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, "dossier.json"), dossier);

  const watchRows = board.rows.filter((r) => r.watchlist).length;
  console.log(
    `radar: ${board.rows.length} board rows (${watchRows} watchlist), ` +
      `${board.live.length} live-token rows, top ${board.rows[0]?.slug} ` +
      `at $${board.rows[0]?.implied_value_usd}, dossier ${dossier.length} bytes`,
  );
}

main();
