import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');

// Completely independent array-based Reference Model for Nine Men's Morris (zero shared logic)
const REF_COORDS = [
  'a7','d7','g7','g4','g1','d1','a1','a4',
  'b6','d6','f6','f4','f2','d2','b2','b4',
  'c5','d5','e5','e4','e3','d3','c3','c4'
];
const REF_MILLS = [
  ['a7','d7','g7'], ['g7','g4','g1'], ['g1','d1','a1'], ['a1','a4','a7'],
  ['b6','d6','f6'], ['f6','f4','f2'], ['f2','d2','b2'], ['b2','b4','b6'],
  ['c5','d5','e5'], ['e5','e4','e3'], ['e3','d3','c3'], ['c3','c4','c5'],
  ['d7','d6','d5'], ['g4','f4','e4'], ['d1','d2','d3'], ['a4','b4','c4']
].map(tr => tr.map(c => REF_COORDS.indexOf(c)));

const REF_ADJ = {
  a7:['d7','a4'], d7:['a7','g7','d6'], g7:['d7','g4'], g4:['g7','g1','f4'],
  g1:['g4','d1'], d1:['g1','a1','d2'], a1:['d1','a4'], a4:['a7','a1','b4'],
  b6:['d6','b4'], d6:['b6','f6','d7','d5'], f6:['d6','f4'], f4:['f6','f2','g4','e4'],
  f2:['f4','d2'], d2:['f2','b2','d1','d3'], b2:['d2','b4'], b4:['b6','b2','a4','c4'],
  c5:['d5','c4'], d5:['c5','e5','d6'], e5:['d5','e4'], e4:['e5','e3','f4'],
  e3:['e4','d3'], d3:['e3','c3','d2'], c3:['d3','c4'], c4:['c5','c3','b4']
};

function refInMill(board, sq, side) {
  return REF_MILLS.some(m => m.includes(sq) && m.every(i => board[i] === side));
}

function refCapturable(board, opp) {
  const oppSqs = [];
  for (let i = 0; i < 24; i++) if (board[i] === opp) oppSqs.push(i);
  const nonMill = oppSqs.filter(sq => !refInMill(board, sq, opp));
  return nonMill.length > 0 ? nonMill : oppSqs;
}

function refGenMoves(st) {
  const me = st.turn;
  const opp = me === 'w' ? 'b' : 'w';
  const myHand = me === 'w' ? st.wHand : st.bHand;
  const mySqs = [];
  for (let i = 0; i < 24; i++) if (st.board[i] === me) mySqs.push(i);
  if (myHand === 0 && mySqs.length < 3) return [];

  const moves = [];
  const tryEmit = (from, to) => {
    const nb = st.board.slice();
    if (from >= 0) nb[from] = '.';
    nb[to] = me;
    if (refInMill(nb, to, me)) {
      const caps = refCapturable(nb, opp);
      if (caps.length === 0) moves.push(`${from}:${to}:-1`);
      else for (const c of caps) moves.push(`${from}:${to}:${c}`);
    } else {
      moves.push(`${from}:${to}:-1`);
    }
  };

  if (myHand > 0) {
    for (let i = 0; i < 24; i++) if (st.board[i] === '.') tryEmit(-1, i);
  } else {
    const fly = st.flying && mySqs.length === 3;
    for (const from of mySqs) {
      if (fly) {
        for (let to = 0; to < 24; to++) if (st.board[to] === '.') tryEmit(from, to);
      } else {
        for (const nc of REF_ADJ[REF_COORDS[from]]) {
          const to = REF_COORDS.indexOf(nc);
          if (st.board[to] === '.') tryEmit(from, to);
        }
      }
    }
  }
  return moves;
}

