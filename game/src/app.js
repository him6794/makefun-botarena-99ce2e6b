// BotArena app: Arena (live duel), Replay, Leaderboard, Compare versions,
// Developer. All screens are driven by the one deterministic engine in
// engine.js — no screen shows hard-coded results.
import {
  simulateDuel, runLeaderboard, compareVersions, ORDER_COUNT, START_CAPACITY,
} from './engine.js';
import { builtinBots, versionedBots } from './bots.js';

const DEFAULT_SEED = 20261223;
const viewEl = document.getElementById('view');
const bots = builtinBots();
const versions = versionedBots();
const botById = new Map(bots.map((b) => [b.id, b]));
const versionByKey = new Map(versions.map((b) => [`${b.id}@v${b.version}`, b]));

const state = {
  view: 'arena',
  arena: { botA: 'sprint', botB: 'taktik', seed: DEFAULT_SEED, duel: null, revealed: 0, timer: null },
  replay: { botA: 'sprint', botB: 'taktik', seed: DEFAULT_SEED, duel: null, cursor: 0 },
  leaderboard: null,
  compare: { x: 'taktik@v1', y: 'taktik@v2', result: null, selectedRow: null },
};

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const botName = (id) => botById.get(id)?.name || id;
const seedBanner = (seed, hash) => `<div class="banner" role="status">SEED ${esc(seed)} · LOG HASH <span class="hash">${esc(hash)}</span></div>`;

/** Flatten a duel into its 60 steps (playing 0, then playing 1). */
export function duelSteps(duel) {
  return duel.playings.flatMap((p) => p.steps);
}

/** Running totals (by bot id) and capacity (by bot id) after `revealed` steps. */
export function revealedState(duel, revealed) {
  const totals = { [duel.bots[0].id]: 0, [duel.bots[1].id]: 0 };
  const capacity = { [duel.bots[0].id]: START_CAPACITY, [duel.bots[1].id]: START_CAPACITY };
  for (let i = 0; i < revealed && i < 60; i++) {
    const step = duelSteps(duel)[i];
    const seatBot = step.playing === 0 ? duel.bots[0].id : duel.bots[1].id;
    const otherBot = step.playing === 0 ? duel.bots[1].id : duel.bots[0].id;
    if (step.winner !== null) {
      const winnerId = step.winner === 0 ? seatBot : otherBot;
      totals[winnerId] += step.earned;
      capacity[winnerId] = step.capacityAfter[step.winner];
    }
    // A bot that lost an order keeps its capacity; only the winner spends.
    capacity[seatBot] = step.capacityAfter[0];
    capacity[otherBot] = step.capacityAfter[1];
  }
  return { totals, capacity };
}

function botCard(kind, botId, totals, capacity, duel) {
  const bot = botById.get(botId);
  const version = duel?.bots.find((b) => b.id === botId);
  return `<section class="botcard ${kind}">
    <h3>${esc(bot?.name || botId)} ${version ? `<span class="muted">v${version.version}</span>` : ''}</h3>
    <p class="muted" style="margin:.3rem 0">${esc(bot?.description || '')}</p>
    <div class="score-big">${totals[botId] ?? 0}</div><div class="muted">points (both playings, revealed so far)</div>
    <div style="margin-top:.6rem">Capacity left: <strong>${capacity[botId] ?? START_CAPACITY} / ${START_CAPACITY}</strong></div>
    <div class="capbar"><div style="width:${((capacity[botId] ?? START_CAPACITY) / START_CAPACITY) * 100}%"></div></div>
  </section>`;
}

