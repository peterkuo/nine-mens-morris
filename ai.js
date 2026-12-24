'use strict';

// Nine Men's Morris 24-bit Bitboard AI Engine
// Iterative Deepening PVS + Zobrist TT (with D4xZ2 canonicalization at upper plies)
// + Killer/History/Capture Ordering + Tactical Windmill/Mobility/Mill Evaluation
const NmmAI = (() => {
  const E = (typeof NmmEngine !== 'undefined') ? NmmEngine : require('./engine.js');

  const MATE = 30000;
  const MATE_THRESHOLD = 28000;
  const INF = 32000;
  const NONE_SQ = 24;

  // Square positional weights (degree-4 middle midpoints strongest, then degree-3, then corners)
  const SQ_WEIGHT = new Int16Array([
    6, 12, 6, 12, 6, 12, 6, 12,     // Outer ring
    10, 20, 10, 20, 10, 20, 10, 20, // Middle ring (4-way intersections = 20)
    6, 12, 6, 12, 6, 12, 6, 12      // Inner ring
  ]);

  // Deterministic PRNG (Mulberry32) for Zobrist keys & seeded L1/L2 variation
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Zobrist tables (two 32-bit halves per key -> 64-bit collision resistance)
  const zRand = mulberry32(0x9E3779B9);
  const nextU32 = () => (zRand() * 0x100000000) >>> 0;

  const Z_W_LO = new Uint32Array(24);
  const Z_W_HI = new Uint32Array(24);
  const Z_B_LO = new Uint32Array(24);
  const Z_B_HI = new Uint32Array(24);
  for (let i = 0; i < 24; i++) {
    Z_W_LO[i] = nextU32(); Z_W_HI[i] = nextU32();
    Z_B_LO[i] = nextU32(); Z_B_HI[i] = nextU32();
  }
  const Z_WHAND_LO = new Uint32Array(10);
  const Z_WHAND_HI = new Uint32Array(10);
  const Z_BHAND_LO = new Uint32Array(10);
  const Z_BHAND_HI = new Uint32Array(10);
  for (let i = 0; i < 10; i++) {
    Z_WHAND_LO[i] = nextU32(); Z_WHAND_HI[i] = nextU32();
    Z_BHAND_LO[i] = nextU32(); Z_BHAND_HI[i] = nextU32();
  }
  const Z_TURN_LO = nextU32();
  const Z_TURN_HI = nextU32();
  const Z_FLY_LO = nextU32();
  const Z_FLY_HI = nextU32();

  // Transposition Table: 2^18 = 262,144 entries (~4.2 MB typed arrays)
  const TT_BITS = 18;
  const TT_SIZE = 1 << TT_BITS;
  const TT_MASK = TT_SIZE - 1;
  const TT_EXACT = 1;
  const TT_LOWER = 2;
  const TT_UPPER = 3;

  const ttKeyLo = new Uint32Array(TT_SIZE);
  const ttKeyHi = new Uint32Array(TT_SIZE);
  const ttScore = new Int16Array(TT_SIZE);
  const ttMove = new Int32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE);
  const ttGen = new Uint8Array(TT_SIZE);
  let currentGen = 1;

  function clearTT() {
    ttFlag.fill(0);
    currentGen = 1;
  }

  // Move packing: (from << 10) | (to << 5) | cap  (NONE_SQ = 24)
  function packMove(from, to, cap) {
    return ((from < 0 ? NONE_SQ : from) << 10) | (to << 5) | (cap < 0 ? NONE_SQ : cap);
  }
  function unpackMove(code) {
    const f = (code >>> 10) & 31;
    const t = (code >>> 5) & 31;
    const c = code & 31;
    return {
      from: f === NONE_SQ ? -1 : f,
      to: t,
      capture: c === NONE_SQ ? -1 : c
    };
  }

  // Pre-allocated search scratchpads (zero GC in inner search)
  const MAX_PLY = 64;
  const MAX_MOVES = 256;
  const moveBuf = new Int32Array(MAX_PLY * MAX_MOVES);
  const scoreBuf = new Int32Array(MAX_PLY * MAX_MOVES);
  const killer1 = new Int32Array(MAX_PLY);
  const killer2 = new Int32Array(MAX_PLY);
  const historyTable = new Int32Array(25 * 24); // [from(0..24) * 24 + to]
  const pathKeyLo = new Uint32Array(MAX_PLY + 64);
  const pathKeyHi = new Uint32Array(MAX_PLY + 64);

  const MILL_MASKS = E.MILL_MASKS;
  const SQ_MILL_MASKS = E.SQ_MILL_MASKS;
  const ADJ_MASK = E.ADJ_MASK;
  const ALL24_MASK = E.ALL24_MASK;
  const popcount = E.popcount;

  function computeHash(wMask, bMask, turnW, wHand, bHand, flying) {
    let lo = 0;
    let hi = 0;
    let m = wMask;
    while (m) {
      const lsb = m & -m;
      const sq = 31 - Math.clz32(lsb);
      lo ^= Z_W_LO[sq];
      hi ^= Z_W_HI[sq];
      m ^= lsb;
    }
    m = bMask;
    while (m) {
      const lsb = m & -m;
      const sq = 31 - Math.clz32(lsb);
      lo ^= Z_B_LO[sq];
      hi ^= Z_B_HI[sq];
      m ^= lsb;
    }
    lo ^= Z_WHAND_LO[wHand] ^ Z_BHAND_LO[bHand];
    hi ^= Z_WHAND_HI[wHand] ^ Z_BHAND_HI[bHand];
    if (!turnW) {
      lo ^= Z_TURN_LO;
      hi ^= Z_TURN_HI;
    }
    if (flying) {
      lo ^= Z_FLY_LO;
      hi ^= Z_FLY_HI;
    }
    return [lo >>> 0, hi >>> 0];
  }

  function isInMillBit(mask, sq) {
    const mm = SQ_MILL_MASKS[sq];
    return (mask & mm[0]) === mm[0] || (mask & mm[1]) === mm[1];
  }

  function capturableMaskFast(oppMask) {
    if (oppMask === 0) return 0;
    let inMill = 0;
    for (let i = 0; i < 16; i++) {
      const mm = MILL_MASKS[i];
      if ((oppMask & mm) === mm) inMill |= mm;
    }
    const nonMill = oppMask & ~inMill;
    return nonMill !== 0 ? nonMill : oppMask;
  }

  // Generate packed moves into moveBuf[base .. base + count)
  function genMovesFast(wMask, bMask, turnW, wHand, bHand, flying, base) {
    const myMask = turnW ? wMask : bMask;
    const oppMask = turnW ? bMask : wMask;
    const myHand = turnW ? wHand : bHand;
    const empty = (~(wMask | bMask)) & ALL24_MASK;
    let count = 0;

    if (myHand === 0 && popcount(myMask) < 3) return 0;

    const capMaskAll = capturableMaskFast(oppMask);

    if (myHand > 0) {
      let em = empty;
      while (em) {
        const lsb = em & -em;
        const to = 31 - Math.clz32(lsb);
        const newMy = myMask | lsb;
        if (isInMillBit(newMy, to) && capMaskAll !== 0) {
          let cm = capMaskAll;
          while (cm) {
            const cLsb = cm & -cm;
            const cap = 31 - Math.clz32(cLsb);
            moveBuf[base + count++] = (NONE_SQ << 10) | (to << 5) | cap;
            cm ^= cLsb;
          }
        } else {
          moveBuf[base + count++] = (NONE_SQ << 10) | (to << 5) | NONE_SQ;
        }
        em ^= lsb;
      }
      return count;
    }

    const canFlyNow = flying && popcount(myMask) === 3;
    let srcMask = myMask;
    while (srcMask) {
      const sLsb = srcMask & -srcMask;
      const from = 31 - Math.clz32(sLsb);
      const baseMask = myMask ^ sLsb;
      let dst = canFlyNow ? empty : (ADJ_MASK[from] & empty);
      while (dst) {
        const dLsb = dst & -dst;
        const to = 31 - Math.clz32(dLsb);
        const newMy = baseMask | dLsb;
        if (isInMillBit(newMy, to) && capMaskAll !== 0) {
          let cm = capMaskAll;
          while (cm) {
            const cLsb = cm & -cm;
            const cap = 31 - Math.clz32(cLsb);
            moveBuf[base + count++] = (from << 10) | (to << 5) | cap;
            cm ^= cLsb;
          }
        } else {
          moveBuf[base + count++] = (from << 10) | (to << 5) | NONE_SQ;
        }
        dst ^= dLsb;
      }
      srcMask ^= sLsb;
    }
    return count;
  }

  // Static evaluation from side-to-move perspective (evalTier: 0=basic, 1=mid, 2=full)
  function evaluateStatic(wMask, bMask, turnW, wHand, bHand, flying, evalTier = 2) {
    const myMask = turnW ? wMask : bMask;
    const oppMask = turnW ? bMask : wMask;
    const myHand = turnW ? wHand : bHand;
    const oppHand = turnW ? bHand : wHand;

    const myOn = popcount(myMask);
    const oppOn = popcount(oppMask);
    const myTotal = myOn + myHand;
    const oppTotal = oppOn + oppHand;

    const occ = wMask | bMask;
    const empty = (~occ) & ALL24_MASK;
    const placing = (myHand > 0 || oppHand > 0);
    const myFly = myHand === 0 && flying && myOn === 3;
    const oppFly = oppHand === 0 && flying && oppOn === 3;

    // 1. Material difference (dominant factor, stronger after placement)
    let score = (myTotal - oppTotal) * (placing ? 185 : 290);

    if (evalTier >= 1) {
      // 2. Positional weights (degree-4 intersections) & Mobility
      let posScore = 0;
      let m = myMask;
      let myMob = 0;
      let myBlocked = 0;
      while (m) {
        const lsb = m & -m;
        const sq = 31 - Math.clz32(lsb);
        posScore += SQ_WEIGHT[sq];
        const adjEmpty = ADJ_MASK[sq] & empty;
        if (adjEmpty === 0) myBlocked++;
        else myMob += popcount(adjEmpty);
        m ^= lsb;
      }
      m = oppMask;
      let oppMob = 0;
      let oppBlocked = 0;
      while (m) {
        const lsb = m & -m;
        const sq = 31 - Math.clz32(lsb);
        posScore -= SQ_WEIGHT[sq];
        const adjEmpty = ADJ_MASK[sq] & empty;
        if (adjEmpty === 0) oppBlocked++;
        else oppMob += popcount(adjEmpty);
        m ^= lsb;
      }
      score += placing ? posScore : (posScore >> 1);

      if (evalTier >= 2) {
        if (!myFly) score += myMob * (placing ? 6 : 18) - myBlocked * (placing ? 10 : 36);
        else score += 60;
        if (!oppFly) score -= oppMob * (placing ? 6 : 18) - oppBlocked * (placing ? 10 : 36);
        else score -= 60;
      } else {
        if (!myFly) score += myMob * 6;
        if (!oppFly) score -= oppMob * 6;
      }
    }

    // 3. Mill analysis
    let myMills = 0;
    let oppMills = 0;
    let myTwo = 0;
    let oppTwo = 0;
    let myReady = 0;
    let oppReady = 0;
    let myThreatMask = 0;
    let oppThreatMask = 0;
    let myDoubleThreat = 0;
    let oppDoubleThreat = 0;
    let myMillStones = 0;
    let oppMillStones = 0;

    for (let i = 0; i < 16; i++) {
      const mm = MILL_MASKS[i];
      const mMy = myMask & mm;
      const mOpp = oppMask & mm;
      if (mMy === mm) {
        myMills++;
        myMillStones |= mm;
      } else if (mOpp === mm) {
        oppMills++;
        oppMillStones |= mm;
      } else if (mOpp === 0 && mMy !== 0) {
        const rem = mm ^ mMy;
        if ((rem & (rem - 1)) === 0) {
          myTwo++;
          if (myThreatMask & rem) myDoubleThreat++;
          myThreatMask |= rem;
          if (!placing && evalTier >= 2) {
            if (myFly) myReady++;
            else {
              const sq = 31 - Math.clz32(rem);
              if ((ADJ_MASK[sq] & (myMask & ~mm)) !== 0) myReady++;
            }
          }
        }
      } else if (mMy === 0 && mOpp !== 0) {
        const rem = mm ^ mOpp;
        if ((rem & (rem - 1)) === 0) {
          oppTwo++;
          if (oppThreatMask & rem) oppDoubleThreat++;
          oppThreatMask |= rem;
          if (!placing && evalTier >= 2) {
            if (oppFly) oppReady++;
            else {
              const sq = 31 - Math.clz32(rem);
              if ((ADJ_MASK[sq] & (oppMask & ~mm)) !== 0) oppReady++;
            }
          }
        }
      }
    }

    score += (myMills - oppMills) * (placing ? 48 : 65);
    score += (myTwo - oppTwo) * (placing ? 34 : 24);

    if (evalTier >= 2) {
      score += (myDoubleThreat - oppDoubleThreat) * (placing ? 85 : 55);
      if (!placing) {
        score += myReady * 95 - oppReady * 65;
        let myWindmill = 0;
        let oppWindmill = 0;
        let tm = myThreatMask;
        while (tm) {
          const lsb = tm & -tm;
          const sq = 31 - Math.clz32(lsb);
          if ((ADJ_MASK[sq] & myMillStones) !== 0) myWindmill++;
          tm ^= lsb;
        }
        tm = oppThreatMask;
        while (tm) {
          const lsb = tm & -tm;
          const sq = 31 - Math.clz32(lsb);
          if ((ADJ_MASK[sq] & oppMillStones) !== 0) oppWindmill++;
          tm ^= lsb;
        }
        score += myWindmill * 85 - oppWindmill * 70;
      } else {
        if (myTwo > 0) score += 45;
        if (oppDoubleThreat > 0) score -= 55;
      }
    }

    return score;
  }

  // Level presets (L3-L6 strictly deterministic via fixed maxNodes)
  const LEVEL_PRESETS = {
    1: { maxDepth: 1, maxNodes: 80,     timeMs: 120, noiseCp: 130, blunderChance: 0.10, det: false, evalTier: 0 },
    2: { maxDepth: 2, maxNodes: 400,    timeMs: 160, noiseCp: 78,  blunderChance: 0.05, det: false, evalTier: 0 },
    3: { maxDepth: 2, maxNodes: 1500,   timeMs: 220, noiseCp: 0,   blunderChance: 0,    det: true,  evalTier: 0 },
    4: { maxDepth: 4, maxNodes: 4500,   timeMs: 320, noiseCp: 0,   blunderChance: 0,    det: true,  evalTier: 1 },
    5: { maxDepth: 6, maxNodes: 24000,  timeMs: 500, noiseCp: 0,   blunderChance: 0,    det: true,  evalTier: 2 },
    6: { maxDepth: 16, maxNodes: 190000, timeMs: 850, noiseCp: 0,  blunderChance: 0,    det: true,  evalTier: 2 }
  };

  // Calibrated opponent strength Elo offsets for expected win-rate display
  const OPP_ELO_OFFSET = { 1: 420, 2: 260, 3: 150, 4: 75, 5: 25, 6: 0 };

  function scoreToWinProb(score, opponentLevel = 6) {
    if (score >= MATE_THRESHOLD) return 0.995;
    if (score <= -MATE_THRESHOLD) return 0.005;
    const lv = Math.max(1, Math.min(6, Number(opponentLevel) || 6));
    let adjusted = score;
    // Apply opponent Elo advantage offset ONLY when not in a clear lost/blunder position
    if (lv < 6 && score > -260) {
      const eloBoost = OPP_ELO_OFFSET[lv] || 0;
      adjusted = score + eloBoost * 0.65;
    }
    return 1 / (1 + Math.exp(-adjusted / 190));
  }

  function scoreToMateInfo(score) {
    if (score >= MATE_THRESHOLD) {
      const plies = Math.max(1, MATE - score);
      return { kind: 'win', plies, moves: Math.ceil(plies / 2) };
    }
    if (score <= -MATE_THRESHOLD) {
      const plies = Math.max(1, MATE + score);
      return { kind: 'loss', plies, moves: Math.ceil(plies / 2) };
    }
    return null;
  }

  // Core search runner
  function searchRoot(state, opts = {}) {
    const maxDepth = Math.max(1, Math.min(20, opts.maxDepth || 10));
    const maxNodes = opts.maxNodes || 150000;
    const timeMs = opts.timeMs || 800;
    const evalTier = opts.evalTier != null ? opts.evalTier : 2;
    const useWallClock = opts.useWallClock !== false;
    const startTime = Date.now();
    const deadline = startTime + timeMs;
    const historyKeys = opts.historyKeys || [];

    currentGen = (currentGen + 1) & 255;
    if (currentGen === 0) currentGen = 1;
    killer1.fill(0);
    killer2.fill(0);
    for (let i = 0; i < historyTable.length; i++) historyTable[i] >>= 2;

    const flying = state.rules.flying;
    const drawLimit = state.rules.drawLimit;
    const rootTurnW = state.turn === 'w';
    const [rootLo, rootHi] = computeHash(
      state.whiteMask, state.blackMask, rootTurnW, state.whiteHand, state.blackHand, flying
    );

    // Seed repetition path with recent game history
    let pathBase = 0;
    for (let i = 0; i < historyKeys.length && pathBase < 48; i++) {
      pathKeyLo[pathBase] = historyKeys[i][0];
      pathKeyHi[pathBase] = historyKeys[i][1];
      pathBase++;
    }
    pathKeyLo[pathBase] = rootLo;
    pathKeyHi[pathBase] = rootHi;

    let nodes = 0;
    let aborted = false;

    function checkStop() {
      if (nodes >= maxNodes) {
        aborted = true;
        return true;
      }
      if (useWallClock && (nodes & 2047) === 0 && Date.now() >= deadline) {
        aborted = true;
        return true;
      }
      return false;
    }

    function scoreMoves(base, count, ttBest, ply, wMask, bMask, turnW) {
      const oppMask = turnW ? bMask : wMask;
      const myMask = turnW ? wMask : bMask;
      const k1 = killer1[ply];
      const k2 = killer2[ply];
      for (let i = 0; i < count; i++) {
        const mv = moveBuf[base + i];
        if (mv === ttBest) {
          scoreBuf[base + i] = 2000000;
          continue;
        }
        const cap = mv & 31;
        const to = (mv >>> 5) & 31;
        const from = (mv >>> 10) & 31;
        let s = 0;
        if (cap !== NONE_SQ) {
          s += 1000000 + SQ_WEIGHT[cap] * 20;
          // Prefer capturing a stone that participates in an opponent 2-piece threat
          const mm0 = SQ_MILL_MASKS[cap][0];
          const mm1 = SQ_MILL_MASKS[cap][1];
          if ((myMask & mm0) === 0 && popcount(oppMask & mm0) === 2) s += 400;
          if ((myMask & mm1) === 0 && popcount(oppMask & mm1) === 2) s += 400;
        } else {
          if (mv === k1) s += 500000;
          else if (mv === k2) s += 450000;
          else s += historyTable[from * 24 + to] + SQ_WEIGHT[to] * 8;
          // Bonus for blocking an opponent 2-piece threat
          const mm0 = SQ_MILL_MASKS[to][0];
          const mm1 = SQ_MILL_MASKS[to][1];
          if ((myMask & mm0) === 0 && popcount(oppMask & mm0) === 2) s += 150000;
          if ((myMask & mm1) === 0 && popcount(oppMask & mm1) === 2) s += 150000;
        }
        scoreBuf[base + i] = s;
      }
    }

    function pickBest(base, start, count) {
      let bestIdx = start;
      let bestS = scoreBuf[base + start];
      for (let i = start + 1; i < count; i++) {
        const s = scoreBuf[base + i];
        if (s > bestS) {
          bestS = s;
          bestIdx = i;
        }
      }
      if (bestIdx !== start) {
        const tmpM = moveBuf[base + start];
        moveBuf[base + start] = moveBuf[base + bestIdx];
        moveBuf[base + bestIdx] = tmpM;
        const tmpS = scoreBuf[base + start];
        scoreBuf[base + start] = scoreBuf[base + bestIdx];
        scoreBuf[base + bestIdx] = tmpS;
      }
      return moveBuf[base + start];
    }

    function negamax(wMask, bMask, turnW, wHand, bHand, noCap, depth, alpha, beta, ply, keyLo, keyHi) {
      nodes++;
      if (checkStop()) return 0;

      // Repetition & 50-move draw check
      if (ply > 0) {
        if (noCap >= drawLimit) return 0;
        let reps = 0;
        for (let i = pathBase + ply - 2; i >= 0; i -= 2) {
          if (pathKeyLo[i] === keyLo && pathKeyHi[i] === keyHi) {
            reps++;
            if (reps >= 1) return 0; // 2-fold in search avoids perpetual loops
          }
        }
      }

      // Immediate fewer-than-3 loss check
      const myMask = turnW ? wMask : bMask;
      const myHand = turnW ? wHand : bHand;
      if (myHand === 0 && popcount(myMask) < 3) {
        return -MATE + ply;
      }

      if (depth <= 0 || ply >= MAX_PLY - 1) {
        return evaluateStatic(wMask, bMask, turnW, wHand, bHand, flying, evalTier);
      }

      // Transposition Table probe
      const idx = keyLo & TT_MASK;
      let ttBest = 0;
      if (ttFlag[idx] !== 0 && ttKeyLo[idx] === keyLo && ttKeyHi[idx] === keyHi) {
        ttBest = ttMove[idx];
        if (ttDepth[idx] >= depth && ply > 0) {
          let sc = ttScore[idx];
          if (sc > MATE_THRESHOLD) sc -= ply;
          else if (sc < -MATE_THRESHOLD) sc += ply;
          const fl = ttFlag[idx];
          if (fl === TT_EXACT) return sc;
          if (fl === TT_LOWER && sc >= beta) return sc;
          if (fl === TT_UPPER && sc <= alpha) return sc;
        }
      }

      const base = ply * MAX_MOVES;
      const count = genMovesFast(wMask, bMask, turnW, wHand, bHand, flying, base);
      if (count === 0) {
        return -MATE + ply;
      }

      scoreMoves(base, count, ttBest, ply, wMask, bMask, turnW);

      const origAlpha = alpha;
      let bestScore = -INF;
      let bestMove = moveBuf[base];
      const bothPlaced = (wHand === 0 && bHand === 0);

      for (let i = 0; i < count; i++) {
        const mv = pickBest(base, i, count);
        const from = (mv >>> 10) & 31;
        const to = (mv >>> 5) & 31;
        const cap = mv & 31;

        let nw = wMask;
        let nb = bMask;
        let nwh = wHand;
        let nbh = bHand;
        let nLo = keyLo ^ Z_TURN_LO;
        let nHi = keyHi ^ Z_TURN_HI;

        if (turnW) {
          if (from === NONE_SQ) {
            nw |= (1 << to);
            nLo ^= Z_W_LO[to] ^ Z_WHAND_LO[nwh] ^ Z_WHAND_LO[nwh - 1];
            nHi ^= Z_W_HI[to] ^ Z_WHAND_HI[nwh] ^ Z_WHAND_HI[nwh - 1];
            nwh--;
          } else {
            nw = (nw ^ (1 << from)) | (1 << to);
            nLo ^= Z_W_LO[from] ^ Z_W_LO[to];
            nHi ^= Z_W_HI[from] ^ Z_W_HI[to];
          }
          if (cap !== NONE_SQ) {
            nb &= ~(1 << cap);
            nLo ^= Z_B_LO[cap];
            nHi ^= Z_B_HI[cap];
          }
        } else {
          if (from === NONE_SQ) {
            nb |= (1 << to);
            nLo ^= Z_B_LO[to] ^ Z_BHAND_LO[nbh] ^ Z_BHAND_LO[nbh - 1];
            nHi ^= Z_B_HI[to] ^ Z_BHAND_HI[nbh] ^ Z_BHAND_HI[nbh - 1];
            nbh--;
          } else {
            nb = (nb ^ (1 << from)) | (1 << to);
            nLo ^= Z_B_LO[from] ^ Z_B_LO[to];
            nHi ^= Z_B_HI[from] ^ Z_B_HI[to];
          }
          if (cap !== NONE_SQ) {
            nw &= ~(1 << cap);
            nLo ^= Z_W_LO[cap];
            nHi ^= Z_W_HI[cap];
          }
        }

        nLo >>>= 0;
        nHi >>>= 0;
        const nNoCap = cap !== NONE_SQ ? 0 : (bothPlaced ? noCap + 1 : 0);

        pathKeyLo[pathBase + ply + 1] = nLo;
        pathKeyHi[pathBase + ply + 1] = nHi;

        let sc;
        if (i === 0) {
          sc = -negamax(nw, nb, !turnW, nwh, nbh, nNoCap, depth - 1, -beta, -alpha, ply + 1, nLo, nHi);
        } else {
          // Principal Variation Search (null window)
          sc = -negamax(nw, nb, !turnW, nwh, nbh, nNoCap, depth - 1, -alpha - 1, -alpha, ply + 1, nLo, nHi);
          if (!aborted && sc > alpha && sc < beta) {
            sc = -negamax(nw, nb, !turnW, nwh, nbh, nNoCap, depth - 1, -beta, -alpha, ply + 1, nLo, nHi);
          }
        }

        if (aborted) return 0;

        if (sc > bestScore) {
          bestScore = sc;
          bestMove = mv;
          if (sc > alpha) {
            alpha = sc;
            if (alpha >= beta) {
              if (cap === NONE_SQ) {
                if (killer1[ply] !== mv) {
                  killer2[ply] = killer1[ply];
                  killer1[ply] = mv;
                }
                const hIdx = from * 24 + to;
                historyTable[hIdx] = Math.min(200000, historyTable[hIdx] + depth * depth);
              }
              break;
            }
          }
        }
      }

      // Store in TT
      if (!aborted && (ttFlag[idx] === 0 || ttGen[idx] !== currentGen || ttDepth[idx] <= depth)) {
        let storeScore = bestScore;
        if (storeScore > MATE_THRESHOLD) storeScore += ply;
        else if (storeScore < -MATE_THRESHOLD) storeScore -= ply;
        ttKeyLo[idx] = keyLo;
        ttKeyHi[idx] = keyHi;
        ttScore[idx] = storeScore;
        ttMove[idx] = bestMove;
        ttDepth[idx] = depth;
        ttFlag[idx] = bestScore <= origAlpha ? TT_UPPER : (bestScore >= beta ? TT_LOWER : TT_EXACT);
        ttGen[idx] = currentGen;
      }

      return bestScore;
    }

    // Generate root moves
    const rootCount = genMovesFast(
      state.whiteMask, state.blackMask, rootTurnW, state.whiteHand, state.blackHand, flying, 0
    );
    if (rootCount === 0) {
      return { bestMove: null, score: -MATE, depth: 0, nodes: 0, moveScores: [] };
    }

    const rootMoves = [];
    for (let i = 0; i < rootCount; i++) rootMoves.push(moveBuf[i]);

    // Fast path: only 1 legal move
    if (rootCount === 1 && !opts.wantAllScores) {
      const m = unpackMove(rootMoves[0]);
      const nextS = E.applyMove(state, m);
      const sc = -evaluateStatic(nextS.whiteMask, nextS.blackMask, nextS.turn === 'w', nextS.whiteHand, nextS.blackHand, flying);
      return { bestMove: m, score: sc, depth: 1, nodes: 1, moveScores: [{ move: m, score: sc }] };
    }

    let bestMoveCode = rootMoves[0];
    let bestScore = -INF;
    let completedDepth = 0;
    let lastMoveScores = rootMoves.map(c => ({ code: c, score: -INF }));
    const bothPlaced = (state.whiteHand === 0 && state.blackHand === 0);

    for (let d = 1; d <= maxDepth; d++) {
      // Order rootMoves by previous iteration scores (PV first)
      if (d > 1) {
        lastMoveScores.sort((a, b) => b.score - a.score);
        for (let i = 0; i < rootCount; i++) rootMoves[i] = lastMoveScores[i].code;
      } else {
        scoreMoves(0, rootCount, 0, 0, state.whiteMask, state.blackMask, rootTurnW);
        const paired = rootMoves.map((c, idx) => ({ code: c, s: scoreBuf[idx] }));
        paired.sort((a, b) => b.s - a.s);
        for (let i = 0; i < rootCount; i++) rootMoves[i] = paired[i].code;
      }

      let alpha = -INF;
      const beta = INF;
      let iterBestCode = rootMoves[0];
      let iterBestScore = -INF;
      const iterScores = [];

      for (let i = 0; i < rootCount; i++) {
        const mv = rootMoves[i];
        const from = (mv >>> 10) & 31;
        const to = (mv >>> 5) & 31;
        const cap = mv & 31;

        let nw = state.whiteMask;
        let nb = state.blackMask;
        let nwh = state.whiteHand;
        let nbh = state.blackHand;
        let nLo = rootLo ^ Z_TURN_LO;
        let nHi = rootHi ^ Z_TURN_HI;

        if (rootTurnW) {
          if (from === NONE_SQ) {
            nw |= (1 << to);
            nLo ^= Z_W_LO[to] ^ Z_WHAND_LO[nwh] ^ Z_WHAND_LO[nwh - 1];
            nHi ^= Z_W_HI[to] ^ Z_WHAND_HI[nwh] ^ Z_WHAND_HI[nwh - 1];
            nwh--;
          } else {
            nw = (nw ^ (1 << from)) | (1 << to);
            nLo ^= Z_W_LO[from] ^ Z_W_LO[to];
            nHi ^= Z_W_HI[from] ^ Z_W_HI[to];
          }
          if (cap !== NONE_SQ) {
            nb &= ~(1 << cap);
            nLo ^= Z_B_LO[cap];
            nHi ^= Z_B_HI[cap];
          }
        } else {
          if (from === NONE_SQ) {
            nb |= (1 << to);
            nLo ^= Z_B_LO[to] ^ Z_BHAND_LO[nbh] ^ Z_BHAND_LO[nbh - 1];
            nHi ^= Z_B_HI[to] ^ Z_BHAND_HI[nbh] ^ Z_BHAND_HI[nbh - 1];
            nbh--;
          } else {
            nb = (nb ^ (1 << from)) | (1 << to);
            nLo ^= Z_B_LO[from] ^ Z_B_LO[to];
            nHi ^= Z_B_HI[from] ^ Z_B_HI[to];
          }
          if (cap !== NONE_SQ) {
            nw &= ~(1 << cap);
            nLo ^= Z_W_LO[cap];
            nHi ^= Z_W_HI[cap];
          }
        }
        nLo >>>= 0;
        nHi >>>= 0;
        const nNoCap = cap !== NONE_SQ ? 0 : (bothPlaced ? state.noCapturePlies + 1 : 0);
        pathKeyLo[pathBase + 1] = nLo;
        pathKeyHi[pathBase + 1] = nHi;

        let sc;
        if (opts.wantAllScores) {
          // Full window for top moves so evaluate() gets accurate multi-PV scores
          sc = -negamax(nw, nb, !rootTurnW, nwh, nbh, nNoCap, d - 1, -INF, INF, 1, nLo, nHi);
        } else if (i === 0) {
          sc = -negamax(nw, nb, !rootTurnW, nwh, nbh, nNoCap, d - 1, -beta, -alpha, 1, nLo, nHi);
        } else {
          sc = -negamax(nw, nb, !rootTurnW, nwh, nbh, nNoCap, d - 1, -alpha - 1, -alpha, 1, nLo, nHi);
          if (!aborted && sc > alpha) {
            sc = -negamax(nw, nb, !rootTurnW, nwh, nbh, nNoCap, d - 1, -beta, -alpha, 1, nLo, nHi);
          }
        }

        if (aborted) break;
        iterScores.push({ code: mv, score: sc });
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestCode = mv;
          if (sc > alpha) alpha = sc;
        }
      }

      if (!aborted) {
        bestMoveCode = iterBestCode;
        bestScore = iterBestScore;
        completedDepth = d;
        lastMoveScores = iterScores;
        if (Math.abs(bestScore) >= MATE_THRESHOLD) break;
      } else {
        // Keep partial best if depth 1 wasn't finished
        if (completedDepth === 0 && iterScores.length > 0) {
          bestMoveCode = iterBestCode;
          bestScore = iterBestScore;
          completedDepth = 1;
          lastMoveScores = iterScores;
        }
        break;
      }
    }

    lastMoveScores.sort((a, b) => b.score - a.score);
    return {
      bestMove: unpackMove(bestMoveCode),
      score: bestScore,
      depth: completedDepth,
      nodes,
      elapsedMs: Date.now() - startTime,
      moveScores: lastMoveScores.map(x => ({ move: unpackMove(x.code), score: x.score }))
    };
  }

  function hashStateForHistory(state) {
    return computeHash(
      state.whiteMask, state.blackMask, state.turn === 'w',
      state.whiteHand, state.blackHand, state.rules.flying
    );
  }

  // Choose a move for AI at level 1..6
  function chooseMove(state, level = 3, opts = {}) {
    const lv = Math.max(1, Math.min(6, Number(level) || 3));
    const preset = LEVEL_PRESETS[lv];
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;

    const res = searchRoot(state, {
      maxDepth: opts.maxDepth || preset.maxDepth,
      maxNodes: opts.maxNodes || preset.maxNodes,
      timeMs: opts.timeMs || preset.timeMs,
      evalTier: opts.evalTier != null ? opts.evalTier : preset.evalTier,
      useWallClock: preset.det ? false : true, // L3-L6 stop strictly on maxNodes for 100% determinism!
      wantAllScores: !preset.det,
      historyKeys: opts.historyKeys || []
    });

    if (!res.bestMove) return { move: null, score: -MATE, depth: 0, nodes: 0 };

    if (preset.det || res.moveScores.length <= 1) {
      return {
        move: res.bestMove,
        score: res.score,
        depth: res.depth,
        nodes: res.nodes,
        elapsedMs: res.elapsedMs
      };
    }

    // L1/L2 controlled human-like variation (never pure random)
    const scored = res.moveScores.map(entry => ({
      move: entry.move,
      score: entry.score,
      noisy: entry.score + (rng() * 2 - 1) * preset.noiseCp
    }));
    scored.sort((a, b) => b.noisy - a.noisy);

    let chosen = scored[0];
    if (preset.blunderChance > 0 && scored.length >= 2 && rng() < preset.blunderChance) {
      const idx = Math.min(scored.length - 1, 1 + Math.floor(rng() * Math.min(3, scored.length - 1)));
      chosen = scored[idx];
    }
    return {
      move: chosen.move,
      score: chosen.score,
      depth: res.depth,
      nodes: res.nodes,
      elapsedMs: res.elapsedMs
    };
  }

  // Evaluate position with strongest engine (supports fast / deep / ultra profiles & opponentLevel)
  function evaluate(state, opts = {}) {
    const profile = opts.profile || 'fast';
    const opponentLevel = opts.opponentLevel != null ? Number(opts.opponentLevel) : 6;
    const profMap = {
      fast:  { maxDepth: 12, maxNodes: 140000, timeMs: 650 },
      deep:  { maxDepth: 16, maxNodes: 420000, timeMs: 1800 },
      ultra: { maxDepth: 20, maxNodes: 1200000, timeMs: 4500 }
    };
    const cfg = profMap[profile] || profMap.fast;
    const res = searchRoot(state, {
      maxDepth: opts.maxDepth || cfg.maxDepth,
      maxNodes: opts.maxNodes || cfg.maxNodes,
      timeMs: opts.timeMs || cfg.timeMs,
      useWallClock: true,
      wantAllScores: true,
      historyKeys: opts.historyKeys || []
    });

    const topN = Math.max(1, Math.min(opts.topN || 3, res.moveScores.length));
    const bestScore = res.score;
    const topMoves = res.moveScores.slice(0, topN).map(entry => {
      const mate = scoreToMateInfo(entry.score);
      // Do not mask obvious blunders relative to best move
      const isBlunder = (bestScore - entry.score) >= 240;
      const effOppLv = isBlunder ? 6 : opponentLevel;
      return {
        move: entry.move,
        notation: E.formatMove(entry.move),
        score: entry.score,
        winProb: scoreToWinProb(entry.score, effOppLv),
        objectiveWinProb: scoreToWinProb(entry.score, 6),
        mate
      };
    });

    const mate = scoreToMateInfo(bestScore);
    return {
      score: bestScore,
      winProb: scoreToWinProb(bestScore, opponentLevel),
      objectiveWinProb: scoreToWinProb(bestScore, 6),
      mate,
      depth: res.depth,
      nodes: res.nodes,
      elapsedMs: res.elapsedMs,
      topMoves
    };
  }

  return {
    MATE,
    MATE_THRESHOLD,
    LEVEL_PRESETS,
    OPP_ELO_OFFSET,
    clearTT,
    hashStateForHistory,
    evaluateStatic,
    scoreToWinProb,
    scoreToMateInfo,
    chooseMove,
    evaluate
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = NmmAI;
}