function refApply(st, key) {
  const [from, to, cap] = key.split(':').map(Number);
  const nb = st.board.slice();
  const me = st.turn;
  let wHand = st.wHand, bHand = st.bHand;
  const bothPlaced = (wHand === 0 && bHand === 0);
  if (from < 0) {
    nb[to] = me;
    if (me === 'w') wHand--; else bHand--;
  } else {
    nb[from] = '.';
    nb[to] = me;
  }
  if (cap >= 0) nb[cap] = '.';
  const noCap = cap >= 0 ? 0 : (bothPlaced ? st.noCap + 1 : 0);
  return {
    board: nb, turn: me === 'w' ? 'b' : 'w',
    wHand, bHand, noCap, flying: st.flying, drawLimit: st.drawLimit
  };
}

function refResult(st, repCount) {
  const me = st.turn;
  const opp = me === 'w' ? 'b' : 'w';
  const myHand = me === 'w' ? st.wHand : st.bHand;
  const myCnt = st.board.filter(x => x === me).length;
  if (myHand === 0) {
    if (myCnt < 3) return { over: true, winner: opp, reason: 'fewer_than_3' };
    if (refGenMoves(st).length === 0) return { over: true, winner: opp, reason: 'no_moves' };
  }
  if (repCount >= 3) return { over: true, winner: 'd', reason: 'threefold' };
  if (st.noCap >= st.drawLimit) return { over: true, winner: 'd', reason: 'fifty_move' };
  return { over: false, winner: null, reason: null };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Differential test: 2,000 full random games across flying on/off & drawLimit 50/100', () => {
  const rng = mulberry32(20261225);
  let totalPlies = 0;
  let flyingReached = 0;
  let millCaptures = 0;
  let blockades = 0;
  let fewer3 = 0;
  let draws = 0;

  for (let g = 0; g < 2000; g++) {
    const flying = (g % 2 === 0);
    const drawLimit = (g % 4 < 2) ? 50 : 100;
    let es = E.initialState({ flying, drawLimit });
    let rs = { board: Array(24).fill('.'), turn: 'w', wHand: 9, bHand: 9, noCap: 0, flying, drawLimit };
    const repMap = new Map();

    for (let ply = 0; ply < 220; ply++) {
      const pKey = E.positionKey(es);
      const rep = (repMap.get(pKey) || 0) + 1;
      repMap.set(pKey, rep);

      const eMoves = E.generateMoves(es).map(m => `${m.from}:${m.to}:${m.capture}`).sort();
      const rMoves = refGenMoves(rs).sort();
      assert.deepEqual(eMoves, rMoves, `Move mismatch at game ${g} ply ${ply} fen=${E.toFen(es)}`);

      const eRes = E.getResult(es, rep);
      const rRes = refResult(rs, rep);
      assert.deepEqual(eRes, rRes, `Result mismatch at game ${g} ply ${ply}`);

      if (eRes.over) {
        if (eRes.reason === 'no_moves') blockades++;
        else if (eRes.reason === 'fewer_than_3') fewer3++;
        else draws++;
        break;
      }

      if (E.getPhase(es) === 'fly') flyingReached++;

      // Mix capture-biased games (even) and pure uniform random games (odd) for broad ending coverage
      const capMoves = eMoves.filter(k => !k.endsWith(':-1'));
      const pool = (g % 2 === 0 && capMoves.length > 0 && rng() < 0.7) ? capMoves : eMoves;
      const pick = pool[Math.floor(rng() * pool.length)];
      if (!pick.endsWith(':-1')) millCaptures++;

      const [from, to, capture] = pick.split(':').map(Number);
      es = E.applyMove(es, { from, to, capture });
      rs = refApply(rs, pick);
      totalPlies++;
    }
  }

  assert.ok(totalPlies > 80000, 'Expected >80k plies tested, got ' + totalPlies);
  assert.ok(millCaptures > 5000, 'Expected many mill captures');
  assert.ok(flyingReached > 500, 'Expected flying phase coverage');
  assert.ok(fewer3 > 100 && draws > 50, `Expected diverse endings: fewer3=${fewer3} blockades=${blockades} draws=${draws}`);
});