function stepDetail(duel, step) {
  const seat0Id = step.playing === 0 ? duel.bots[0].id : duel.bots[1].id;
  const seat1Id = step.playing === 0 ? duel.bots[1].id : duel.bots[0].id;
  const bidCell = (seat, botId) => {
    const bid = step.bids[seat];
    const problem = step.problems[seat];
    if (bid === null) return `<span class="pill pass">PASS</span> <span class="muted">${esc(problem)}</span>`;
    return `<span class="pill bid">${esc(bid)}</span> ${problem === null ? '<span class="pill win">valid</span>' : `<span class="pill lose">invalid — ${esc(problem)}</span>`}`;
  };
  const winnerName = step.winner === null ? 'nobody' : (step.winner === 0 ? seat0Id : seat1Id);
  return `<div class="card">
    <h2>Order #${step.orderIndex + 1} of ${ORDER_COUNT} — playing ${step.playing + 1} of 2 ${step.playing === 1 ? '(seats swapped)' : ''}</h2>
    <dl class="kv">
      <dt>Order</dt><dd>${step.order.size} capacity units · price ceiling ${step.order.ceiling} · cost ${3 * step.order.size}</dd>
      <dt>${esc(botName(seat0Id))} (seat 0, priority)</dt><dd>${bidCell(0, seat0Id)}</dd>
      <dt>${esc(botName(seat1Id))} (seat 1)</dt><dd>${bidCell(1, seat1Id)}</dd>
      <dt>Winner</dt><dd>${esc(winnerName)} — ${esc(step.why)}${step.earned ? ` · earned ${step.earned}` : ''}</dd>
      <dt>Capacity after</dt><dd>seat 0: ${step.capacityAfter[0]} · seat 1: ${step.capacityAfter[1]}</dd>
      <dt>Playing score after</dt><dd>seat 0: ${step.scoreAfter[0]} · seat 1: ${step.scoreAfter[1]}</dd>
    </dl>
  </div>`;
}

function orderStrip(duel, revealed, cursor) {
  const chips = duelSteps(duel).map((step, i) => {
    const cls = i < revealed ? 'done' : i === cursor ? 'current' : '';
    return `<span class="order-chip ${cls}" title="playing ${step.playing + 1}, order ${step.orderIndex + 1}">${step.orderIndex + 1}</span>`;
  }).join('');
  return `<div class="order-strip" aria-label="order progress">${chips}</div>`;
}

/* ---------------- Arena ---------------- */

function renderArena() {
  const a = state.arena;
  const duel = a.duel;
  const { totals, capacity } = duel ? revealedState(duel, a.revealed) : { totals: {}, capacity: {} };
  const current = duel && a.revealed > 0 ? duelSteps(duel)[a.revealed - 1] : null;
  const next = duel && a.revealed < 60 ? duelSteps(duel)[a.revealed] : null;
  const finished = duel && a.revealed >= 60;
  viewEl.innerHTML = `
    <div class="card">
      <h2>Arena — live duel</h2>
      <p class="muted">Pick two bots and a seed, then play the duel order by order. Both bids, the winner, capacity and running score are shown as each order is revealed. The same seed and bots always produce the same duel.</p>
      <div class="row">
        <label class="field">Bot A (seat 0 in playing 1)<select id="arena-a">${bots.map((b) => `<option value="${b.id}" ${a.botA === b.id ? 'selected' : ''}>${esc(b.name)} v${b.version}</option>`).join('')}</select></label>
        <label class="field">Bot B (seat 1 in playing 1)<select id="arena-b">${bots.map((b) => `<option value="${b.id}" ${a.botB === b.id ? 'selected' : ''}>${esc(b.name)} v${b.version}</option>`).join('')}</select></label>
        <label class="field">Seed<input id="arena-seed" type="number" value="${esc(a.seed)}" style="width:180px"></label>
        <button class="btn primary" id="arena-start">Start duel</button>
      </div>
      <p class="muted">Playing 2 repeats the same orders with the seats swapped, each bot starting again at ${START_CAPACITY} capacity. Seat 0 wins equal bids.</p>
    </div>
    ${duel ? seedBanner(a.seed, duel.hash) : ''}
    ${duel ? `<div class="card">
      <div class="grid2">
        ${botCard('a', a.botA, totals, capacity, duel)}
        ${botCard('b', a.botB, totals, capacity, duel)}
      </div>
      <div class="row" style="margin-top:1rem">
        <button class="btn primary" id="arena-play" ${finished ? 'disabled' : ''}>▶ Play</button>
        <button class="btn" id="arena-pause">⏸ Pause</button>
        <button class="btn" id="arena-step-back" ${a.revealed === 0 ? 'disabled' : ''}>← Step back</button>
        <button class="btn" id="arena-step" ${finished ? 'disabled' : ''}>Step forward →</button>
        <button class="btn" id="arena-to-replay">Open in Replay</button>
      </div>
      <p style="margin-top:.8rem">Revealed <strong>${a.revealed} / 60</strong> steps ${finished ? '— duel finished' : ''}</p>
      <div class="progress"><div style="width:${(a.revealed / 60) * 100}%"></div></div>
      ${orderStrip(duel, a.revealed, a.revealed)}
      ${current ? stepDetail(duel, current) : '<p class="muted">No order revealed yet — press Play or Step forward.</p>'}
      ${next && !finished ? `<p class="muted">Next: order #${next.orderIndex + 1} of ${ORDER_COUNT} (playing ${next.playing + 1}) — ${next.order.size} units, ceiling ${next.order.ceiling}. Bids are hidden until revealed.</p>` : ''}
      ${finished ? `<div class="card"><h2>Duel result</h2><p>${duel.winner === null ? 'Draw' : `<strong>${esc(botName(duel.winner))}</strong> wins`} — ${esc(botName(duel.bots[0].id))} ${duel.totals[duel.bots[0].id]} : ${duel.totals[duel.bots[1].id]} ${esc(botName(duel.bots[1].id))}. Seed ${esc(a.seed)}, log hash <code>${esc(duel.hash)}</code>.</p>
        <button class="btn primary" id="arena-export">Export duel JSON</button> <button class="btn" id="arena-copy-hash">Copy seed + hash</button></div>` : ''}
    </div>` : '<p class="muted">Start a duel to see it play here.</p>'}
  `;
  wireArena();
}

