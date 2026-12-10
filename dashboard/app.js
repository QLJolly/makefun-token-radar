// Token Launch Radar — the page.
//
// Reads window.RADAR (written by main.ts from the sealed snapshot) and
// renders the board, the live-token set-aside and one detail view per
// protocol. No network: every figure comes from the data file beside it.

const DATA = window.RADAR;
const rows = DATA.rows.slice();
const live = DATA.live.slice();

const $ = (id) => document.getElementById(id);
const els = {
  meta: $("meta"), spotGrid: $("spotGrid"), search: $("search"),
  category: $("category"), chain: $("chain"), watchOnly: $("watchOnly"),
  sort: $("sort"), count: $("count"), rows: $("rows"),
  boardWrap: $("boardWrap"), liveWrap: $("liveWrap"),
  liveCount: $("liveCount"), liveRows: $("liveRows"),
  detail: $("detail"), detailBody: $("detailBody"),
  backBtn: $("backBtn"), controls: $("controls"), asOf: $("asOf"),
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n) {
  if (n === null || n === undefined) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + Math.round(n);
}

function pct(v) {
  if (v === null || v === undefined) return "—";
  const cls = v > 0 ? "up" : v < 0 ? "down" : "flat";
  const sign = v > 0 ? "+" : "";
  return '<span class="' + cls + '">' + sign + v.toFixed(1) + "%</span>";
}

function ageText(days) {
  if (!days) return "—";
  if (days >= 365) return (days / 365).toFixed(1) + "y";
  if (days >= 30) return Math.round(days / 30) + "mo";
  return days + "d";
}

function catName(c) { return c || "Uncategorised"; }

function fillSelect(select, label, counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  let html = '<option value="">' + esc(label) + " (" + total + ")</option>";
  Object.keys(counts).sort().forEach((k) => {
    html += '<option value="' + esc(k) + '">' + esc(k) + " (" + counts[k] + ")</option>";
  });
  select.innerHTML = html;
}

function currentFilter() {
  return {
    q: els.search.value.trim().toLowerCase(),
    cat: els.category.value,
    chain: els.chain.value,
    watch: els.watchOnly.checked,
    sort: els.sort.value,
  };
}

function applyFilter(list, f) {
  let out = list.filter((r) => {
    if (f.watch && !r.watchlist) return false;
    if (f.cat && catName(r.category) !== f.cat) return false;
    if (f.chain && !r.chains.includes(f.chain)) return false;
    if (f.q && !(r.name.toLowerCase().includes(f.q) || r.slug.includes(f.q))) return false;
    return true;
  });
  const by = {
    value: (a, b) => b.implied_value_usd - a.implied_value_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => b.age_days - a.age_days,
    name: (a, b) => a.name.localeCompare(b.name),
  }[f.sort] || ((a, b) => a.rank - b.rank);
  return out.sort(by);
}

function renderBoard() {
  const f = currentFilter();
  const list = applyFilter(rows, f);
  els.count.textContent =
    list.length + " of " + rows.length + " pre-token protocols" +
    (f.watch ? " · watchlist only" : "") +
    (f.cat ? " · " + f.cat : "") +
    (f.chain ? " · " + f.chain : "");
  if (!list.length) {
    els.rows.innerHTML = '<tr><td colspan="8" class="empty">Nothing matches — loosen the filters.</td></tr>';
    return;
  }
  els.rows.innerHTML = list.map((r) => (
    "<tr data-slug=\"" + esc(r.slug) + "\">" +
    '<td class="num"><span class="rank-badge">' + r.rank + "</span></td>" +
    "<td><b>" + esc(r.name) + "</b>" +
    (r.watchlist ? '<span class="watch">★ watchlist</span>' : "") +
    "<br><span style=\"color:var(--muted);font-size:12px\">" + esc(r.slug) + "</span></td>" +
    "<td>" + esc(catName(r.category)) + "</td>" +
    "<td>" + r.chains.slice(0, 3).map((c) => '<span class="pill">' + esc(c) + "</span>").join("") +
    (r.chains.length > 3 ? ' <span class="pill">+' + (r.chains.length - 3) + "</span>" : "") + "</td>" +
    '<td class="num">' + money(r.tvl_usd) + "</td>" +
    '<td class="num">' + pct(r.change_7d) + "</td>" +
    '<td class="num">' + ageText(r.age_days) + "</td>" +
    '<td class="num"><b>' + money(r.implied_value_usd) + "</b></td>" +
    "</tr>"
  )).join("");
}

function renderSpot() {
  els.spotGrid.innerHTML = rows.slice(0, 5).map((r) => (
    '<div class="spot-card" data-slug="' + esc(r.slug) + '">' +
    '<div class="rk">#' + r.rank + " · " + esc(catName(r.category)) + "</div>" +
    '<div class="nm">' + esc(r.name) + "</div>" +
    '<div class="vl">' + money(r.implied_value_usd) + " implied</div>" +
    '<div class="ct">' + money(r.tvl_usd) + " TVL · " + ageText(r.age_days) + " running</div>" +
    "</div>"
  )).join("");
}

function renderLive() {
  els.liveCount.textContent =
    live.length + " largest protocols whose token already trades, set aside from the board";
  els.liveRows.innerHTML = live.map((r, i) => (
    "<tr>" +
    '<td class="num">' + (i + 1) + "</td>" +
    "<td><b>" + esc(r.name) + "</b><br><span style=\"color:var(--muted);font-size:12px\">" + esc(r.slug) + "</span></td>" +
    "<td>" + esc(r.symbol || "—") + "</td>" +
    "<td>" + esc(catName(r.category)) + "</td>" +
    '<td class="num">' + money(r.tvl_usd) + "</td>" +
    '<td class="num"><b>' + money(r.mcap_usd) + "</b></td>" +
    "</tr>"
  )).join("");
}

