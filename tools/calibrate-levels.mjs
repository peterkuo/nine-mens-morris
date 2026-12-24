// Headless L1-L6 AI Calibration Gate for Nine Men's Morris
// Verifies:
//   1. Adjacent level score rate in 65%-92% (L2vL1, L3vL2, L4vL3, L5vL4, L6vL5)
//   2. L3-L6 1-move mill/win/block blunder rate = 0%
//   3. L4-L6 determinism = 100% (5x repeat)
//   4. P95 move latency: L1-L5 <= 400ms, L6 <= 1000ms
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 10 diverse 4-ply balanced opening positions (so each pair plays 20 games: 10 as White + 10 as Black)
function buildOpenings() {
  const rng = mulberry32(20260401);
  const out = [];
  for (let i = 0; i < 10; i++) {
    let st = E.initialState({ flying: true, drawLimit: 50 });
    for (let p = 0; p < 4; p++) {
      const legal = E.generateMoves(st).filter(m => m.capture < 0);
      st = E.applyMove(st, legal[Math.floor(rng() * legal.length)]);
    }
    out.push(st);
  }
  return out;
}

const latencies = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

function playGame(startState, lvW, lvB, rng) {
  let st = E.cloneState(startState);
  const repMap = new Map();
  const histKeys = [AI.hashStateForHistory(st)];

  for (let ply = 0; ply < 180; ply++) {
    const pk = E.positionKey(st);
    const rep = (repMap.get(pk) || 0) + 1;
    repMap.set(pk, rep);
    const res = E.getResult(st, rep);
    if (res.over) return res.winner;

    const lv = st.turn === 'w' ? lvW : lvB;
    const t0 = performance.now();
    const pick = AI.chooseMove(st, lv, { rng, historyKeys: histKeys });
    const dt = performance.now() - t0;
    latencies[lv].push(dt);
    if (!pick.move) return E.opponent(st.turn);
    st = E.applyMove(st, pick.move);
    histKeys.push(AI.hashStateForHistory(st));
  }
  return 'd';
}

function p95(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

const openings = buildOpenings();
const pairs = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]];
const rng = mulberry32(99887766);

let allPass = true;
console.log('=== 1. Adjacent Level Matchups (20 games each, color-swapped) ===');
for (const [hi, lo] of pairs) {
  let wins = 0, draws = 0, losses = 0;
  for (let i = 0; i < openings.length; i++) {
    AI.clearTT();
    const r1 = playGame(openings[i], hi, lo, rng);
    if (r1 === 'w') wins++; else if (r1 === 'd') draws++; else losses++;

    AI.clearTT();
    const r2 = playGame(openings[i], lo, hi, rng);
    if (r2 === 'b') wins++; else if (r2 === 'd') draws++; else losses++;
  }
  const total = wins + draws + losses;
  const scorePct = ((wins + 0.5 * draws) / total) * 100;
  const ok = scorePct >= 65 && scorePct <= 92;
  if (!ok) allPass = false;
  console.log(`L${hi} vs L${lo}: W=${wins} D=${draws} L=${losses}  Score=${scorePct.toFixed(1)}%  ${ok ? 'PASS' : 'FAIL (target 65-92%)'}`);
}

console.log('\n=== 2. Tactical Floor (L3-L6 1-move mill / block / mate = 0% blunder) ===');
const tacticCases = [
  { name: 'place_mill', fen: 'WW.....B.B..B........... w 7 6 0 3 f1d50', check: m => m.to === E.COORD_TO_IDX.g7 && m.capture >= 0 },
  { name: 'move_win',   fen: 'WW.WBBB..........W...... w 0 0 0 1 f1d50', check: m => m.from === E.COORD_TO_IDX.g4 && m.to === E.COORD_TO_IDX.g7 },
  { name: 'fly_win',    fen: 'WW..WBB........B........ w 0 0 0 1 f1d50', check: m => m.from === E.COORD_TO_IDX.g1 && m.to === E.COORD_TO_IDX.g7 },
  { name: 'blockade',   fen: 'BBB.W..WWBW......W...... w 0 0 0 1 f1d50', check: m => E.formatMove(m) === 'g1-g4' },
  { name: 'block_mill', fen: 'BB.......W...W.......... w 7 7 0 3 f1d50', check: m => m.to === E.COORD_TO_IDX.g7 }
];
for (const lv of [3, 4, 5, 6]) {
  let misses = 0;
  for (const tc of tacticCases) {
    AI.clearTT();
    const r = AI.chooseMove(E.fromFen(tc.fen), lv);
    if (!r.move || !tc.check(r.move)) misses++;
  }
  const ok = misses === 0;
  if (!ok) allPass = false;
  console.log(`L${lv}: ${tacticCases.length - misses}/${tacticCases.length} (${ok ? 'PASS' : 'FAIL'})`);
}

console.log('\n=== 3. Determinism (L4-L6 5x repeat) ===');
const detPos = E.fromFen('W.B..W..BW.W..B..W..B... w 2 2 0 8 f1d50');
for (const lv of [4, 5, 6]) {
  const seen = new Set();
  for (let k = 0; k < 5; k++) {
    AI.clearTT();
    seen.add(E.formatMove(AI.chooseMove(detPos, lv).move));
  }
  const ok = seen.size === 1;
  if (!ok) allPass = false;
  console.log(`L${lv}: ${ok ? '100% deterministic (' + [...seen][0] + ') PASS' : 'FAIL (' + [...seen].join(', ') + ')'}`);
}

console.log('\n=== 4. Latency P95 ===');
for (const lv of [1, 2, 3, 4, 5, 6]) {
  const p = p95(latencies[lv]);
  const cap = lv <= 5 ? 400 : 1000;
  const ok = p <= cap;
  if (!ok) allPass = false;
  console.log(`L${lv}: P95=${p.toFixed(1)}ms (cap <= ${cap}ms, n=${latencies[lv].length}) ${ok ? 'PASS' : 'FAIL'}`);
}

console.log('\nOVERALL:', allPass ? 'ALL GATES PASSED' : 'NEEDS TUNING');
if (!allPass) process.exit(1);