function wireArena() {
  const a = state.arena;
  const $ = (id) => document.getElementById(id);
  $('arena-start')?.addEventListener('click', () => {
    stopArenaTimer();
    a.botA = $('arena-a').value; a.botB = $('arena-b').value;
    a.seed = Number($('arena-seed').value) || DEFAULT_SEED;
    if (a.botA === a.botB) { a.botB = a.botA === 'sprint' ? 'taktik' : 'sprint'; }
    a.duel = simulateDuel(botById.get(a.botA), botById.get(a.botB), a.seed);
    a.revealed = 0;
    renderArena();
  });
  $('arena-play')?.addEventListener('click', () => {
    if (!a.duel || a.revealed >= 60) return;
    stopArenaTimer();
    a.timer = setInterval(() => {
      a.revealed++;
      if (a.revealed >= 60) stopArenaTimer();
      renderArena();
    }, 700);
    renderArena();
  });
  $('arena-pause')?.addEventListener('click', () => { stopArenaTimer(); renderArena(); });
  $('arena-step')?.addEventListener('click', () => { if (a.duel && a.revealed < 60) { stopArenaTimer(); a.revealed++; renderArena(); } });
  $('arena-step-back')?.addEventListener('click', () => { if (a.revealed > 0) { stopArenaTimer(); a.revealed--; renderArena(); } });
  $('arena-to-replay')?.addEventListener('click', () => {
    state.replay.botA = a.botA; state.replay.botB = a.botB; state.replay.seed = a.seed;
    state.replay.duel = simulateDuel(botById.get(a.botA), botById.get(a.botB), a.seed);
    state.replay.cursor = Math.max(0, a.revealed - 1);
    showView('replay');
  });
  $('arena-export')?.addEventListener('click', () => {
    if (!a.duel) return;
    navigator.clipboard?.writeText(exportDuelLog(a.duel)).catch(() => {});
    showView('developer');
  });
  $('arena-copy-hash')?.addEventListener('click', () => {
    if (a.duel) navigator.clipboard?.writeText(`seed ${a.seed} hash ${a.duel.hash}`).catch(() => {});
  });
}
function stopArenaTimer() { if (state.arena.timer) { clearInterval(state.arena.timer); state.arena.timer = null; } }

/* ---------------- Replay ---------------- */

