import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PvP = require('../pvp.js');

test('P2P Protocol Guard: rejects duplicate, out-of-order, stale matchId & malformed packets', () => {
  const g = PvP.createProtocolGuard('match-100');

  // Malformed
  assert.equal(g.validatePacket(null).ok, false);
  assert.equal(g.validatePacket({}).ok, false);
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 0, move: { from: -1, to: 0, capture: -1 } }).reason, 'bad_seq');
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 1, move: { from: 'x', to: 0, capture: -1 } }).reason, 'bad_move_shape');

  // Valid seq 1
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 1, move: { from: -1, to: 9, capture: -1 } }).ok, true);

  // Duplicate seq 1
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 1, move: { from: -1, to: 9, capture: -1 } }).reason, 'duplicate');

  // Out-of-order seq 3 (skipping 2)
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 3, move: { from: -1, to: 11, capture: -1 } }).reason, 'out_of_order');

  // Stale match replay
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-099', seq: 2, move: { from: -1, to: 11, capture: -1 } }).reason, 'stale_match');

  // Valid seq 2
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 2, move: { from: -1, to: 11, capture: -1 } }).ok, true);

  // Reset for rematch clears seq
  g.reset('match-101');
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-100', seq: 1, move: { from: -1, to: 0, capture: -1 } }).reason, 'stale_match');
  assert.equal(g.validatePacket({ t: 'move', matchId: 'match-101', seq: 1, move: { from: -1, to: 0, capture: -1 } }).ok, true);
});

test('P2P Rules normalization & AI assist permissions', () => {
  const r1 = PvP.normalizeRules({ undo: 'none', assist: 'white', flying: false, drawLimit: 100 });
  assert.deepEqual(r1, { undo: 'none', assist: 'white', assistCap: 3, flying: false, drawLimit: 100 });
  assert.equal(PvP.canUseAssist(r1, 'w'), true);
  assert.equal(PvP.canUseAssist(r1, 'b'), false);

  const r2 = PvP.normalizeRules({ assist: 'black' });
  assert.equal(PvP.canUseAssist(r2, 'w'), false);
  assert.equal(PvP.canUseAssist(r2, 'b'), true);

  const r3 = PvP.normalizeRules({ assist: 'both' });
  assert.equal(PvP.canUseAssist(r3, 'w'), true);
  assert.equal(PvP.canUseAssist(r3, 'b'), true);

  const r4 = PvP.normalizeRules({ assist: 'off' });
  assert.equal(PvP.canUseAssist(r4, 'w'), false);
  assert.equal(PvP.canUseAssist(r4, 'b'), false);
});
