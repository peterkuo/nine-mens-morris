import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const C = require('../classics.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Board conservation, FEN & PGN round-trip invariants', () => {
  const rng = mulberry32(42);
  for (let g = 0; g < 60; g++) {
    const rules = { flying: g % 2 === 0, drawLimit: g % 3 === 0 ? 100 : 50 };
    const init = E.initialState(rules);
    let st = E.cloneState(init);
    const moves = [];
    const states = [E.cloneState(st)];

    for (let ply = 0; ply < 80; ply++) {
      // Disjoint masks & stone count bounds
      assert.equal(st.whiteMask & st.blackMask, 0);
      assert.ok(E.popcount(st.whiteMask) + st.whiteHand <= 9);
      assert.ok(E.popcount(st.blackMask) + st.blackHand <= 9);

      // FEN round-trip exact equality
      const fen = E.toFen(st);
      const parsed = E.fromFen(fen);
      assert.deepEqual(parsed, st);

      const res = E.getResult(st, 1);
      if (res.over) {
        if (res.winner !== 'd') assert.equal(E.generateMoves(st).length, 0);
        break;
      }

      const legal = E.generateMoves(st);
      const mv = legal[Math.floor(rng() * legal.length)];
      const prevOpp = E.popcount(st.turn === 'w' ? st.blackMask : st.whiteMask);
      const next = E.applyMove(st, mv);
      const nextOpp = E.popcount(st.turn === 'w' ? next.blackMask : next.whiteMask);
      if (mv.capture >= 0) assert.equal(nextOpp, prevOpp - 1);
      else assert.equal(nextOpp, prevOpp);

      moves.push(mv);
      states.push(next);
      st = next;
    }

    // Export & import notation round-trip
    const pgn = E.exportNotation(init, moves);
    const imp = E.importNotation(pgn);
    assert.ok(imp, 'Notation import must succeed');
    assert.equal(imp.moves.length, moves.length);
    assert.deepEqual(imp.finalState, st);
  }
});

test('D4 (8 symmetries) and Auto16 (16 graph automorphisms) exact invariance', () => {
  const rng = mulberry32(777);
  let st = E.initialState({ flying: true, drawLimit: 50 });

  for (let step = 0; step < 30; step++) {
    const baseMoves = E.generateMoves(st);
    const baseEval = AI.evaluateStatic(st.whiteMask, st.blackMask, st.turn === 'w', st.whiteHand, st.blackHand, true);

    for (let k = 0; k < 8; k++) {
      const ts = E.transformState(st, k, false);
      const tMoves = E.generateMoves(ts).map(m => `${m.from}:${m.to}:${m.capture}`).sort();
      const expected = baseMoves.map(m => {
        const tm = E.transformMove(m, k, false);
        return `${tm.from}:${tm.to}:${tm.capture}`;
      }).sort();
      assert.deepEqual(tMoves, expected, `D4 symmetry ${k} move mismatch at step ${step}`);

      const tEval = AI.evaluateStatic(ts.whiteMask, ts.blackMask, ts.turn === 'w', ts.whiteHand, ts.blackHand, true);
      assert.equal(tEval, baseEval, `D4 symmetry ${k} eval mismatch at step ${step}`);
    }

    // Also verify all 16 automorphisms (including outer <-> inner ring swap) preserve exact legal move count & eval
    for (let k = 0; k < 16; k++) {
      const ts = E.transformState(st, k, true);
      assert.equal(E.generateMoves(ts).length, baseMoves.length);
      const tEval = AI.evaluateStatic(ts.whiteMask, ts.blackMask, ts.turn === 'w', ts.whiteHand, ts.blackHand, true);
      assert.equal(tEval, baseEval);
    }

    if (baseMoves.length === 0) break;
    st = E.applyMove(st, baseMoves[Math.floor(rng() * baseMoves.length)]);
  }
});

test('All classics.js entries have valid FENs and 100% legal move sequences', () => {
  assert.ok(C.ITEMS.length >= 8);
  for (const item of C.ITEMS) {
    let st = item.fen ? E.fromFen(item.fen) : E.initialState(item.rules);
    assert.ok(st, 'Invalid FEN in ' + item.id);
    for (const ms of item.moves) {
      const mv = E.parseMove(ms);
      assert.ok(mv && E.isLegalMove(st, mv), `Illegal move ${ms} in ${item.id}`);
      st = E.applyMove(st, mv);
    }
  }
});
