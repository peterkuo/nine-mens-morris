'use strict';

// Nine Men's Morris 24-bit Bitboard Engine
// Board indexing (0..23):
//   Outer ring  (0..7):  a7, d7, g7, g4, g1, d1, a1, a4
//   Middle ring (8..15): b6, d6, f6, f4, f2, d2, b2, b4
//   Inner ring  (16..23): c5, d5, e5, e4, e3, d3, c3, c4
const NmmEngine = (() => {
  const COORDS = Object.freeze([
    'a7', 'd7', 'g7', 'g4', 'g1', 'd1', 'a1', 'a4',
    'b6', 'd6', 'f6', 'f4', 'f2', 'd2', 'b2', 'b4',
    'c5', 'd5', 'e5', 'e4', 'e3', 'd3', 'c3', 'c4'
  ]);

  const COORD_TO_IDX = Object.freeze(
    Object.fromEntries(COORDS.map((c, i) => [c, i]))
  );

  // 7x7 grid coordinates (col 0..6, row 0..6) for rendering & SVG layout
  const GRID_POS = Object.freeze([
    [0, 0], [3, 0], [6, 0], [6, 3], [6, 6], [3, 6], [0, 6], [0, 3],
    [1, 1], [3, 1], [5, 1], [5, 3], [5, 5], [3, 5], [1, 5], [1, 3],
    [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]
  ]);

  // 16 legal mills (triples of indices)
  const MILLS = Object.freeze([
    // Outer ring
    [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
    // Middle ring
    [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
    // Inner ring
    [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
    // Radial spokes
    [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23]
  ]);

  const MILL_MASKS = new Int32Array(16);
  for (let i = 0; i < 16; i++) {
    MILL_MASKS[i] = (1 << MILLS[i][0]) | (1 << MILLS[i][1]) | (1 << MILLS[i][2]);
  }

  // For each square 0..23, the exact 2 mills containing it (as bitmasks)
  const SQ_MILLS = Array.from({ length: 24 }, () => []);
  const SQ_MILL_MASKS = Array.from({ length: 24 }, () => new Int32Array(2));
  for (let m = 0; m < 16; m++) {
    const mask = MILL_MASKS[m];
    for (const sq of MILLS[m]) {
      SQ_MILLS[sq].push(MILLS[m]);
    }
  }
  for (let sq = 0; sq < 24; sq++) {
    for (let k = 0; k < 2; k++) {
      const triple = SQ_MILLS[sq][k];
      SQ_MILL_MASKS[sq][k] = (1 << triple[0]) | (1 << triple[1]) | (1 << triple[2]);
    }
  }

  // Adjacency lists and bitmasks
  const ADJ = Array.from({ length: 24 }, () => []);
  const ADJ_MASK = new Int32Array(24);
  const EDGES = [];
  for (let r = 0; r < 3; r++) {
    const base = r * 8;
    for (let k = 0; k < 8; k++) {
      const a = base + k;
      const b = base + ((k + 1) & 7);
      ADJ[a].push(b);
      ADJ[b].push(a);
      EDGES.push([a, b]);
    }
  }
  for (const k of [1, 3, 5, 7]) {
    ADJ[k].push(8 + k);
    ADJ[8 + k].push(k);
    EDGES.push([k, 8 + k]);
    ADJ[8 + k].push(16 + k);
    ADJ[16 + k].push(8 + k);
    EDGES.push([8 + k, 16 + k]);
  }
  for (let sq = 0; sq < 24; sq++) {
    ADJ[sq].sort((a, b) => a - b);
    let m = 0;
    for (const nb of ADJ[sq]) m |= (1 << nb);
    ADJ_MASK[sq] = m;
  }

  // D4 symmetries (8) + full graph automorphisms D4 x Z2 (16, including outer<->inner ring swap)
  const D4_MAPS = [];
  const AUTO16_MAPS = [];
  for (let flipRing = 0; flipRing < 2; flipRing++) {
    for (let mirror = 0; mirror < 2; mirror++) {
      for (let rot = 0; rot < 4; rot++) {
        const map = new Uint8Array(24);
        for (let r = 0; r < 3; r++) {
          const nr = flipRing ? (2 - r) : r;
          for (let k = 0; k < 8; k++) {
            let nk = (k + rot * 2) & 7;
            if (mirror) nk = (10 - nk) & 7;
            map[r * 8 + k] = nr * 8 + nk;
          }
        }
        AUTO16_MAPS.push(map);
        if (!flipRing) D4_MAPS.push(map);
      }
    }
  }

  const ALL24_MASK = (1 << 24) - 1;

  function popcount(n) {
    n = n - ((n >>> 1) & 0x55555555);
    n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
    return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function normalizeRules(r) {
    if (!r || typeof r !== 'object') return { flying: true, drawLimit: 50 };
    return {
      flying: r.flying !== false,
      drawLimit: Number(r.drawLimit) === 100 ? 100 : 50
    };
  }

  function rulesEqual(a, b) {
    const na = normalizeRules(a);
    const nb = normalizeRules(b);
    return na.flying === nb.flying && na.drawLimit === nb.drawLimit;
  }

  function initialState(rules) {
    return {
      whiteMask: 0,
      blackMask: 0,
      turn: 'w',
      whiteHand: 9,
      blackHand: 9,
      noCapturePlies: 0,
      moveNumber: 1,
      rules: normalizeRules(rules)
    };
  }

  function cloneState(s) {
    return {
      whiteMask: s.whiteMask,
      blackMask: s.blackMask,
      turn: s.turn,
      whiteHand: s.whiteHand,
      blackHand: s.blackHand,
      noCapturePlies: s.noCapturePlies,
      moveNumber: s.moveNumber,
      rules: { flying: s.rules.flying, drawLimit: s.rules.drawLimit }
    };
  }

  function opponent(side) {
    return side === 'w' ? 'b' : 'w';
  }

  function isInMill(mask, sq) {
    const m0 = SQ_MILL_MASKS[sq][0];
    if ((mask & m0) === m0) return true;
    const m1 = SQ_MILL_MASKS[sq][1];
    return (mask & m1) === m1;
  }

  function getMillsForMask(mask) {
    const out = [];
    for (let i = 0; i < 16; i++) {
      if ((mask & MILL_MASKS[i]) === MILL_MASKS[i]) out.push(MILLS[i]);
    }
    return out;
  }

  function millMaskOf(mask) {
    let inMill = 0;
    for (let i = 0; i < 16; i++) {
      const mm = MILL_MASKS[i];
      if ((mask & mm) === mm) inMill |= mm;
    }
    return inMill;
  }

  // Returns bitmask of opponent stones that can legally be captured.
  function capturableMask(oppMask) {
    if (oppMask === 0) return 0;
    const nonMill = oppMask & ~millMaskOf(oppMask);
    return nonMill !== 0 ? nonMill : oppMask;
  }

  function getPhase(state, side) {
    const s = side || state.turn;
    const hand = s === 'w' ? state.whiteHand : state.blackHand;
    if (hand > 0) return 'place';
    const mask = s === 'w' ? state.whiteMask : state.blackMask;
    const cnt = popcount(mask);
    if (cnt === 3 && state.rules.flying) return 'fly';
    return 'move';
  }

  function canFly(state, side) {
    return getPhase(state, side) === 'fly';
  }

  // Check if moving/placing `from -> to` by `state.turn` forms a mill.
  function formsMillAfter(state, from, to) {
    let myMask = state.turn === 'w' ? state.whiteMask : state.blackMask;
    if (from >= 0) myMask &= ~(1 << from);
    myMask |= (1 << to);
    return isInMill(myMask, to);
  }

  function getCapturableSquares(state) {
    const oppMask = state.turn === 'w' ? state.blackMask : state.whiteMask;
    const capMask = capturableMask(oppMask);
    const out = [];
    let m = capMask;
    while (m) {
      const lsb = m & -m;
      out.push(31 - Math.clz32(lsb));
      m ^= lsb;
    }
    return out;
  }

  // Generate all legal atomic moves: { from: -1|0..23, to: 0..23, capture: -1|0..23 }
  function generateMoves(state) {
    const moves = [];
    const isW = state.turn === 'w';
    const myMask = isW ? state.whiteMask : state.blackMask;
    const oppMask = isW ? state.blackMask : state.whiteMask;
    const myHand = isW ? state.whiteHand : state.blackHand;
    const occ = myMask | oppMask;
    const empty = (~occ) & ALL24_MASK;

    // If hand is empty and player has < 3 stones, game is already lost (0 legal moves).
    if (myHand === 0 && popcount(myMask) < 3) return moves;

    const capMaskAll = capturableMask(oppMask);

    function emit(from, to, newMyMask) {
      if (isInMill(newMyMask, to) && capMaskAll !== 0) {
        let cm = capMaskAll;
        while (cm) {
          const lsb = cm & -cm;
          const cap = 31 - Math.clz32(lsb);
          moves.push({ from, to, capture: cap });
          cm ^= lsb;
        }
      } else {
        moves.push({ from, to, capture: -1 });
      }
    }

    if (myHand > 0) {
      let em = empty;
      while (em) {
        const lsb = em & -em;
        const to = 31 - Math.clz32(lsb);
        emit(-1, to, myMask | lsb);
        em ^= lsb;
      }
      return moves;
    }

    const flying = state.rules.flying && popcount(myMask) === 3;
    let srcMask = myMask;
    while (srcMask) {
      const sLsb = srcMask & -srcMask;
      const from = 31 - Math.clz32(sLsb);
      const baseMask = myMask ^ sLsb;
      let dst = flying ? empty : (ADJ_MASK[from] & empty);
      while (dst) {
        const dLsb = dst & -dst;
        const to = 31 - Math.clz32(dLsb);
        emit(from, to, baseMask | dLsb);
        dst ^= dLsb;
      }
      srcMask ^= sLsb;
    }
    return moves;
  }

  function isLegalMove(state, move) {
    if (!move || typeof move !== 'object') return false;
    const legal = generateMoves(state);
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      if (m.from === move.from && m.to === move.to && m.capture === move.capture) return true;
    }
    return false;
  }

  // Apply an atomic legal move and return a new state (does not mutate input).
  function applyMove(state, move) {
    const next = cloneState(state);
    const isW = state.turn === 'w';
    const toBit = 1 << move.to;

    if (move.from < 0) {
      if (isW) {
        next.whiteMask |= toBit;
        next.whiteHand -= 1;
      } else {
        next.blackMask |= toBit;
        next.blackHand -= 1;
      }
    } else {
      const fromBit = 1 << move.from;
      if (isW) {
        next.whiteMask = (next.whiteMask ^ fromBit) | toBit;
      } else {
        next.blackMask = (next.blackMask ^ fromBit) | toBit;
      }
    }

    if (move.capture >= 0) {
      const capBit = 1 << move.capture;
      if (isW) next.blackMask &= ~capBit;
      else next.whiteMask &= ~capBit;
      next.noCapturePlies = 0;
    } else if (state.whiteHand === 0 && state.blackHand === 0) {
      // Standard WMD: 50-move no-capture clock runs once placement is complete.
      next.noCapturePlies = state.noCapturePlies + 1;
    } else {
      next.noCapturePlies = 0;
    }

    if (!isW) next.moveNumber += 1;
    next.turn = isW ? 'b' : 'w';
    return next;
  }

  // Position key for threefold repetition (ignores moveNumber and noCapturePlies).
  function positionKey(state) {
    return `${state.whiteMask.toString(16)}:${state.blackMask.toString(16)}:${state.turn}:${state.whiteHand}:${state.blackHand}:${state.rules.flying ? 1 : 0}`;
  }

  function getResult(state, repetitionCount = 1) {
    const isW = state.turn === 'w';
    const myHand = isW ? state.whiteHand : state.blackHand;
    const myMask = isW ? state.whiteMask : state.blackMask;
    const opp = isW ? 'b' : 'w';

    if (myHand === 0) {
      if (popcount(myMask) < 3) {
        return { over: true, winner: opp, reason: 'fewer_than_3' };
      }
      if (generateMoves(state).length === 0) {
        return { over: true, winner: opp, reason: 'no_moves' };
      }
    }
    if (repetitionCount >= 3) {
      return { over: true, winner: 'd', reason: 'threefold' };
    }
    if (state.noCapturePlies >= state.rules.drawLimit) {
      return { over: true, winner: 'd', reason: 'fifty_move' };
    }
    return { over: false, winner: null, reason: null };
  }

  // Format move to standard algebraic string, e.g. "d2", "d2×b4", "a1-d1", "a1-d1×f6"
  function formatMove(move) {
    if (!move) return '';
    const head = move.from < 0
      ? COORDS[move.to]
      : `${COORDS[move.from]}-${COORDS[move.to]}`;
    return move.capture >= 0 ? `${head}×${COORDS[move.capture]}` : head;
  }

  function parseMove(str) {
    if (typeof str !== 'string') return null;
    const s = str.trim().toLowerCase().replace(/\s+/g, '');
    const m = /^([a-g][1-7])(?:-([a-g][1-7]))?(?:[×x*]([a-g][1-7]))?$/.exec(s);
    if (!m) return null;
    const a = COORD_TO_IDX[m[1]];
    if (a === undefined) return null;
    let from = -1;
    let to = a;
    if (m[2]) {
      const b = COORD_TO_IDX[m[2]];
      if (b === undefined) return null;
      from = a;
      to = b;
    }
    let capture = -1;
    if (m[3]) {
      const c = COORD_TO_IDX[m[3]];
      if (c === undefined) return null;
      capture = c;
    }
    return { from, to, capture };
  }

  // NMM-FEN serialization: "<24 chars W/B/.> <w|b> <wHand> <bHand> <noCap> <moveNum> f<1|0>d<50|100>"
  function toFen(state) {
    let board = '';
    for (let i = 0; i < 24; i++) {
      const bit = 1 << i;
      if (state.whiteMask & bit) board += 'W';
      else if (state.blackMask & bit) board += 'B';
      else board += '.';
    }
    const flags = `f${state.rules.flying ? 1 : 0}d${state.rules.drawLimit}`;
    return `${board} ${state.turn} ${state.whiteHand} ${state.blackHand} ${state.noCapturePlies} ${state.moveNumber} ${flags}`;
  }

  function fromFen(fenStr) {
    if (typeof fenStr !== 'string') return null;
    const parts = fenStr.trim().split(/\s+/);
    if (parts.length < 4 || parts[0].length !== 24) return null;
    const board = parts[0];
    let whiteMask = 0;
    let blackMask = 0;
    for (let i = 0; i < 24; i++) {
      const ch = board[i];
      if (ch === 'W' || ch === 'w') whiteMask |= (1 << i);
      else if (ch === 'B' || ch === 'b') blackMask |= (1 << i);
      else if (ch !== '.' && ch !== '-') return null;
    }
    const turn = parts[1] === 'b' ? 'b' : parts[1] === 'w' ? 'w' : null;
    if (!turn) return null;
    const whiteHand = parseInt(parts[2], 10);
    const blackHand = parseInt(parts[3], 10);
    if (!Number.isInteger(whiteHand) || !Number.isInteger(blackHand) ||
        whiteHand < 0 || whiteHand > 9 || blackHand < 0 || blackHand > 9) return null;
    if (popcount(whiteMask) + whiteHand > 9 || popcount(blackMask) + blackHand > 9) return null;

    const noCapturePlies = parts[4] !== undefined ? Math.max(0, parseInt(parts[4], 10) || 0) : 0;
    const moveNumber = parts[5] !== undefined ? Math.max(1, parseInt(parts[5], 10) || 1) : 1;
    let flying = true;
    let drawLimit = 50;
    if (parts[6]) {
      const fm = /f([01])/i.exec(parts[6]);
      if (fm) flying = fm[1] === '1';
      const dm = /d(50|100)/i.exec(parts[6]);
      if (dm) drawLimit = Number(dm[1]);
    }
    return {
      whiteMask,
      blackMask,
      turn,
      whiteHand,
      blackHand,
      noCapturePlies,
      moveNumber,
      rules: { flying, drawLimit }
    };
  }

  function validateSetupState(state) {
    if (!state) return { ok: false, error: 'invalid' };
    if ((state.whiteMask & state.blackMask) !== 0) return { ok: false, error: 'overlap' };
    const wOn = popcount(state.whiteMask);
    const bOn = popcount(state.blackMask);
    if (wOn + state.whiteHand > 9 || bOn + state.blackHand > 9) {
      return { ok: false, error: 'tooManyStones' };
    }
    if (state.whiteHand === 0 && wOn < 3) return { ok: false, error: 'whiteTooFew' };
    if (state.blackHand === 0 && bOn < 3) return { ok: false, error: 'blackTooFew' };
    if (generateMoves(state).length === 0) return { ok: false, error: 'noMoves' };
    return { ok: true };
  }

  // Export & Import PGN-style text notation
  function exportNotation(initial, moves, meta = {}) {
    const lines = [];
    lines.push(`[Game "Nine Men's Morris"]`);
    lines.push(`[Rules "flying=${initial.rules.flying ? 1 : 0};drawLimit=${initial.rules.drawLimit}"]`);
    if (meta.event) lines.push(`[Event "${meta.event}"]`);
    const stdFen = toFen(initialState(initial.rules));
    const initFen = toFen(initial);
    if (initFen !== stdFen) {
      lines.push(`[FEN "${initFen}"]`);
    }
    if (meta.result) lines.push(`[Result "${meta.result}"]`);
    lines.push('');

    const body = [];
    let moveNo = initial.moveNumber || 1;
    let turn = initial.turn;
    if (turn === 'b' && moves.length > 0) {
      body.push(`${moveNo}... ${formatMove(moves[0])}`);
      moveNo++;
      for (let i = 1; i < moves.length; i += 2) {
        const w = formatMove(moves[i]);
        const b = moves[i + 1] ? ' ' + formatMove(moves[i + 1]) : '';
        body.push(`${moveNo}. ${w}${b}`);
        moveNo++;
      }
    } else {
      for (let i = 0; i < moves.length; i += 2) {
        const w = formatMove(moves[i]);
        const b = moves[i + 1] ? ' ' + formatMove(moves[i + 1]) : '';
        body.push(`${moveNo}. ${w}${b}`);
        moveNo++;
      }
    }
    lines.push(body.join(' '));
    return lines.join('\n').trim() + '\n';
  }

  function importNotation(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) return null;
    const text = rawText.trim();

    // Direct FEN single line
    const directFen = fromFen(text);
    if (directFen) {
      return { initial: directFen, moves: [], finalState: directFen, kind: 'fen' };
    }

    // Parse headers
    let rules = { flying: true, drawLimit: 50 };
    let initial = null;
    const rulesMatch = /\[Rules\s+"([^"]+)"\]/i.exec(text);
    if (rulesMatch) {
      const fm = /flying=([01])/i.exec(rulesMatch[1]);
      if (fm) rules.flying = fm[1] === '1';
      const dm = /drawLimit=(50|100)/i.exec(rulesMatch[1]);
      if (dm) rules.drawLimit = Number(dm[1]);
    }
    const fenMatch = /\[FEN\s+"([^"]+)"\]/i.exec(text);
    if (fenMatch) {
      initial = fromFen(fenMatch[1]);
      if (!initial) return null;
      if (rulesMatch) initial.rules = normalizeRules(rules);
    } else {
      initial = initialState(rules);
    }

    // Strip headers & comments
    const body = text
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\n]*/g, ' ');
    const tokens = body.split(/\s+/).filter(Boolean);
    const moves = [];
    let cur = cloneState(initial);

    for (const tok of tokens) {
      if (/^\d+\.+$/.test(tok)) continue;
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) break;
      const cleaned = tok.replace(/^\d+\.+/, '').replace(/[!?+#]+$/, '');
      if (!cleaned) continue;
      const mv = parseMove(cleaned);
      if (!mv || !isLegalMove(cur, mv)) return null;
      moves.push(mv);
      cur = applyMove(cur, mv);
    }

    if (moves.length === 0 && !fenMatch) return null;
    return { initial, moves, finalState: cur, kind: moves.length > 0 ? 'pgn' : 'fen' };
  }

  // Transform a state or move by a symmetry map (0..7 for D4, 0..15 for AUTO16)
  function transformMask(mask, map) {
    let out = 0;
    let m = mask;
    while (m) {
      const lsb = m & -m;
      const sq = 31 - Math.clz32(lsb);
      out |= (1 << map[sq]);
      m ^= lsb;
    }
    return out;
  }

  function transformState(state, mapIdx, useAuto16 = false) {
    const map = (useAuto16 ? AUTO16_MAPS : D4_MAPS)[mapIdx];
    const next = cloneState(state);
    next.whiteMask = transformMask(state.whiteMask, map);
    next.blackMask = transformMask(state.blackMask, map);
    return next;
  }

  function transformMove(move, mapIdx, useAuto16 = false) {
    const map = (useAuto16 ? AUTO16_MAPS : D4_MAPS)[mapIdx];
    return {
      from: move.from < 0 ? -1 : map[move.from],
      to: map[move.to],
      capture: move.capture < 0 ? -1 : map[move.capture]
    };
  }

  return {
    COORDS,
    COORD_TO_IDX,
    GRID_POS,
    MILLS,
    MILL_MASKS,
    SQ_MILLS,
    SQ_MILL_MASKS,
    ADJ,
    ADJ_MASK,
    EDGES,
    D4_MAPS,
    AUTO16_MAPS,
    ALL24_MASK,
    popcount,
    normalizeRules,
    rulesEqual,
    initialState,
    cloneState,
    opponent,
    isInMill,
    getMillsForMask,
    millMaskOf,
    capturableMask,
    getPhase,
    canFly,
    formsMillAfter,
    getCapturableSquares,
    generateMoves,
    isLegalMove,
    applyMove,
    positionKey,
    getResult,
    formatMove,
    parseMove,
    toFen,
    fromFen,
    validateSetupState,
    exportNotation,
    importNotation,
    transformMask,
    transformState,
    transformMove
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = NmmEngine;
}
