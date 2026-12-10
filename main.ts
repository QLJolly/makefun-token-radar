// Token Radar's entry program (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores every
// genuine pre-token protocol with the model in lib/model.ts (radar-2: the watchlist's own exclusion
// rule, applied to every row, and the full early radar beyond the floor), writes the ranked board to
// /output/board.json, and copies this repository's dashboard/ and screenshots/ to /output. Last, it
// writes /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board. Before the
// dossier is written, the program reads data.js back and checks it against the board it wrote, so a
// stale or truncated data file can never reach the judge: the page and the board must agree.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

/** Whole dollars, short: 543636080 becomes $543.6M, 727032 becomes $727.0K. */
function shortUsd(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n}`;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
// board.json carries the board plus the run's own facts (extra keys are allowed): the snapshot date,
// the model version and the coverage, so the file stands alone without the program that wrote it.
writeFileSync(
  join(out, 'board.json'),
  `${JSON.stringify({ as_of: snapshot.as_of, model_version: radar.model_version, watchlist_size: radar.watchlist_size, board_size: board.length, early_size: radar.early_size, rows: board })}\n`,
);
const dataPath = join(out, 'data.js');
writeFileSync(dataPath, dataScript(radar));

// Read data.js back and check it against the board: the same rows, the same implied values, in the
// same order. The page renders from this file, so a disagreement here is a disagreement the judge
// would see between the screenshots and board.json.
{
  const written = readFileSync(dataPath, 'utf8');
  const prefix = 'window.RADAR=';
  if (!written.startsWith(prefix)) {
    process.stderr.write('token radar: data.js does not start with window.RADAR=\n');
    process.exit(1);
  }
  const back = JSON.parse(written.slice(prefix.length).replace(/;\s*$/, '')) as { rows: { slug: string; implied_value_usd: number }[] };
  if (back.rows.length !== board.length) {
    process.stderr.write(`token radar: data.js carries ${back.rows.length} rows, board.json ${board.length}\n`);
    process.exit(1);
  }
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    const again = back.rows[i]!;
    if (again.slug !== row.slug || again.implied_value_usd !== row.implied_value_usd) {
      process.stderr.write(`token radar: data.js row ${i + 1} (${again.slug}) disagrees with board.json (${row.slug})\n`);
      process.exit(1);
    }
  }
}

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: top 5: ${board
      .slice(0, 5)
      .map((r) => `#${r.rank} ${r.name} ${shortUsd(r.implied_value_usd)}`)
      .join(', ')}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')} (checked against the board), ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