function whyLine(r) {
  const b = r.breakdown;
  const growthWord = b.growthPct > 0 ? "growing" : b.growthPct < 0 ? "shrinking" : "flat";
  return "Rank #" + r.rank + " because " + money(r.tvl_usd) + " of TVL × 0.25 × a growth factor of " +
    b.growthFactor.toFixed(2) + " (" + growthWord + " " + (b.growthPct > 0 ? "+" : "") +
    b.growthPct.toFixed(1) + "% over 7 days) × a maturity factor of " + b.maturityFactor.toFixed(2) +
    " (" + r.age_days + " days running with no token recorded) = " + money(r.implied_value_usd) +
    " of implied value.";
}

function renderDetail(slug) {
  const r = rows.find((x) => x.slug === slug);
  if (!r) { showTab("board"); return; }
  const b = r.breakdown;
  els.detailBody.innerHTML =
    '<div class="detail-head"><div><h2>' + esc(r.name) +
    (r.watchlist ? ' <span class="watch">★ on the watchlist</span>' : "") +
    "</h2><p style=\"color:var(--muted);margin:4px 0 0\">" + esc(r.slug) + " · " +
    esc(catName(r.category)) + " · " +
    r.chains.map((c) => esc(c)).join(", ") + "</p></div>" +
    '<div style="text-align:right"><div style="font-size:26px;font-weight:700;color:var(--cyan)">' +
    money(r.implied_value_usd) + '</div><div style="color:var(--muted);font-size:13px">implied value · rank #' + r.rank + "</div></div></div>" +
    '<div class="why"><b>Why this rank.</b> ' + esc(whyLine(r)) + "</div>" +
    '<div class="breakdown">' +
    stat("TVL", money(r.tvl_usd), "whole dollars, truncated") +
    stat("7-day change", r.change_7d === null ? "not reported" : (r.change_7d > 0 ? "+" : "") + r.change_7d.toFixed(2) + "%", "growth factor " + b.growthFactor.toFixed(2)) +
    stat("Age", r.age_days + " days", "maturity factor " + b.maturityFactor.toFixed(2)) +
    stat("Listed", r.listed_at || "not reported", "snapshot as of " + esc(DATA.asOf)) +
    "</div>" +
    "<h2>How to farm it — 6 steps</h2>" +
    '<ol class="steps">' + r.farm_steps.map((s) => "<li>" + esc(s) + "</li>").join("") + "</ol>" +
    "<h2>Snapshot record</h2>" +
    '<div class="record"><code>slug</code> ' + esc(r.slug) +
    " · <code>name</code> " + esc(r.name) +
    " · <code>category</code> " + esc(r.category || "null") +
    " · <code>chains</code> " + esc(r.chains.join(", ")) +
    " · <code>tvl_usd</code> " + r.tvl_usd.toLocaleString("en-US") +
    " · <code>change_7d</code> " + (r.change_7d === null ? "null" : r.change_7d) +
    " · <code>mcap_usd</code> null (records no token)" +
    " · <code>listed_at</code> " + esc(r.listed_at || "null") +
    " · <code>gecko_id</code> null · <code>symbol</code> null</div>";
  els.boardWrap.hidden = true;
  els.liveWrap.hidden = true;
  els.controls.hidden = true;
  els.detail.hidden = false;
  els.detail.scrollIntoView();
}

function stat(k, v, s) {
  return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) +
    '</div><div class="s">' + esc(s) + "</div></div>";
}

function showTab(tab) {
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === tab);
  });
  els.detail.hidden = true;
  if (tab === "live") {
    els.boardWrap.hidden = true;
    els.controls.hidden = true;
    els.liveWrap.hidden = false;
  } else {
    els.boardWrap.hidden = false;
    els.controls.hidden = false;
    els.liveWrap.hidden = true;
  }
}

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const slug = h.get("detail");
  if (slug) { renderDetail(slug); return; }
  const cat = h.get("filter");
  if (cat) {
    showTab("board");
    els.category.value = cat;
    renderBoard();
    return;
  }
  showTab("board");
  renderBoard();
}

function init() {
  els.meta.innerHTML =
    "<b>" + rows.length + "</b> pre-token protocols<br>" +
    "watchlist " + rows.filter((r) => r.watchlist).length + " of " + DATA.floorUsd.toLocaleString("en-US") + "+ floor<br>" +
    "snapshot " + esc(DATA.asOf);
  els.asOf.textContent = DATA.asOf;

  const catCounts = {};
  const chainCounts = {};
  rows.forEach((r) => {
    const c = catName(r.category);
    catCounts[c] = (catCounts[c] || 0) + 1;
    r.chains.forEach((ch) => { chainCounts[ch] = (chainCounts[ch] || 0) + 1; });
  });
  fillSelect(els.category, "All categories", catCounts);
  fillSelect(els.chain, "All chains", chainCounts);

  renderSpot();
  renderLive();
  ["search", "category", "chain", "watchOnly", "sort"].forEach((id) => {
    $(id).addEventListener("input", renderBoard);
    $(id).addEventListener("change", renderBoard);
  });
  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => { location.hash = ""; showTab(t.dataset.tab); renderBoard(); });
  });
  els.rows.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-slug]");
    if (tr) location.hash = "detail=" + tr.dataset.slug;
  });
  els.spotGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-slug]");
    if (card) location.hash = "detail=" + card.dataset.slug;
  });
  els.backBtn.addEventListener("click", () => { location.hash = ""; showTab("board"); });
  window.addEventListener("hashchange", readHash);
  readHash();
}

init();