function loadReplay() {
  const r = state.replay;
  r.duel = simulateDuel(botById.get(r.botA), botById.get(r.botB), r.seed);
  r.cursor = 0;
}
function renderReplay() {
  const r = state.replay;
  if (!r.duel) loadReplay();
  const duel = r.duel;
  const step = duelSteps(duel)[r.cursor];
  const revealed = r.cursor + 1;
  const { totals, capacity } = revealedState(duel, revealed);
  viewEl.innerHTML = `
    <div class="card">
      <h2>Replay — step through a finished duel</h2>
      <p class="muted">Reopen any duel from its seed. Stepping re-simulates nothing: the engine rebuilds the exact same log, and each step explains why an order was won or lost.</p>
      <div class="row">
        <label class="field">Bot A<select id="replay-a">${bots.map((b) => `<option value="${b.id}" ${r.botA === b.id ? 'selected' : ''}>${esc(b.name)} v${b.version}</option>`).join('')}</select></label>
        <label class="field">Bot B<select id="replay-b">${bots.map((b) => `<option value="${b.id}" ${r.botB === b.id ? 'selected' : ''}>${esc(b.name)} v${b.version}</option>`).join('')}</select></label>
        <label class="field">Seed<input id="replay-seed" type="number" value="${esc(r.seed)}" style="width:180px"></label>
        <button class="btn primary" id="replay-load">Load replay</button>
      </div>
    </div>
    ${seedBanner(r.seed, duel.hash)}
    <div class="card">
      <div class="grid2">${botCard('a', r.botA, totals, capacity, duel)}${botCard('b', r.botB, totals, capacity, duel)}</div>
      <div class="row" style="margin-top:1rem">
        <button class="btn" id="replay-prev" ${r.cursor === 0 ? 'disabled' : ''}>← Previous order</button>
        <button class="btn primary" id="replay-next" ${r.cursor >= 59 ? 'disabled' : ''}>Next order →</button>
        <label class="field">Jump to step (1–60)<input id="replay-jump" type="number" min="1" max="60" value="${r.cursor + 1}" style="width:120px"></label>
        <button class="btn" id="replay-jump-go">Go</button>
        <button class="btn" id="replay-export">Export duel JSON</button>
      </div>
      <p>Showing step <strong>${r.cursor + 1} / 60</strong> (playing ${step.playing + 1}, order ${step.orderIndex + 1} of ${ORDER_COUNT}).</p>
      <div class="progress"><div style="width:${((r.cursor + 1) / 60) * 100}%"></div></div>
      ${orderStrip(duel, r.cursor + 1, r.cursor)}
      ${stepDetail(duel, step)}
      <p class="muted">Final result: ${duel.winner === null ? 'draw' : `<strong>${esc(botName(duel.winner))}</strong> wins`} — ${esc(botName(duel.bots[0].id))} ${duel.totals[duel.bots[0].id]} : ${duel.totals[duel.bots[1].id]} ${esc(botName(duel.bots[1].id))}.</p>
    </div>`;
  const $ = (id) => document.getElementById(id);
  $('replay-load')?.addEventListener('click', () => {
    r.botA = $('replay-a').value; r.botB = $('replay-b').value;
    r.seed = Number($('replay-seed').value) || DEFAULT_SEED;
    if (r.botA === r.botB) r.botB = r.botA === 'sprint' ? 'taktik' : 'sprint';
    loadReplay(); renderReplay();
  });
  $('replay-prev')?.addEventListener('click', () => { if (r.cursor > 0) { r.cursor--; renderReplay(); } });
  $('replay-next')?.addEventListener('click', () => { if (r.cursor < 59) { r.cursor++; renderReplay(); } });
  $('replay-jump-go')?.addEventListener('click', () => { const v = Number($('replay-jump').value); if (v >= 1 && v <= 60) { r.cursor = v - 1; renderReplay(); } });
  $('replay-export')?.addEventListener('click', () => { navigator.clipboard?.writeText(exportDuelLog(r.duel)).catch(() => {}); showView('developer'); });
}

/* ---------------- Leaderboard ---------------- */

