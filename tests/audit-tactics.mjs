import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

test('Tactics: L3-L6 never miss 1-move mill capture (placement, movement, flying)', () => {
  // 1. Placement: White has a7(0), d7(1); Black occupies a4(7) and d6(9) so g7(2) is the unique 1-move mill!
  const placePos = E.fromFen('WW.....B.B..B........... w 7 6 0 3 f1d50');
  // 2. Movement: White has a7(0), d7(1), g4(3), d5(17); g4-g7 forms mill & wins vs Black's 3 stones
  const movePos = E.fromFen('WW.WBBB..........W...... w 0 0 0 1 f1d50');
  // 3. Flying: White has 3 stones a7(0), d7(1), g1(4); g1-g7 wins immediately
  const flyPos = E.fromFen('WW..WBB........B........ w 0 0 0 1 f1d50');

  for (const lv of [3, 4, 5, 6]) {
    AI.clearTT();
    const r1 = AI.chooseMove(placePos, lv);
    assert.equal(r1.move.to, E.COORD_TO_IDX.g7, `L${lv} missed placement mill`);
    assert.ok(r1.move.capture >= 0);

    AI.clearTT();
    const r2 = AI.chooseMove(movePos, lv);
    assert.equal(r2.move.from, E.COORD_TO_IDX.g4, `L${lv} missed movement mill win`);
    assert.equal(r2.move.to, E.COORD_TO_IDX.g7);

    AI.clearTT();
    const r3 = AI.chooseMove(flyPos, lv);
    assert.equal(r3.move.from, E.COORD_TO_IDX.g1, `L${lv} missed flying mill win`);
    assert.equal(r3.move.to, E.COORD_TO_IDX.g7);
  }
});

test('Tactics: L3-L6 never miss 1-move blockade mate (困斃絕殺)', () => {
  // Moving g1(4)->g4(3) seals all 4 Black stones (a7,d7,g7,d6) with 0 legal moves
  const pos = E.fromFen('BBB.W..WWBW......W...... w 0 0 0 1 f1d50');
  for (const lv of [3, 4, 5, 6]) {
    AI.clearTT();
    const r = AI.chooseMove(pos, lv);
    assert.equal(E.formatMove(r.move), 'g1-g4', `L${lv} missed blockade mate`);
  }
});

test('Tactics: Windmill (雙成三風車) running-mill execution', () => {
  // White has b6(8), d6(9), f6(10), c5(16), e5(18); moving d6->d5 closes inner mill & captures
  // (No-flying variant or with 4+ Black stones: d6-d5 immediately closes mill & captures)
  const pos = E.fromFen('...BBBBBWWW.....W.W..... w 0 0 0 1 f0d50');
  for (const lv of [4, 5, 6]) {
    AI.clearTT();
    const r = AI.chooseMove(pos, lv);
    assert.equal(r.move.from, E.COORD_TO_IDX.d6, `L${lv} missed windmill slide`);
    assert.equal(r.move.to, E.COORD_TO_IDX.d5);
    assert.ok(r.move.capture >= 0);
  }
});

test('Tactics: 1-move defensive block during placement', () => {
  // Black threatens mill at g7 (has a7, d7); White has no immediate mill -> must block g7!
  const pos = E.fromFen('BB.......W...W.......... w 7 7 0 3 f1d50');
  for (const lv of [3, 4, 5, 6]) {
    AI.clearTT();
    const r = AI.chooseMove(pos, lv);
    assert.equal(r.move.to, E.COORD_TO_IDX.g7, `L${lv} failed to block opponent mill at g7`);
  }
});

test('Evaluation: opponentLevel reflects opponent strength without masking forced losses', () => {
  const s0 = E.initialState();
  const evL1 = AI.evaluate(s0, { profile: 'fast', opponentLevel: 1 });
  const evL3 = AI.evaluate(s0, { profile: 'fast', opponentLevel: 3 });
  const evL6 = AI.evaluate(s0, { profile: 'fast', opponentLevel: 6 });
  assert.ok(evL1.winProb > evL3.winProb && evL3.winProb > evL6.winProb,
    `Expected winProb L1(${evL1.winProb}) > L3(${evL3.winProb}) > L6(${evL6.winProb})`);

  // Forced loss position: Black to move with 3 stones and White threatens unstoppable mate
  const losingPos = E.fromFen('WW..WBB........B........ w 0 0 0 1 f1d50');
  const evWin = AI.evaluate(losingPos, { profile: 'fast', opponentLevel: 6 });
  assert.ok(evWin.mate && evWin.mate.kind === 'win', 'Expected solved forced win');
});

test('Determinism: L4-L6 repeat 5x identically on same position', () => {
  const pos = E.fromFen('W.B..W..BW.W..B..W..B... w 2 2 0 8 f1d50');
  for (const lv of [4, 5, 6]) {
    const first = (() => { AI.clearTT(); return E.formatMove(AI.chooseMove(pos, lv).move); })();
    for (let k = 0; k < 4; k++) {
      AI.clearTT();
      const again = E.formatMove(AI.chooseMove(pos, lv).move);
      assert.equal(again, first, `L${lv} non-deterministic on repeat ${k + 1}`);
    }
  }
});