function renderLeaderboard() {
  if (!state.leaderboard) state.leaderboard = runLeaderboard(bots);
  const { standings, results, seedBase } = state.leaderboard;
  viewEl.innerHTML = `
    <div class="card">
      <h2>Leaderboard — round-robin of all built-in bots</h2>
      <p class="muted">Every pair of built-in bots plays both seat orders on fixed seeds (starting at ${seedBase}, +17 per duel). League points: 3 per win, 1 per draw. Average score is the mean duel total.</p>
      <table><thead><tr><th>#</th><th>Bot</th><th>Wins</th><th>Draws</th><th>Losses</th><th>Points</th><th>Average score</th></tr></thead>
      <tbody>${standings.map((r, i) => `<tr><td>${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td><td>${r.averageScore}</td></tr>`).join('')}</tbody></table>
      <details style="margin-top:1rem"><summary class="muted">All ${results.length} duels (seed, bots, totals, hash)</summary>
      <table style="margin-top:.5rem"><thead><tr><th>Seed</th><th>Bot A</th><th>Bot B</th><th>Total A</th><th>Total B</th><th>Winner</th><th>Hash</th></tr></thead>
      <tbody>${results.map((r) => `<tr><td>${r.seed}</td><td>${esc(botName(r.botA))}</td><td>${esc(botName(r.botB))}</td><td>${r.totals[r.botA]}</td><td>${r.totals[r.botB]}</td><td>${r.winner ? esc(botName(r.winner)) : 'draw'}</td><td><code>${r.hash}</code></td></tr>`).join('')}</tbody></table></details>
    </div>`;
}

/* ---------------- Compare versions ---------------- */

const COMPARE_SEEDS = [101, 202, 303];
function renderCompare() {
  const c = state.compare;
  const opponents = bots.filter((b) => b.id !== 'taktik');
  const run = () => {
    c.result = compareVersions(versionByKey.get(c.x), versionByKey.get(c.y), opponents, COMPARE_SEEDS);
    c.selectedRow = null;
  };
  if (!c.result) run();
  const selected = c.selectedRow != null ? c.result.rows[c.selectedRow] : null;
  viewEl.innerHTML = `
    <div class="card">
      <h2>Version comparison — same opponents, same seeds</h2>
      <p class="muted">Version X and version Y are run against the same three opponents on the same seeds. The changed-orders list shows every order (in either playing) whose winner differs between the versions.</p>
      <div class="row">
        <label class="field">Version X<select id="cmp-x">${versions.map((v) => `<option value="${v.id}@v${v.version}" ${c.x === `${v.id}@v${v.version}` ? 'selected' : ''}>${esc(v.name)} v${v.version}</option>`).join('')}</select></label>
        <label class="field">Version Y<select id="cmp-y">${versions.map((v) => `<option value="${v.id}@v${v.version}" ${c.y === `${v.id}@v${v.version}` ? 'selected' : ''}>${esc(v.name)} v${v.version}</option>`).join('')}</select></label>
        <button class="btn primary" id="cmp-run">Run comparison</button>
      </div>
      <p class="muted">Seeds: ${COMPARE_SEEDS.join(', ')} · opponents: ${opponents.map((b) => esc(b.name)).join(', ')}.</p>
    </div>
    <div class="compare-layout">
      <div>
        <div class="card">
          <h2>Results</h2>
          <table><thead><tr><th>Opponent</th><th>Seed</th><th>${esc(versionByKey.get(c.x)?.name || c.result.versionX)} v${versionByKey.get(c.x)?.version || ''} total</th><th>${esc(versionByKey.get(c.y)?.name || c.result.versionY)} v${versionByKey.get(c.y)?.version || ''} total</th><th>Changed orders</th></tr></thead>
          <tbody>${c.result.rows.map((r, i) => `<tr class="clickable ${c.selectedRow === i ? 'selected' : ''}" data-row="${i}"><td>${esc(r.opponentName)}</td><td>${r.seed}</td><td><strong>${r.xTotal}</strong></td><td><strong>${r.yTotal}</strong></td><td>${r.changedOrders.length}</td></tr>`).join('')}</tbody></table>
          <p class="muted">Click a row to list the orders where the result changed.</p>
        </div>
        ${selected ? `<div class="card"><h2>Changed orders — ${esc(selected.opponentName)}, seed ${selected.seed}</h2>
          ${selected.changedOrders.length ? `<table><thead><tr><th>Playing</th><th>Order</th><th>Size / ceiling</th><th>Bids (X duel)</th><th>Bids (Y duel)</th><th>Winner X → Y</th></tr></thead><tbody>
          ${selected.changedOrders.map((o) => `<tr><td>${o.playing + 1}</td><td>#${o.orderIndex + 1}</td><td>${o.order.size} / ${o.order.ceiling}</td><td><code>${o.bidsX.map((b) => b ?? 'PASS').join(' vs ')}</code></td><td><code>${o.bidsY.map((b) => b ?? 'PASS').join(' vs ')}</code></td><td>${esc(o.winnerX || 'nobody')} → ${esc(o.winnerY || 'nobody')}</td></tr>`).join('')}</tbody></table>` : '<p>No order changed winner between the versions on this seed.</p>'}
          <p class="muted">Log hashes: X <code>${selected.hashX}</code>, Y <code>${selected.hashY}</code>.</p></div>` : ''}
      </div>
      <aside class="card dev-card">
        <h2>Developer API</h2>
        <p class="muted">A bot is one function:</p>
        <pre class="code">decide(view) → integer bid | null (pass)

// view.order:   { index, size, ceiling }
// view.ownCapacity, view.ordersLeft, view.scores
// view.rand():   deterministic stream for this playing</pre>
        <p>The engine calls <code>decide(view)</code> once per order, in both playings, and records every bid, winner and score in the duel log.</p>
        <p><button class="btn" id="cmp-export-last">Export last duel as JSON</button></p>
        <p class="muted">Full interface, example bot and JSON import live on the Developer screen.</p>
      </aside>
    </div>`;
  const $ = (id) => document.getElementById(id);
  $('cmp-run')?.addEventListener('click', () => {
    c.x = $('cmp-x').value; c.y = $('cmp-y').value;
    if (c.x === c.y) return;
    run(); renderCompare();
  });
  viewEl.querySelectorAll('[data-row]').forEach((el) => el.addEventListener('click', () => { c.selectedRow = Number(el.dataset.row); renderCompare(); }));
  $('cmp-export-last')?.addEventListener('click', () => showView('developer'));
}

/* ---------------- Developer ---------------- */

/** Serialize a duel log for export (JSON). */
export function exportDuelLog(duel) {
  return JSON.stringify(duel, null, 2);
}

/** Parse a duel log exported by exportDuelLog. Returns null when invalid. */
export function importDuelLog(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed?.format !== 'botarena-duel/v1' || !Array.isArray(parsed.playings) || parsed.playings.length !== 2) return null;
    if (!parsed.playings.every((p) => Array.isArray(p.steps) && p.steps.length === ORDER_COUNT)) return null;
    return parsed;
  } catch { return null; }
}

function renderDeveloper() {
  const duel = state.replay.duel || state.arena.duel;
  viewEl.innerHTML = `
    <div class="card">
      <h2>Developer — the bot interface</h2>
      <p class="muted">A bot is a JavaScript function or module that receives the visible state and returns a bid or pass. The engine never hides the rules: bids, winners, capacity and scores are all in the log.</p>
      <h3>Interface</h3>
      <pre class="code">// A bot: { id, name, version, decide(view) }
decide(view) → integer bid | null (pass)

view = {
  seed, playing (0 or 1), seat (0 = seat priority, 1),
  order: { index, size (1-5), ceiling (8-28) },
  ownCapacity (24 at the start of each playing),
  ordersLeft (orders still to play after this one),
  scores: { botId: playing-local score },
  rand: () => number in [0, 1) — deterministic per seed, bot and playing
}
A bid is valid only when it is an integer above the cost
(3 × size), not above the ceiling, and capacity covers the size.
Lowest valid bid wins; equal bids go to seat 0. Winner earns bid − cost.</pre>
      <h3>Example bot (bids a share of the headroom)</h3>
      <pre class="code">export function makeBotExample() {
  return {
    id: 'example', name: 'Example', version: 1,
    decide(view) {
      const cost = 3 * view.order.size;
      if (view.ownCapacity &lt; view.order.size || view.order.ceiling &lt;= cost) return null;
      const headroom = view.order.ceiling - cost;
      return cost + Math.max(1, Math.min(3, Math.floor(headroom / 3)));
    },
  };
}</pre>
      <h3>How to add a bot</h3>
      <ol>
        <li>Add a factory in <code>game/src/bots.js</code> returning <code>{ id, name, version, decide }</code>.</li>
        <li>Register it in <code>builtinBots()</code> (it then appears in Arena, Replay and the Leaderboard round-robin) and in <code>versionedBots()</code> for comparisons.</li>
        <li>Keep it deterministic: never use <code>Math.random()</code> or the clock — use <code>view.rand()</code>, seeded by the duel.</li>
      </ol>
      <h3>Built-in bots</h3>
      <ul>${bots.map((b) => `<li><strong>${esc(b.name)} v${b.version}</strong> — ${esc(b.description)}</li>`).join('')}</ul>
    </div>
    <div class="card">
      <h2>Export a duel log</h2>
      <p class="muted">Exports the current replay duel, or the arena duel when no replay is loaded.</p>
      <textarea id="dev-export" readonly>${duel ? esc(exportDuelLog(duel)) : 'Start a duel in Arena or load one in Replay first.'}</textarea>
      <p><button class="btn" id="dev-copy-export">Copy JSON</button></p>
    </div>
    <div class="card">
      <h2>Import a duel log</h2>
      <p class="muted">Paste an exported duel log; BotArena validates its shape and opens it in Replay.</p>
      <textarea id="dev-import" placeholder='{"format": "botarena-duel/v1", "seed": …}'></textarea>
      <p><button class="btn primary" id="dev-import-go">Import into Replay</button> <span id="dev-import-msg" class="muted"></span></p>
    </div>`;
  const $ = (id) => document.getElementById(id);
  $('dev-copy-export')?.addEventListener('click', () => navigator.clipboard?.writeText($('dev-export').value).catch(() => {}));
  $('dev-import-go')?.addEventListener('click', () => {
    const parsed = importDuelLog($('dev-import').value);
    if (!parsed) { $('dev-import-msg').textContent = 'That is not a botarena-duel/v1 log with two playings of 30 steps.'; return; }
    state.replay.botA = parsed.bots[0].id; state.replay.botB = parsed.bots[1].id;
    state.replay.seed = parsed.seed; state.replay.duel = parsed; state.replay.cursor = 0;
    showView('replay');
  });
}

/* ---------------- Navigation & shots ---------------- */

const RENDERERS = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper };
function showView(view) {
  stopArenaTimer();
  state.view = view;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  RENDERERS[view]();
}
document.getElementById('tabs').addEventListener('click', (event) => {
  const view = event.target.closest('.tab')?.dataset.view;
  if (view) showView(view);
});

/** Stage a screenshot scene (?shot=arena|replay|leaderboard|compare, &seed=N). */
function stageShot() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const seed = Number(params.get('seed')) || DEFAULT_SEED;
  if (shot === 'arena') {
    state.arena.botA = 'marge'; state.arena.botB = 'taktik'; state.arena.seed = seed;
    state.arena.duel = simulateDuel(botById.get('marge'), botById.get('taktik'), seed);
    state.arena.revealed = 6; // mid-duel, playing 1: Taktik out-bids Marge and earns margin
    showView('arena');
  } else if (shot === 'replay') {
    state.replay.botA = 'marge'; state.replay.botB = 'taktik'; state.replay.seed = seed;
    loadReplay(); state.replay.cursor = 9; // 10th step: Marge takes a large order for 10 points
    showView('replay');
  } else if (shot === 'leaderboard') {
    showView('leaderboard');
  } else if (shot === 'compare') {
    state.compare.x = 'taktik@v1'; state.compare.y = 'taktik@v2'; state.compare.result = null;
    showView('compare');
  } else return false;
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
  return true;
}

if (!stageShot()) showView('arena');
