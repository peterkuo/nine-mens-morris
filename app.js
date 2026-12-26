'use strict';

(() => {
  const E = NmmEngine;
  const AI = NmmAI;
  const C = NmmClassics;
  const PvP = BoardPvP;
  const CFG = NmmConfig;

  const STORAGE_KEY = 'nmm:state:v1';
  const LANG_KEY = 'nmm:lang';
  const SOUND_KEY = 'nmm:sound';
  const SCHEMA_VERSION = 1;

  const $ = id => document.getElementById(id);

  // Safe storage wrappers (direct getItem/setItem/removeItem calls for archive isolation)
  function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function storageSet(key, val) {
    try { localStorage.setItem(key, val); return true; } catch { return false; }
  }
  function storageRemove(key) {
    try { localStorage.removeItem(key); return true; } catch { return false; }
  }

  // App State
  let lang = 'en';
  let langPref = 'auto';
  let soundOn = true;
  let audioCtx = null;

  let mode = 'solo'; // 'solo' | 'local' | 'online' | 'spectate' | 'study' | 'setup'
  let level = CFG.defaultLevel;
  let humanSide = 'w';
  let rules = E.normalizeRules({ flying: true, drawLimit: 50 });

  let initialBoard = E.initialState(rules);
  let history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
  let viewPly = 0;

  let selectedSq = -1;
  let pendingCapture = null; // { from, to } when human just formed a mill
  let aiBusy = false;
  let aiTimer = null;

  let evalOn = false;
  let evalProfile = 'fast';
  let lastEval = null;

  // Setup mode state
  let setupState = null;
  let setupTool = 'w'; // 'w' | 'b' | 'erase'

  // Study mode state
  let studyItem = null;
  let studyStates = [];
  let studyMoves = [];
  let studyPly = 0;
  let studyPlayTimer = null;
  let studyGuessOn = false;
  let studyCat = 'all';
  let returnToStudyBackup = null;

  // 2P / P2P state
  let pvpSession = null;
  let pvpGuard = PvP.createProtocolGuard('m0');
  let pvpRoomCode = '';
  let pvpMySide = 'w';
  let pvpRules = PvP.defaultRules();
  let pvpPendingReq = null; // { kind: 'undo'|'draw'|'rules', payload }
  let pvpEndedMsg = '';
  let pvpUndoPending = false;
  let pvpUndoTimer = null;

  // Draft selections for #newGameDialog (applied only on confirm)
  let draftSide = 'w';
  let draftRules = E.normalizeRules({ flying: true, drawLimit: 50 });

  let pendingUrlImport = null;
  let toastTimer = null;
  let toastFadeTimer = null;
  let errorEscapeShown = false;

  // Helpers
  function t(key, vars) {
    const pack = messages[lang] || messages.en;
    let s = pack[key] || messages.en[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        s = s.replaceAll('{' + k + '}', String(v));
      }
    }
    return s;
  }

  function sideName(s) {
    return s === 'w' ? t('sideWhite') : t('sideBlack');
  }

  function currentState() {
    if (mode === 'setup' && setupState) return setupState;
    if (mode === 'study' && studyStates.length) return studyStates[studyPly];
    return history[viewPly].state;
  }

  function repetitionCountAt(ply) {
    const target = E.positionKey(history[ply].state);
    let cnt = 0;
    for (let i = 0; i <= ply; i++) {
      if (E.positionKey(history[i].state) === target) cnt++;
    }
    return cnt;
  }

  function historyHashKeys(upToPly) {
    const keys = [];
    for (let i = 0; i <= upToPly; i++) {
      keys.push(AI.hashStateForHistory(history[i].state));
    }
    return keys;
  }

  function playClick(kind = 'move') {
    if (!soundOn) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      const now = audioCtx.currentTime;
      osc.frequency.setValueAtTime(kind === 'capture' ? 240 : 410, now);
      osc.frequency.exponentialRampToValueAtTime(kind === 'capture' ? 95 : 160, now + 0.065);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } catch { /* audio optional */ }
  }

  function showToast(msg) {
    const el = $('appToast');
    if (!el) return;
    if (toastTimer) clearTimeout(toastTimer);
    if (toastFadeTimer) clearTimeout(toastFadeTimer);
    el.classList.remove('toast-fading');
    el.textContent = msg;
    try {
      if (typeof el.showPopover === 'function') {
        if (!el.matches(':popover-open')) el.showPopover();
      } else {
        el.hidden = false;
      }
    } catch {
      el.hidden = false;
    }
    toastFadeTimer = setTimeout(() => {
      el.classList.add('toast-fading');
    }, 1580);
    toastTimer = setTimeout(() => {
      el.classList.remove('toast-fading');
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
        else el.hidden = true;
      } catch {
        el.hidden = true;
      }
    }, 1800);
  }

  function showErrorEscape() {
    if (errorEscapeShown) return;
    const bar = $('errorEscape');
    if (!bar) return;
    errorEscapeShown = true;
    bar.hidden = false;
  }

  async function copyText(text, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(t('copiedToast'));
        return true;
      }
    } catch { /* fallback below */ }
    const input = $('copyFallbackInput');
    $('copyFallbackLabel').textContent = label || '';
    input.value = text;
    $('copyFallbackRow').hidden = false;
    let copied = false;
    try {
      input.select();
      copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch { /* manual select remains available */ }
    showToast(copied ? t('copiedToast') : t('copiedFallback'));
    return copied;
  }

  function buildCleanAppUrl() {
    if (location.protocol === 'file:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
      return CFG.publicUrl;
    }
    return location.origin + location.pathname;
  }

  async function handleNativeShare() {
    const url = buildCleanAppUrl();
    const shareData = {
      title: t('appTitle'),
      text: t('appTitle') + ' — ' + CFG.shortUrlLabel,
      url
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(url, t('nativeShareTitle'));
  }

  function renderQrInto(boxEl, url) {
    if (!boxEl) return;
    boxEl.textContent = '';
    try {
      if (typeof QrEncode === 'function') {
        const svgStr = QrEncode(url, 'svg');
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgStr, 'image/svg+xml');
        const svg = doc.documentElement;
        if (svg && svg.nodeName.toLowerCase() === 'svg') {
          boxEl.appendChild(document.importNode(svg, true));
        }
      }
    } catch { /* ignore */ }
  }

  function buildShareUrl(stateObj, extraParams = {}) {
    const base = location.protocol === 'file:' ? CFG.publicUrl : (location.origin + location.pathname);
    const params = new URLSearchParams();
    if (extraParams.room) params.set('room', extraParams.room);
    const q = params.toString() ? '?' + params.toString() : '';
    if (extraParams.room) return base + q;
    const hash = new URLSearchParams();
    hash.set('fen', E.toFen(stateObj || currentState()));
    hash.set('level', String(level));
    return base + q + '#' + hash.toString();
  }

  // Persistence
  function saveLocal() {
    if (mode === 'online' || mode === 'spectate') return;
    const savedMode = mode === 'local' ? 'local' : 'solo';
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      mode: savedMode,
      level,
      humanSide,
      rules,
      pvpRules: savedMode === 'local' ? pvpRules : undefined,
      initialFen: E.toFen(initialBoard),
      moves: history.slice(1).map(h => h.notation),
      viewPly
    };
    storageSet(STORAGE_KEY, JSON.stringify(payload));
  }

  function loadLocal() {
    try {
      const rawLang = storageGet(LANG_KEY);
      if (rawLang && (rawLang === 'auto' || messages[rawLang])) langPref = rawLang;
      const rawSound = storageGet(SOUND_KEY);
      if (rawSound === '0') soundOn = false;
      const raw = storageGet(STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object' || Array.isArray(d)) return;
      if (typeof d.schemaVersion === 'number' && d.schemaVersion > SCHEMA_VERSION) return;
      if (d.mode === 'local') {
        mode = 'local';
        if (d.pvpRules && typeof d.pvpRules === 'object') pvpRules = PvP.normalizeRules(d.pvpRules);
      } else {
        mode = 'solo';
      }
      const parsedLv = Number(d.level);
      if (Number.isInteger(parsedLv) && parsedLv >= 1 && parsedLv <= 6) level = parsedLv;
      if (d.humanSide === 'w' || d.humanSide === 'b') humanSide = d.humanSide;
      if (d.rules && typeof d.rules === 'object') rules = E.normalizeRules(d.rules);
      const init = typeof d.initialFen === 'string' ? E.fromFen(d.initialFen) : E.initialState(rules);
      if (init) {
        initialBoard = init;
        rules = E.normalizeRules(init.rules);
        history = [{ state: E.cloneState(init), move: null, notation: '' }];
        let cur = E.cloneState(init);
        if (Array.isArray(d.moves)) {
          for (const ms of d.moves) {
            if (typeof ms !== 'string') break;
            const mv = E.parseMove(ms);
            if (!mv || !E.isLegalMove(cur, mv)) break;
            cur = E.applyMove(cur, mv);
            history.push({ state: cur, move: mv, notation: E.formatMove(mv) });
          }
        }
        const savedPly = Number(d.viewPly);
        viewPly = Number.isFinite(savedPly)
          ? Math.max(0, Math.min(history.length - 1, Math.trunc(savedPly)))
          : history.length - 1;
      }
    } catch { /* degrade safely on corrupt storage */ }
  }

  // I18n
  function resolveLang() {
    const qLang = new URLSearchParams(location.search).get('lang');
    if (qLang && messages[qLang]) return qLang;
    if (langPref !== 'auto' && messages[langPref]) return langPref;
    return detectLanguage(navigator.languages || [], navigator.language || 'en');
  }

  function applyTranslations() {
    lang = resolveLang();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.getAttribute('data-text');
      el.textContent = t(key);
    }
    for (const el of document.querySelectorAll('[data-html]')) {
      const key = el.getAttribute('data-html');
      el.innerHTML = t(key);
    }

    // Populate language select
    const langSel = $('language');
    langSel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('auto');
    langSel.appendChild(autoOpt);
    for (const [code, pack] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = pack.name;
      langSel.appendChild(opt);
    }
    langSel.value = langPref;

    // Populate level select
    const lvSel = $('levelSelect');
    lvSel.textContent = '';
    for (const lv of CFG.levels) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = t('level' + lv);
      lvSel.appendChild(opt);
    }
    lvSel.value = String(level);

    $('studySearch').placeholder = t('studySearchPlaceholder');
    $('soundToggle').checked = soundOn;
    $('quickShareBtn').setAttribute('aria-label', t('shareBtn'));
    $('quickShareBtn').title = t('shareBtn');
    $('help').setAttribute('aria-label', t('help'));
    $('help').title = t('help');
    $('levelSelect').setAttribute('aria-label', t('diffLabel'));
    $('language').setAttribute('aria-label', t('langLabel'));
    if (typeof RELEASE !== 'undefined') {
      $('version').textContent = RELEASE;
      const av = $('activeVersion');
      if (av) av.textContent = RELEASE;
    }

    renderAll();
  }

  // SVG Board Rendering
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function sqToXY(sq) {
    const [gx, gy] = E.GRID_POS[sq];
    const pad = 52;
    const step = (460 - pad * 2) / 6;
    return [pad + gx * step, pad + gy * step];
  }

  function renderBoard() {
    const svg = $('boardSvg');
    svg.textContent = '';
    const st = currentState();
    const isSetup = mode === 'setup';

    // Board lines
    for (const [a, b] of E.EDGES) {
      const [x1, y1] = sqToXY(a);
      const [x2, y2] = sqToXY(b);
      svg.appendChild(svgEl('line', {
        x1, y1, x2, y2,
        stroke: '#4d3e2e',
        'stroke-width': 3,
        'stroke-linecap': 'round'
      }));
    }

    // Highlight completed mills softly
    for (const mask of [st.whiteMask, st.blackMask]) {
      for (const triple of E.MILLS) {
        const mm = (1 << triple[0]) | (1 << triple[1]) | (1 << triple[2]);
        if ((mask & mm) === mm) {
          const [x1, y1] = sqToXY(triple[0]);
          const [x2, y2] = sqToXY(triple[2]);
          svg.appendChild(svgEl('line', {
            x1, y1, x2, y2,
            stroke: '#38574a',
            'stroke-width': 7,
            'stroke-opacity': 0.28,
            'stroke-linecap': 'round'
          }));
        }
      }
    }

    // Coordinate labels (a-g bottom, 1-7 left)
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const pad = 52;
    const step = (460 - pad * 2) / 6;
    for (let i = 0; i < 7; i++) {
      const tx = svgEl('text', {
        x: pad + i * step, y: 446,
        'text-anchor': 'middle', fill: '#514434', 'font-size': 13, 'font-weight': 600
      });
      tx.textContent = files[i];
      svg.appendChild(tx);

      const ty = svgEl('text', {
        x: 20, y: pad + i * step + 5,
        'text-anchor': 'middle', fill: '#514434', 'font-size': 13, 'font-weight': 600
      });
      ty.textContent = String(7 - i);
      svg.appendChild(ty);
    }

    // Eval overlays (arrows/rings for top moves)
    if (evalOn && lastEval && lastEval.topMoves && !pendingCapture && !isSetup) {
      const colors = ['#38574a', '#5a8a76', '#a47c36'];
      lastEval.topMoves.slice(0, 3).forEach((entry, idx) => {
        const mv = entry.move;
        const [tx, ty] = sqToXY(mv.to);
        if (mv.from >= 0) {
          const [fx, fy] = sqToXY(mv.from);
          svg.appendChild(svgEl('line', {
            x1: fx, y1: fy, x2: tx, y2: ty,
            stroke: colors[idx], 'stroke-width': idx === 0 ? 5 : 3.2,
            'stroke-opacity': idx === 0 ? 0.78 : 0.45,
            'stroke-dasharray': idx === 0 ? '' : '6 4',
            'stroke-linecap': 'round'
          }));
        }
        svg.appendChild(svgEl('circle', {
          cx: tx, cy: ty, r: idx === 0 ? 15 : 11,
          fill: colors[idx], 'fill-opacity': idx === 0 ? 0.25 : 0.16,
          stroke: colors[idx], 'stroke-width': idx === 0 ? 2.6 : 1.8
        }));
        const lbl = svgEl('text', {
          x: tx, y: ty + 4,
          'text-anchor': 'middle', fill: '#1e352b', 'font-size': 11, 'font-weight': 700
        });
        lbl.textContent = String(idx + 1);
        svg.appendChild(lbl);
      });
    }

    // Determine legal targets & capturable squares
    let legalTargets = new Set();
    let capturable = new Set();
    if (!isSetup) {
      if (pendingCapture) {
        for (const sq of E.getCapturableSquares(st)) capturable.add(sq);
      } else if (selectedSq >= 0) {
        const legal = E.generateMoves(st);
        for (const mv of legal) {
          if (mv.from === selectedSq) legalTargets.add(mv.to);
        }
      }
    }

    // Last move highlight
    const lastMv = mode === 'study'
      ? (studyPly > 0 ? studyMoves[studyPly - 1] : null)
      : (mode !== 'setup' && viewPly > 0 ? history[viewPly].move : null);

    // Effective preview board during pendingCapture
    let dispW = st.whiteMask;
    let dispB = st.blackMask;
    if (pendingCapture) {
      const bitTo = 1 << pendingCapture.to;
      const bitFrom = pendingCapture.from >= 0 ? (1 << pendingCapture.from) : 0;
      if (st.turn === 'w') dispW = (dispW & ~bitFrom) | bitTo;
      else dispB = (dispB & ~bitFrom) | bitTo;
    }

    // Draw 24 intersections & stones
    for (let sq = 0; sq < 24; sq++) {
      const [x, y] = sqToXY(sq);
      const bit = 1 << sq;
      const isW = (dispW & bit) !== 0;
      const isB = (dispB & bit) !== 0;

      // Intersection dot
      svg.appendChild(svgEl('circle', {
        cx: x, cy: y, r: 5, fill: '#4d3e2e'
      }));

      // Legal move destination ring
      if (legalTargets.has(sq)) {
        svg.appendChild(svgEl('circle', {
          cx: x, cy: y, r: 12,
          fill: '#38574a', 'fill-opacity': 0.25,
          stroke: '#38574a', 'stroke-width': 2.2
        }));
      }

      // Last move origin/dest subtle marker
      if (lastMv && (lastMv.to === sq || lastMv.from === sq)) {
        svg.appendChild(svgEl('circle', {
          cx: x, cy: y, r: 22,
          fill: 'none', stroke: '#b8862e', 'stroke-width': 2.2, 'stroke-dasharray': lastMv.from === sq ? '4 3' : ''
        }));
      }

      // Stone
      if (isW || isB) {
        const isSel = selectedSq === sq;
        const isCap = capturable.has(sq);
        const r = isSel ? 19.5 : 17.5;
        svg.appendChild(svgEl('circle', {
          cx: x, cy: y + 2, r,
          fill: 'rgba(0,0,0,0.18)'
        }));
        const stone = svgEl('circle', {
          cx: x, cy: y, r,
          fill: isW ? '#fffdf8' : '#2c2a26',
          stroke: isCap ? '#b52b27' : (isSel ? '#38574a' : (isW ? '#595247' : '#11100e')),
          'stroke-width': isCap ? 3.5 : (isSel ? 3.4 : 1.8)
        });
        if (isCap) stone.setAttribute('class', 'stone-capturable');
        svg.appendChild(stone);

        // Inner highlight ring for tactile look
        svg.appendChild(svgEl('circle', {
          cx: x - 4, cy: y - 4, r: 4.5,
          fill: isW ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.16)'
        }));
      }

      // Transparent large hit target for mobile touch ergonomics & keyboard access
      const hit = svgEl('circle', {
        cx: x, cy: y, r: 26, fill: 'transparent', class: 'pt-hit',
        'data-sq': sq, role: 'button', tabindex: '0', 'aria-label': E.COORDS[sq]
      });
      hit.addEventListener('click', () => handleSquareClick(sq));
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleSquareClick(sq);
        }
      });
      svg.appendChild(hit);
    }
  }

  function renderHandTrays() {
    const st = currentState();
    const topSide = (mode === 'solo' && humanSide === 'b') || (mode === 'online' && pvpMySide === 'b') ? 'w' : 'b';
    const botSide = E.opponent(topSide);

    function fillTray(trayId, lblId, dotsId, cntId, side) {
      const hand = side === 'w' ? st.whiteHand : st.blackHand;
      const onBoard = E.popcount(side === 'w' ? st.whiteMask : st.blackMask);
      const tray = $(trayId);
      tray.classList.toggle('active-turn', st.turn === side && mode !== 'setup');
      $(lblId).textContent = t('handLabel', { side: sideName(side) });
      const dots = $(dotsId);
      dots.textContent = '';
      for (let i = 0; i < hand; i++) {
        const d = document.createElement('span');
        d.className = 'hand-dot ' + side;
        dots.appendChild(d);
      }
      $(cntId).textContent = `${hand} / ${onBoard}`;
    }

    fillTray('topHandTray', 'topHandLabel', 'topHandDots', 'topHandCount', topSide);
    fillTray('bottomHandTray', 'bottomHandLabel', 'bottomHandDots', 'bottomHandCount', botSide);
  }

  function renderMoveLog() {
    const log = $('moveLog');
    log.textContent = '';
    if (history.length <= 1) {
      const emp = document.createElement('span');
      emp.className = 'move-empty';
      emp.textContent = t('moveEmpty');
      log.appendChild(emp);
      return;
    }
    for (let i = 1; i < history.length; i++) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (i === viewPly ? ' current' : (i > viewPly ? ' future' : ''));
      const moveNo = Math.ceil(i / 2);
      const prefix = (i % 2 === 1) ? `${moveNo}. ` : '';
      chip.textContent = prefix + history[i].notation;
      chip.addEventListener('click', () => {
        if (mode === 'online' || mode === 'spectate') return;
        cancelAi();
        viewPly = i;
        selectedSq = -1;
        pendingCapture = null;
        lastEval = null;
        renderAll();
        if (evalOn) runEvaluation();
      });
      log.appendChild(chip);
    }
    if (viewPly === history.length - 1) log.scrollTop = log.scrollHeight;
  }

  function renderStatus() {
    const st = currentState();
    const modeMap = {
      solo: 'modeSolo', local: 'modeLocal', online: 'modeOnline',
      spectate: 'modeSpectate', study: 'modeStudy', setup: 'modeSetup'
    };
    $('modeBadge').textContent = t(modeMap[mode] || 'modeSolo');
    $('levelSelect').hidden = (mode !== 'solo');
    $('pvpRoomBadge').hidden = !(mode === 'online' || mode === 'spectate');
    $('pvpRulesBtn').hidden = (mode !== 'online');
    if (mode === 'online' || mode === 'spectate') {
      const sp = pvpSession ? pvpSession.spectatorCount() : 0;
      $('pvpRoomBadge').textContent = `#${pvpRoomCode}` + (sp > 0 ? ` · ${t('pvpSpectators', { n: sp })}` : '');
    }

    $('playBar').hidden = (mode === 'setup' || mode === 'study');
    $('setupBar').hidden = (mode !== 'setup');
    $('studyBar').hidden = (mode !== 'study');
    $('backToStudyBtn').hidden = !returnToStudyBackup || mode === 'study';

    const flyTxt = st.rules.flying ? t('ruleTagFlyOn') : t('ruleTagFlyOff');
    const drawTxt = t('ruleTagDraw', { n: st.noCapturePlies, lim: st.rules.drawLimit });
    $('ruleTag').textContent = `${flyTxt} · ${drawTxt}`;

    // Resume AI button when inspecting past ply or AI's turn in solo
    const res = mode === 'setup' ? { over: false } : E.getResult(st, mode === 'study' ? 1 : repetitionCountAt(viewPly));
    $('resumeAiBtn').hidden = !(mode === 'solo' && !res.over && !aiBusy && (viewPly < history.length - 1 || st.turn !== humanSide));

    if (mode === 'setup') {
      $('statusText').textContent = t('modeSetup');
      $('statusMeta').textContent = `W:${E.popcount(st.whiteMask)}+${st.whiteHand} · B:${E.popcount(st.blackMask)}+${st.blackHand}`;
      $('setupTurnBtn').textContent = st.turn === 'w' ? t('setupTurnWhite') : t('setupTurnBlack');
      $('setupFlyBtn').textContent = st.rules.flying ? t('ruleTagFlyOn') : t('ruleTagFlyOff');
      return;
    }

    if (pvpEndedMsg) {
      $('statusText').textContent = pvpEndedMsg;
    } else if (res.over) {
      if (res.winner === 'd') {
        $('statusText').textContent = res.reason === 'threefold'
          ? t('drawThreefold')
          : t('drawFifty', { lim: st.rules.drawLimit });
      } else {
        $('statusText').textContent = res.reason === 'fewer_than_3'
          ? t('winFewer', { side: sideName(res.winner) })
          : t('winNoMoves', { side: sideName(res.winner) });
      }
    } else if (pendingCapture) {
      $('statusText').textContent = t('phaseCapture');
    } else if (aiBusy) {
      $('statusText').textContent = t('turnAi');
    } else {
      const ph = E.getPhase(st);
      const phLabel = ph === 'place' ? t('phasePlace') : (ph === 'fly' ? t('phaseFly') : t('phaseMove'));
      if (mode === 'solo' && st.turn === humanSide) {
        $('statusText').textContent = t('turnYour', { side: sideName(st.turn), phase: phLabel });
      } else {
        $('statusText').textContent = t('turnSide', { side: sideName(st.turn), phase: phLabel });
      }
    }

    $('statusMeta').textContent = mode === 'study'
      ? `${studyPly}/${studyMoves.length}`
      : `#${viewPly}`;

    // Controls enabled/disabled
    const canUndo = mode === 'online'
      ? (pvpRules.undo === 'consent' && viewPly > 0 && !pvpEndedMsg && !pvpUndoPending)
      : (mode !== 'spectate' && viewPly > 0);
    const canRedo = (mode === 'solo' || mode === 'local') && viewPly < history.length - 1;
    $('undoBtn').disabled = !canUndo;
    $('redoBtn').disabled = !canRedo;
    $('swapBtn').disabled = (mode !== 'solo');

    // Eval button permission in 2P
    const evalAllowed = mode === 'solo' || mode === 'study' ||
      (mode === 'local' && PvP.canUseAssist(pvpRules, st.turn)) ||
      (mode === 'online' && PvP.canUseAssist(pvpRules, pvpMySide));
    $('evalBtn').disabled = !evalAllowed || mode === 'spectate';
    $('evalBtn').setAttribute('aria-pressed', evalOn ? 'true' : 'false');
    $('studyEvalBtn').setAttribute('aria-pressed', evalOn ? 'true' : 'false');
    const showEvalProfile = evalOn && evalAllowed && mode !== 'online' && mode !== 'spectate';
    $('evalProfileSelect').hidden = !showEvalProfile;
    $('evalSlot').classList.toggle('eval-collapsed', !showEvalProfile);

    // Eval summary box
    const evBox = $('evalSummary');
    if (evalOn && lastEval) {
      evBox.hidden = false;
      const topStr = lastEval.topMoves.map(m => m.notation).join(', ');
      if (lastEval.mate) {
        evBox.textContent = lastEval.mate.kind === 'win'
          ? t('evalMateWin', { n: lastEval.mate.moves, best: topStr })
          : t('evalMateLoss', { n: lastEval.mate.moves, best: topStr });
      } else {
        const pct = Math.round(lastEval.winProb * 100);
        const ctx = (mode === 'solo' && level < 6) ? t('evalVsOpp', { lv: level }) : t('evalObjective');
        evBox.textContent = t('evalLine', { side: sideName(st.turn), pct, ctx, best: topStr });
      }
    } else if (evalOn) {
      evBox.hidden = false;
      evBox.textContent = t('evalWorking');
    } else {
      evBox.hidden = true;
    }

    syncRuleButtons();
  }

  function syncRuleButtons() {
    $('modeFlyOn').setAttribute('aria-pressed', rules.flying ? 'true' : 'false');
    $('modeFlyOff').setAttribute('aria-pressed', rules.flying ? 'false' : 'true');
    $('modeDraw50').setAttribute('aria-pressed', rules.drawLimit === 50 ? 'true' : 'false');
    $('modeDraw100').setAttribute('aria-pressed', rules.drawLimit === 100 ? 'true' : 'false');
    $('restartEndgameBtn').hidden = (E.toFen(initialBoard) === E.toFen(E.initialState(initialBoard.rules)));
  }

  function syncNewGameDialogButtons() {
    $('optSideWhite').setAttribute('aria-pressed', draftSide === 'w' ? 'true' : 'false');
    $('optSideBlack').setAttribute('aria-pressed', draftSide === 'b' ? 'true' : 'false');
    $('optFlyOn').setAttribute('aria-pressed', draftRules.flying ? 'true' : 'false');
    $('optFlyOff').setAttribute('aria-pressed', draftRules.flying ? 'false' : 'true');
    $('optDraw50').setAttribute('aria-pressed', draftRules.drawLimit === 50 ? 'true' : 'false');
    $('optDraw100').setAttribute('aria-pressed', draftRules.drawLimit === 100 ? 'true' : 'false');
    $('restartEndgameBtn').hidden = (E.toFen(initialBoard) === E.toFen(E.initialState(initialBoard.rules)));
  }

  function renderAll() {
    renderBoard();
    renderHandTrays();
    renderMoveLog();
    renderStatus();
  }

  // Gameplay Logic
  function cancelAi() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiBusy = false;
  }

  function commitMove(move, fromRemote = false) {
    const cur = history[viewPly].state;
    if (!E.isLegalMove(cur, move)) return false;

    // Truncate future branch if branching from history
    if (viewPly < history.length - 1) {
      history = history.slice(0, viewPly + 1);
    }

    const next = E.applyMove(cur, move);
    const notation = E.formatMove(move);
    history.push({ state: next, move, notation });
    viewPly = history.length - 1;
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    clearPvpUndoPending();
    playClick(move.capture >= 0 ? 'capture' : 'move');

    if (mode === 'online' && !fromRemote && pvpSession) {
      const nextSeq = pvpGuard.getLastSeq() + 1;
      pvpGuard.setSeq(nextSeq);
      const pkt = { t: 'move', matchId: pvpGuard.getMatchId(), seq: nextSeq, move, fen: E.toFen(next) };
      pvpSession.send(pkt);
      pvpSession.broadcastSpectators(pkt);
    }

    saveLocal();
    renderAll();

    const res = E.getResult(next, repetitionCountAt(viewPly));
    if (!res.over && mode === 'solo' && next.turn !== humanSide) {
      scheduleAiMove();
    } else if (evalOn && !res.over) {
      runEvaluation();
    }
    return true;
  }

  function scheduleAiMove() {
    cancelAi();
    const st = history[viewPly].state;
    const res = E.getResult(st, repetitionCountAt(viewPly));
    if (res.over) return;
    aiBusy = true;
    renderStatus();
    aiTimer = setTimeout(() => {
      aiTimer = null;
      const cur = history[viewPly].state;
      const picked = AI.chooseMove(cur, level, { historyKeys: historyHashKeys(viewPly) });
      aiBusy = false;
      if (picked && picked.move) {
        commitMove(picked.move);
      } else {
        renderAll();
      }
    }, 60);
  }

  function runEvaluation() {
    const st = currentState();
    const res = E.getResult(st, mode === 'study' ? 1 : repetitionCountAt(viewPly));
    if (res.over) { lastEval = null; renderAll(); return; }
    const oppLv = mode === 'solo' ? level : 6;
    const evalOpts = mode === 'online'
      ? { ...PvP.assistCapToEvalOptions(pvpRules.assistCap), opponentLevel: 6 }
      : { profile: evalProfile, opponentLevel: oppLv };
    lastEval = AI.evaluate(st, { ...evalOpts, historyKeys: mode === 'study' ? [] : historyHashKeys(viewPly) });
    renderAll();
  }

  function handleSquareClick(sq) {
    if (mode === 'setup') {
      handleSetupClick(sq);
      return;
    }
    if (mode === 'study') {
      if (studyGuessOn) handleStudyGuessClick(sq);
      return;
    }
    if (mode === 'spectate' || aiBusy || pvpEndedMsg) return;

    const st = history[viewPly].state;
    const res = E.getResult(st, repetitionCountAt(viewPly));
    if (res.over) return;

    if (mode === 'solo' && st.turn !== humanSide) return;
    if (mode === 'online' && st.turn !== pvpMySide) return;

    // Step 2 of a mill move: pick opponent stone to capture
    if (pendingCapture) {
      const caps = E.getCapturableSquares(st);
      if (caps.includes(sq)) {
        commitMove({ from: pendingCapture.from, to: pendingCapture.to, capture: sq });
      } else {
        const oppMask = st.turn === 'w' ? st.blackMask : st.whiteMask;
        if (oppMask & (1 << sq)) {
          // Clicked a protected opponent stone inside a mill: explain and keep pending capture
          showToast(t('captureProtectedToast'));
          return;
        }
        // Cancel pending capture on clicking elsewhere
        pendingCapture = null;
        renderAll();
      }
      return;
    }

    const bit = 1 << sq;
    const myMask = st.turn === 'w' ? st.whiteMask : st.blackMask;
    const occ = st.whiteMask | st.blackMask;
    const phase = E.getPhase(st);

    if (phase === 'place') {
      if (occ & bit) return;
      if (E.formsMillAfter(st, -1, sq) && E.getCapturableSquares(st).length > 0) {
        pendingCapture = { from: -1, to: sq };
        renderAll();
      } else {
        commitMove({ from: -1, to: sq, capture: -1 });
      }
      return;
    }

    // Movement / Flying phase
    if (myMask & bit) {
      selectedSq = (selectedSq === sq) ? -1 : sq;
      renderAll();
      return;
    }

    if (selectedSq >= 0 && !(occ & bit)) {
      const legal = E.generateMoves(st).filter(m => m.from === selectedSq && m.to === sq);
      if (legal.length === 0) return;
      if (legal[0].capture >= 0) {
        pendingCapture = { from: selectedSq, to: sq };
        renderAll();
      } else {
        commitMove({ from: selectedSq, to: sq, capture: -1 });
      }
    }
  }

  // Endgame Setup
  function enterSetup(fromState) {
    cancelAi();
    stopStudyAuto();
    mode = 'setup';
    setupState = E.cloneState(fromState || currentState());
    setupTool = 'w';
    $('setupWHand').value = String(setupState.whiteHand);
    $('setupBHand').value = String(setupState.blackHand);
    updateSetupToolBtns();
    renderAll();
  }

  function updateSetupToolBtns() {
    $('setupToolW').setAttribute('aria-pressed', setupTool === 'w' ? 'true' : 'false');
    $('setupToolB').setAttribute('aria-pressed', setupTool === 'b' ? 'true' : 'false');
    $('setupToolErase').setAttribute('aria-pressed', setupTool === 'erase' ? 'true' : 'false');
  }

  function handleSetupClick(sq) {
    const bit = 1 << sq;
    if (setupTool === 'erase') {
      setupState.whiteMask &= ~bit;
      setupState.blackMask &= ~bit;
    } else if (setupTool === 'w') {
      if (setupState.whiteMask & bit) setupState.whiteMask &= ~bit;
      else {
        setupState.blackMask &= ~bit;
        if (E.popcount(setupState.whiteMask) + setupState.whiteHand < 9) setupState.whiteMask |= bit;
        else showToast(t('setupErr_tooManyStones'));
      }
    } else {
      if (setupState.blackMask & bit) setupState.blackMask &= ~bit;
      else {
        setupState.whiteMask &= ~bit;
        if (E.popcount(setupState.blackMask) + setupState.blackHand < 9) setupState.blackMask |= bit;
        else showToast(t('setupErr_tooManyStones'));
      }
    }
    renderAll();
  }

  // Study Mode
  function stopStudyAuto() {
    if (studyPlayTimer) { clearInterval(studyPlayTimer); studyPlayTimer = null; }
    $('studyPlayBtn').setAttribute('aria-pressed', 'false');
  }

  function openStudyDialog() {
    renderStudyCats();
    renderStudyList();
    $('studyDialog').showModal();
  }

  function renderStudyCats() {
    const box = $('studyCats');
    box.textContent = '';
    const map = { all: 'studyCatAll', openings: 'studyCatOpenings', tactics: 'studyCatTactics', endgames: 'studyCatEndgames' };
    for (const cat of C.CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.setAttribute('aria-pressed', studyCat === cat ? 'true' : 'false');
      btn.textContent = t(map[cat]);
      btn.addEventListener('click', () => { studyCat = cat; renderStudyCats(); renderStudyList(); });
      box.appendChild(btn);
    }
  }

  function renderStudyList() {
    const list = $('studyList');
    list.textContent = '';
    const q = $('studySearch').value.trim().toLowerCase();
    for (const item of C.ITEMS) {
      if (studyCat !== 'all' && item.cat !== studyCat) continue;
      const title = C.getTitle(item, lang);
      const note = C.getNote(item, lang);
      if (q && !title.toLowerCase().includes(q) && !note.toLowerCase().includes(q)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-item';
      const st = document.createElement('strong');
      st.textContent = title;
      const sp = document.createElement('span');
      sp.textContent = note;
      btn.appendChild(st);
      btn.appendChild(sp);
      btn.addEventListener('click', () => {
        $('studyDialog').close();
        startStudyItem(item);
      });
      list.appendChild(btn);
    }
  }

  function startStudyItem(item, customTitle = null) {
    cancelAi();
    stopStudyAuto();
    mode = 'study';
    studyItem = item;
    const init = item.fen ? E.fromFen(item.fen) : E.initialState(item.rules || rules);
    studyStates = [E.cloneState(init)];
    studyMoves = [];
    let cur = E.cloneState(init);
    for (const ms of item.moves) {
      const mv = typeof ms === 'string' ? E.parseMove(ms) : ms;
      if (!mv || !E.isLegalMove(cur, mv)) break;
      studyMoves.push(mv);
      cur = E.applyMove(cur, mv);
      studyStates.push(cur);
    }
    studyPly = 0;
    studyGuessOn = false;
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    $('studyTitle').textContent = customTitle || C.getTitle(item, lang);
    const note = C.getNote(item, lang);
    $('studyNote').textContent = note;
    $('studyNote').hidden = !note;
    $('studyGuessBtn').setAttribute('aria-pressed', 'false');
    $('studyStatus').textContent = '';
    renderStudyMoves();
    renderAll();
  }

  function renderStudyMoves() {
    const box = $('studyMoves');
    box.textContent = '';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'move-chip' + (studyPly === 0 ? ' current' : '');
    startBtn.textContent = t('studyStartChip');
    startBtn.addEventListener('click', () => goStudyPly(0));
    box.appendChild(startBtn);

    for (let i = 0; i < studyMoves.length; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-chip' + (studyPly === i + 1 ? ' current' : '');
      btn.textContent = `${i + 1}. ${E.formatMove(studyMoves[i])}`;
      btn.addEventListener('click', () => goStudyPly(i + 1));
      box.appendChild(btn);
    }
  }

  function goStudyPly(p) {
    studyPly = Math.max(0, Math.min(studyMoves.length, p));
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    renderStudyMoves();
    renderAll();
    if (evalOn) runEvaluation();
  }

  function handleStudyGuessClick(sq) {
    if (studyPly >= studyMoves.length) return;
    const st = studyStates[studyPly];
    const expected = studyMoves[studyPly];

    if (pendingCapture) {
      if (sq === expected.capture) {
        pendingCapture = null;
        $('studyStatus').textContent = t('studyGuessCorrect', { move: E.formatMove(expected) });
        goStudyPly(studyPly + 1);
      } else {
        pendingCapture = null;
        $('studyStatus').textContent = t('studyGuessWrong', { move: E.formatMove(expected) });
        renderAll();
      }
      return;
    }

    const phase = E.getPhase(st);
    if (phase === 'place') {
      if (sq === expected.to) {
        if (expected.capture >= 0) {
          pendingCapture = { from: -1, to: sq };
          renderAll();
        } else {
          $('studyStatus').textContent = t('studyGuessCorrect', { move: E.formatMove(expected) });
          goStudyPly(studyPly + 1);
        }
      } else {
        $('studyStatus').textContent = t('studyGuessWrong', { move: E.formatMove(expected) });
      }
      return;
    }

    const myMask = st.turn === 'w' ? st.whiteMask : st.blackMask;
    if (myMask & (1 << sq)) {
      selectedSq = sq;
      renderAll();
      return;
    }
    if (selectedSq >= 0) {
      if (selectedSq === expected.from && sq === expected.to) {
        if (expected.capture >= 0) {
          pendingCapture = { from: selectedSq, to: sq };
          renderAll();
        } else {
          $('studyStatus').textContent = t('studyGuessCorrect', { move: E.formatMove(expected) });
          goStudyPly(studyPly + 1);
        }
      } else {
        $('studyStatus').textContent = t('studyGuessWrong', { move: E.formatMove(expected) });
      }
    }
  }

  // New game & Mode switching
  function startNewGame(customInitial = null, newMode = 'solo') {
    cancelAi();
    stopStudyAuto();
    closePvpSession();
    mode = newMode;
    pvpEndedMsg = '';
    returnToStudyBackup = null;
    initialBoard = customInitial ? E.cloneState(customInitial) : E.initialState(rules);
    rules = E.normalizeRules(initialBoard.rules);
    history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
    viewPly = 0;
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    saveLocal();
    renderAll();
    if (mode === 'solo' && initialBoard.turn !== humanSide) {
      scheduleAiMove();
    }
  }

  // P2P Online helpers
  function clearPvpUndoPending() {
    pvpUndoPending = false;
    if (pvpUndoTimer) { clearTimeout(pvpUndoTimer); pvpUndoTimer = null; }
  }

  function syncPvpActivePanel() {
    $('pvpActiveInfo').textContent = `#${pvpRoomCode} (${sideName(pvpMySide)})`;
    $('pvpMidUndo').value = pvpRules.undo;
    $('pvpMidAssist').value = pvpRules.assist;
  }

  function closePvpSession() {
    if (pvpSession) { pvpSession.close(); pvpSession = null; }
    pvpPendingReq = null;
    clearPvpUndoPending();
    $('pvpConsentBanner').hidden = true;
    $('exportRoomBox').hidden = true;
  }

  function handlePvpMessage(msg) {
    const check = pvpGuard.validatePacket(msg);
    if (!check.ok) return;

    if (msg.t === 'hello') {
      if (msg.matchId) pvpGuard.reset(msg.matchId);
      if (Number.isInteger(msg.seq) && msg.seq > 0) pvpGuard.setSeq(msg.seq);
      pvpRules = PvP.normalizeRules(msg.rules);
      rules = E.normalizeRules({ flying: pvpRules.flying, drawLimit: pvpRules.drawLimit });
      pvpMySide = msg.guestSide || 'b';
      const init = msg.fen ? E.fromFen(msg.fen) : E.initialState(rules);
      initialBoard = init || E.initialState(rules);
      history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
      viewPly = 0;
      pvpEndedMsg = '';
      clearPvpUndoPending();
      if (msg.role === 'spectate') mode = 'spectate';
      else mode = 'online';
      $('pvpDialog').close();
      showToast(t('pvpConnected', { code: pvpRoomCode }));
      renderAll();
    } else if (msg.t === 'move') {
      commitMove(msg.move, true);
    } else if (msg.t === 'resign') {
      pvpEndedMsg = t('pvpResigned', { side: sideName(msg.side || E.opponent(pvpMySide)) });
      clearPvpUndoPending();
      renderAll();
    } else if (msg.t === 'req-undo') {
      pvpPendingReq = { kind: 'undo' };
      $('pvpConsentText').textContent = t('pvpReqUndo');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.t === 'ack-undo') {
      clearPvpUndoPending();
      if (viewPly > 0) {
        history.pop();
        viewPly = history.length - 1;
        pvpGuard.rollbackSeq(pvpGuard.getLastSeq() - 1);
        renderAll();
      }
    } else if (msg.t === 'decline-undo') {
      clearPvpUndoPending();
      renderStatus();
    } else if (msg.t === 'req-draw') {
      pvpPendingReq = { kind: 'draw' };
      $('pvpConsentText').textContent = t('pvpReqDraw');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.t === 'ack-draw') {
      pvpEndedMsg = t('pvpDrawAgreed');
      clearPvpUndoPending();
      renderAll();
    } else if (msg.t === 'req-rules') {
      pvpPendingReq = { kind: 'rules', payload: msg.rules };
      $('pvpConsentText').textContent = t('pvpReqRules');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.t === 'ack-rules') {
      pvpRules = PvP.normalizeRules(msg.rules);
      $('pvpDialog').close();
      renderAll();
    } else if (msg.t === 'rematch-ok') {
      pvpGuard.reset(msg.matchId || ('m' + Date.now()));
      pvpEndedMsg = '';
      clearPvpUndoPending();
      initialBoard = E.initialState(rules);
      history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
      viewPly = 0;
      renderAll();
    }
  }

  function startHostRoom(sideChoice) {
    closePvpSession();
    pvpRoomCode = PvP.generateRoomCode();
    pvpMySide = sideChoice === 'rand' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;
    const matchId = 'm' + Date.now();
    pvpGuard.reset(matchId);
    pvpRules = PvP.normalizeRules({
      undo: $('pvpUndoConsent').getAttribute('aria-pressed') === 'true' ? 'consent' : 'none',
      assist: $('pvpAssistSelect').value,
      flying: rules.flying,
      drawLimit: rules.drawLimit
    });

    $('pvpCreatedCode').textContent = pvpRoomCode;
    $('pvpCreatedBox').hidden = false;
    const url = buildShareUrl(null, { room: pvpRoomCode });
    renderQrInto($('pvpQrBox'), url);
    $('pvpLobbyStatus').textContent = t('pvpWaiting', { code: pvpRoomCode });

    pvpSession = PvP.openSession('host', 'nmm', pvpRoomCode, {
      onStatus: (st) => {
        if (st === 'connected') {
          mode = 'online';
          pvpEndedMsg = '';
          initialBoard = E.initialState(rules);
          history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
          viewPly = 0;
          pvpSession.send({
            t: 'hello',
            matchId,
            guestSide: E.opponent(pvpMySide),
            rules: pvpRules,
            fen: E.toFen(initialBoard)
          });
          $('pvpDialog').close();
          showToast(t('pvpConnected', { code: pvpRoomCode }));
          renderAll();
        } else if (st === 'disconnected') {
          showToast(t('pvpDisconnected'));
        }
      },
      onMessage: handlePvpMessage,
      onSpectator: (ev, peerId) => {
        if (ev === 'join' && pvpSession) {
          pvpSession.sendToSpectator(peerId, {
            t: 'hello',
            role: 'spectate',
            matchId: pvpGuard.getMatchId(),
            seq: pvpGuard.getLastSeq(),
            rules: pvpRules,
            fen: E.toFen(history[viewPly].state)
          });
        }
        renderStatus();
      }
    });
  }

  function joinRoomCode(rawCode) {
    const code = PvP.sanitizeRoomCode(rawCode);
    if (code.length < 4) return;
    closePvpSession();
    pvpRoomCode = code;
    $('pvpLobbyStatus').textContent = t('pvpWaiting', { code });
    pvpSession = PvP.openSession('guest', 'nmm', code, {
      onStatus: (st) => {
        if (st === 'disconnected') showToast(t('pvpDisconnected'));
      },
      onMessage: handlePvpMessage
    });
  }

  // Event Wiring
  function wireEvents() {
    $('language').addEventListener('change', (e) => {
      langPref = e.target.value;
      storageSet(LANG_KEY, langPref);
      applyTranslations();
    });

    $('levelSelect').addEventListener('change', (e) => {
      level = Number(e.target.value) || 3;
      saveLocal();
      if (evalOn) runEvaluation();
    });

    $('help').addEventListener('click', () => $('helpDialog').showModal());
    $('soundToggle').addEventListener('change', (e) => {
      soundOn = e.target.checked;
      storageSet(SOUND_KEY, soundOn ? '1' : '0');
    });

    $('copySettingsUrlBtn').addEventListener('click', () => {
      copyText(buildShareUrl(currentState()), t('copySettingsUrl'));
    });

    $('quickShareBtn').addEventListener('click', () => {
      $('exportRoomBox').hidden = !(mode === 'online' || mode === 'spectate');
      $('exportStatus').textContent = '';
      $('importStatus').textContent = '';
      $('ioDialog').showModal();
    });

    $('undoBtn').addEventListener('click', () => {
      if (mode === 'online' && pvpSession) {
        if (pvpUndoPending) return;
        pvpUndoPending = true;
        if (pvpUndoTimer) clearTimeout(pvpUndoTimer);
        pvpUndoTimer = setTimeout(() => {
          pvpUndoPending = false;
          pvpUndoTimer = null;
          renderStatus();
        }, 10000);
        pvpSession.send({ t: 'req-undo', matchId: pvpGuard.getMatchId() });
        renderStatus();
        showToast(t('pvpUndoWaiting'));
        return;
      }
      cancelAi();
      if (viewPly <= 0) return;
      const step = (mode === 'solo' && viewPly >= 2 && history[viewPly].state.turn === humanSide) ? 2 : 1;
      viewPly = Math.max(0, viewPly - step);
      selectedSq = -1;
      pendingCapture = null;
      lastEval = null;
      saveLocal();
      renderAll();
    });

    $('redoBtn').addEventListener('click', () => {
      cancelAi();
      if (viewPly >= history.length - 1) return;
      const step = (mode === 'solo' && viewPly + 2 < history.length && history[viewPly].state.turn === humanSide) ? 2 : 1;
      viewPly = Math.min(history.length - 1, viewPly + step);
      selectedSq = -1;
      pendingCapture = null;
      lastEval = null;
      saveLocal();
      renderAll();
    });

    $('swapBtn').addEventListener('click', () => {
      if (mode !== 'solo') return;
      cancelAi();
      humanSide = E.opponent(humanSide);
      saveLocal();
      renderAll();
      const st = history[viewPly].state;
      if (!E.getResult(st, repetitionCountAt(viewPly)).over && st.turn !== humanSide) {
        scheduleAiMove();
      }
    });

    $('evalBtn').addEventListener('click', () => {
      evalOn = !evalOn;
      lastEval = null;
      if (evalOn) runEvaluation();
      else renderAll();
    });

    $('evalProfileSelect').addEventListener('change', (e) => {
      evalProfile = e.target.value;
      if (evalOn) runEvaluation();
    });

    $('resumeAiBtn').addEventListener('click', () => {
      if (viewPly < history.length - 1) history = history.slice(0, viewPly + 1);
      scheduleAiMove();
    });

    $('backToStudyBtn').addEventListener('click', () => {
      if (!returnToStudyBackup) return;
      const bk = returnToStudyBackup;
      returnToStudyBackup = null;
      startStudyItem(bk.item);
      goStudyPly(bk.ply);
    });

    // New Game & Rule Variant Toggles
    $('newGameQuickBtn').addEventListener('click', () => {
      draftSide = humanSide;
      draftRules = E.normalizeRules(rules);
      syncNewGameDialogButtons();
      $('newGameDialog').showModal();
    });
    $('optSideWhite').addEventListener('click', () => { draftSide = 'w'; syncNewGameDialogButtons(); });
    $('optSideBlack').addEventListener('click', () => { draftSide = 'b'; syncNewGameDialogButtons(); });
    $('optFlyOn').addEventListener('click', () => { draftRules = E.normalizeRules({ ...draftRules, flying: true }); syncNewGameDialogButtons(); });
    $('optFlyOff').addEventListener('click', () => { draftRules = E.normalizeRules({ ...draftRules, flying: false }); syncNewGameDialogButtons(); });
    $('optDraw50').addEventListener('click', () => { draftRules = E.normalizeRules({ ...draftRules, drawLimit: 50 }); syncNewGameDialogButtons(); });
    $('optDraw100').addEventListener('click', () => { draftRules = E.normalizeRules({ ...draftRules, drawLimit: 100 }); syncNewGameDialogButtons(); });

    const setFly = (val) => {
      rules = E.normalizeRules({ ...rules, flying: val });
      if (history.length === 1) {
        initialBoard.rules = { ...rules };
        history[0].state.rules = { ...rules };
      }
      saveLocal();
      syncRuleButtons();
      renderStatus();
    };
    const setDraw = (val) => {
      rules = E.normalizeRules({ ...rules, drawLimit: val });
      if (history.length === 1) {
        initialBoard.rules = { ...rules };
        history[0].state.rules = { ...rules };
      }
      saveLocal();
      syncRuleButtons();
      renderStatus();
    };
    $('modeFlyOn').addEventListener('click', () => setFly(true));
    $('modeFlyOff').addEventListener('click', () => setFly(false));
    $('modeDraw50').addEventListener('click', () => setDraw(50));
    $('modeDraw100').addEventListener('click', () => setDraw(100));

    $('newGameBtn').addEventListener('click', () => {
      humanSide = draftSide;
      rules = E.normalizeRules(draftRules);
      $('newGameDialog').close();
      startNewGame(null, mode === 'local' ? 'local' : 'solo');
    });
    $('restartEndgameBtn').addEventListener('click', () => {
      humanSide = draftSide;
      rules = E.normalizeRules(draftRules);
      const restarted = E.cloneState(initialBoard);
      restarted.rules = E.normalizeRules(draftRules);
      $('newGameDialog').close();
      startNewGame(restarted, mode === 'local' ? 'local' : 'solo');
    });

    // Modes Dialog
    $('menuBtn').addEventListener('click', () => {
      syncRuleButtons();
      $('gameDialog').showModal();
    });
    $('soloAiBtn').addEventListener('click', () => {
      $('gameDialog').close();
      startNewGame(null, 'solo');
    });
    $('pvpBtn').addEventListener('click', () => {
      $('gameDialog').close();
      $('pvpLobbyPanel').hidden = (mode === 'online');
      $('pvpActivePanel').hidden = (mode !== 'online');
      if (mode === 'online') syncPvpActivePanel();
      $('pvpDialog').showModal();
    });
    $('pvpRulesBtn').addEventListener('click', () => {
      $('pvpLobbyPanel').hidden = true;
      $('pvpActivePanel').hidden = false;
      syncPvpActivePanel();
      $('pvpDialog').showModal();
    });
    $('studyLibraryBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openStudyDialog();
    });
    $('endgameBtn').addEventListener('click', () => {
      $('gameDialog').close();
      enterSetup();
    });
    $('notationBtn').addEventListener('click', () => {
      $('gameDialog').close();
      $('exportRoomBox').hidden = !(mode === 'online' || mode === 'spectate');
      $('ioDialog').showModal();
    });

    // Setup Bar
    $('setupToolW').addEventListener('click', () => { setupTool = 'w'; updateSetupToolBtns(); });
    $('setupToolB').addEventListener('click', () => { setupTool = 'b'; updateSetupToolBtns(); });
    $('setupToolErase').addEventListener('click', () => { setupTool = 'erase'; updateSetupToolBtns(); });
    $('setupTurnBtn').addEventListener('click', () => {
      setupState.turn = E.opponent(setupState.turn);
      renderAll();
    });
    $('setupFlyBtn').addEventListener('click', () => {
      setupState.rules.flying = !setupState.rules.flying;
      renderAll();
    });
    const syncSetupWHand = (e) => {
      const v = Math.max(0, Math.min(9 - E.popcount(setupState.whiteMask), parseInt(e.target.value, 10) || 0));
      setupState.whiteHand = v;
      if (e.type === 'change') e.target.value = String(v);
      renderAll();
    };
    const syncSetupBHand = (e) => {
      const v = Math.max(0, Math.min(9 - E.popcount(setupState.blackMask), parseInt(e.target.value, 10) || 0));
      setupState.blackHand = v;
      if (e.type === 'change') e.target.value = String(v);
      renderAll();
    };
    $('setupWHand').addEventListener('input', syncSetupWHand);
    $('setupWHand').addEventListener('change', syncSetupWHand);
    $('setupBHand').addEventListener('input', syncSetupBHand);
    $('setupBHand').addEventListener('change', syncSetupBHand);
    $('setupClearBtn').addEventListener('click', () => {
      setupState.whiteMask = 0;
      setupState.blackMask = 0;
      setupState.whiteHand = 0;
      setupState.blackHand = 0;
      $('setupWHand').value = '0';
      $('setupBHand').value = '0';
      renderAll();
    });
    $('setupShareBtn').addEventListener('click', () => {
      const url = buildShareUrl(setupState);
      renderQrInto($('qrBox'), url);
      copyText(url, t('copyEndgameUrl'));
      $('qrDialog').showModal();
    });
    $('setupCancelBtn').addEventListener('click', () => {
      mode = 'solo';
      setupState = null;
      renderAll();
    });
    $('setupStartBtn').addEventListener('click', () => {
      const check = E.validateSetupState(setupState);
      if (!check.ok) {
        showToast(t('setupErr_' + check.error));
        return;
      }
      humanSide = setupState.turn;
      startNewGame(setupState, 'solo');
    });

    // Study Bar
    $('studySearch').addEventListener('input', renderStudyList);
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAuto(); goStudyPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAuto(); goStudyPly(studyPly - 1); });
    $('studyNextBtn').addEventListener('click', () => { stopStudyAuto(); goStudyPly(studyPly + 1); });
    $('studyPlayBtn').addEventListener('click', () => {
      if (studyPlayTimer) { stopStudyAuto(); return; }
      $('studyPlayBtn').setAttribute('aria-pressed', 'true');
      studyPlayTimer = setInterval(() => {
        if (studyPly >= studyMoves.length) { stopStudyAuto(); return; }
        goStudyPly(studyPly + 1);
      }, 950);
    });
    $('studyEvalBtn').addEventListener('click', () => {
      evalOn = !evalOn;
      lastEval = null;
      if (evalOn) runEvaluation();
      else renderAll();
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuessOn = !studyGuessOn;
      $('studyGuessBtn').setAttribute('aria-pressed', studyGuessOn ? 'true' : 'false');
      $('studyStatus').textContent = studyGuessOn ? t('studyGuessPrompt') : '';
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      const snap = E.cloneState(studyStates[studyPly]);
      const bk = { item: studyItem, ply: studyPly };
      humanSide = snap.turn;
      startNewGame(snap, 'solo');
      returnToStudyBackup = bk;
      renderStatus();
    });
    $('studyShareBtn').addEventListener('click', () => {
      const url = buildShareUrl(studyStates[studyPly]);
      renderQrInto($('qrBox'), url);
      copyText(url, t('copyEndgameUrl'));
      $('qrDialog').showModal();
    });
    $('studyListBtn').addEventListener('click', openStudyDialog);
    $('studyExitBtn').addEventListener('click', () => {
      stopStudyAuto();
      mode = 'solo';
      renderAll();
    });

    // IO / Share Dialog
    $('nativeShareBtn').addEventListener('click', handleNativeShare);
    $('showQrBtn').addEventListener('click', () => {
      const url = buildShareUrl(currentState());
      renderQrInto($('qrBox'), url);
      $('qrDialog').showModal();
    });
    $('copyShareUrlBtn').addEventListener('click', () => {
      copyText(buildShareUrl(currentState()), t('copyEndgameUrl'));
    });
    $('copyFenBtn').addEventListener('click', () => {
      copyText(E.toFen(currentState()), t('copyFen'));
    });
    $('copyPgnBtn').addEventListener('click', () => {
      const txt = E.exportNotation(initialBoard, history.slice(1).map(h => h.move));
      copyText(txt, t('copyPgn'));
    });
    $('downloadPgnBtn').addEventListener('click', () => {
      const txt = E.exportNotation(initialBoard, history.slice(1).map(h => h.move));
      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', url);
      a.setAttribute('download', `${CFG.downloadPrefix}-${Date.now()}.txt`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('downloadedToast'));
    });
    $('exportRoomLinkBtn').addEventListener('click', () => {
      copyText(buildShareUrl(null, { room: pvpRoomCode }), t('pvpCopyInvite'));
    });
    $('exportRoomQrBtn').addEventListener('click', () => {
      renderQrInto($('qrBox'), buildShareUrl(null, { room: pvpRoomCode }));
      $('qrDialog').showModal();
    });

    $('importFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { $('importInput').value = String(reader.result || ''); };
      reader.readAsText(file);
    });

    function runImport(target) {
      const parsed = E.importNotation($('importInput').value);
      if (!parsed) {
        $('importStatus').textContent = t('importFailed');
        return;
      }
      $('ioDialog').close();
      if (target === 'setup') {
        enterSetup(parsed.finalState);
      } else if (target === 'study') {
        startStudyItem({
          id: 'imported',
          cat: 'all',
          title: { en: 'Imported Game', 'zh-TW': '匯入棋譜', 'zh-CN': '导入棋谱' },
          note: { en: '', 'zh-TW': '', 'zh-CN': '' },
          fen: E.toFen(parsed.initial),
          rules: parsed.initial.rules,
          moves: parsed.moves
        });
      } else {
        cancelAi();
        stopStudyAuto();
        mode = 'solo';
        initialBoard = E.cloneState(parsed.initial);
        rules = E.normalizeRules(initialBoard.rules);
        history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
        let cur = E.cloneState(initialBoard);
        for (const mv of parsed.moves) {
          cur = E.applyMove(cur, mv);
          history.push({ state: cur, move: mv, notation: E.formatMove(mv) });
        }
        viewPly = history.length - 1;
        humanSide = cur.turn;
        saveLocal();
        renderAll();
      }
    }
    $('applyImportBtn').addEventListener('click', () => runImport('play'));
    $('importToStudyBtn').addEventListener('click', () => runImport('study'));
    $('importToSetupBtn').addEventListener('click', () => runImport('setup'));

    // PvP Dialog Tabs & Actions
    const setPvpTab = (tab) => {
      $('pvpTabCreate').setAttribute('aria-pressed', tab === 'create' ? 'true' : 'false');
      $('pvpTabJoin').setAttribute('aria-pressed', tab === 'join' ? 'true' : 'false');
      $('pvpTabLocal').setAttribute('aria-pressed', tab === 'local' ? 'true' : 'false');
      $('pvpPaneCreate').hidden = (tab !== 'create');
      $('pvpPaneJoin').hidden = (tab !== 'join');
      $('pvpPaneLocal').hidden = (tab !== 'local');
    };
    $('pvpTabCreate').addEventListener('click', () => setPvpTab('create'));
    $('pvpTabJoin').addEventListener('click', () => setPvpTab('join'));
    $('pvpTabLocal').addEventListener('click', () => setPvpTab('local'));

    let createSide = 'w';
    const setCreateSide = (s) => {
      createSide = s;
      $('pvpSideW').setAttribute('aria-pressed', s === 'w' ? 'true' : 'false');
      $('pvpSideB').setAttribute('aria-pressed', s === 'b' ? 'true' : 'false');
      $('pvpSideRand').setAttribute('aria-pressed', s === 'rand' ? 'true' : 'false');
    };
    $('pvpSideW').addEventListener('click', () => setCreateSide('w'));
    $('pvpSideB').addEventListener('click', () => setCreateSide('b'));
    $('pvpSideRand').addEventListener('click', () => setCreateSide('rand'));

    $('pvpUndoConsent').addEventListener('click', () => {
      $('pvpUndoConsent').setAttribute('aria-pressed', 'true');
      $('pvpUndoNone').setAttribute('aria-pressed', 'false');
    });
    $('pvpUndoNone').addEventListener('click', () => {
      $('pvpUndoConsent').setAttribute('aria-pressed', 'false');
      $('pvpUndoNone').setAttribute('aria-pressed', 'true');
    });

    $('pvpCreateBtn').addEventListener('click', () => startHostRoom(createSide));
    $('pvpCopyInviteBtn').addEventListener('click', () => copyText(buildShareUrl(null, { room: pvpRoomCode }), t('pvpCopyInvite')));
    $('pvpActiveCopyBtn').addEventListener('click', () => copyText(buildShareUrl(null, { room: pvpRoomCode }), t('pvpCopyInvite')));
    $('pvpJoinBtn').addEventListener('click', () => joinRoomCode($('pvpJoinInput').value));

    $('pvpStartLocalBtn').addEventListener('click', () => {
      pvpRules = PvP.normalizeRules({ assist: $('pvpLocalAssistSelect').value, flying: rules.flying, drawLimit: rules.drawLimit });
      $('pvpDialog').close();
      startNewGame(null, 'local');
    });

    $('pvpProposeRulesBtn').addEventListener('click', () => {
      if (!pvpSession) return;
      const nextR = PvP.normalizeRules({
        ...pvpRules,
        undo: $('pvpMidUndo').value,
        assist: $('pvpMidAssist').value
      });
      pvpSession.send({ t: 'req-rules', matchId: pvpGuard.getMatchId(), rules: nextR });
      showToast(t('pvpProposeRules'));
    });

    $('pvpActiveDrawBtn').addEventListener('click', () => {
      if (pvpSession) pvpSession.send({ t: 'req-draw', matchId: pvpGuard.getMatchId() });
      $('pvpDialog').close();
    });
    $('pvpActiveRematchBtn').addEventListener('click', () => {
      if (!pvpSession) return;
      const mid = 'm' + Date.now();
      pvpGuard.reset(mid);
      pvpSession.send({ t: 'rematch-ok', matchId: mid });
      pvpEndedMsg = '';
      initialBoard = E.initialState(rules);
      history = [{ state: E.cloneState(initialBoard), move: null, notation: '' }];
      viewPly = 0;
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpActiveResignBtn').addEventListener('click', () => {
      if (pvpSession) pvpSession.send({ t: 'resign', matchId: pvpGuard.getMatchId(), side: pvpMySide });
      pvpEndedMsg = t('pvpResigned', { side: sideName(pvpMySide) });
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpLeaveBtn').addEventListener('click', () => {
      $('pvpDialog').close();
      startNewGame(null, 'solo');
    });

    $('pvpAcceptBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      if (!pvpPendingReq || !pvpSession) return;
      const req = pvpPendingReq;
      pvpPendingReq = null;
      if (req.kind === 'undo') {
        pvpSession.send({ t: 'ack-undo', matchId: pvpGuard.getMatchId() });
        if (viewPly > 0) {
          history.pop();
          viewPly = history.length - 1;
          pvpGuard.rollbackSeq(pvpGuard.getLastSeq() - 1);
          renderAll();
        }
      } else if (req.kind === 'draw') {
        pvpSession.send({ t: 'ack-draw', matchId: pvpGuard.getMatchId() });
        pvpEndedMsg = t('pvpDrawAgreed');
        renderAll();
      } else if (req.kind === 'rules') {
        pvpRules = PvP.normalizeRules(req.payload);
        pvpSession.send({ t: 'ack-rules', matchId: pvpGuard.getMatchId(), rules: pvpRules });
        if ($('pvpDialog').open) $('pvpDialog').close();
        renderAll();
      }
    });
    $('pvpDeclineBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      if (pvpPendingReq && pvpPendingReq.kind === 'undo' && pvpSession) {
        pvpSession.send({ t: 'decline-undo', matchId: pvpGuard.getMatchId() });
      }
      pvpPendingReq = null;
    });

    $('copyFallbackClose').addEventListener('click', () => { $('copyFallbackRow').hidden = true; });

    // URL Confirm Dialog
    $('urlKeepBtn').addEventListener('click', () => { pendingUrlImport = null; $('urlConfirmDialog').close(); });
    $('urlEditBtn').addEventListener('click', () => {
      const st = pendingUrlImport;
      pendingUrlImport = null;
      $('urlConfirmDialog').close();
      if (st) enterSetup(st);
    });
    $('urlApplyBtn').addEventListener('click', () => {
      const st = pendingUrlImport;
      pendingUrlImport = null;
      $('urlConfirmDialog').close();
      if (st) {
        humanSide = st.turn;
        startNewGame(st, 'solo');
      }
    });

    // Global error escape hatch buttons
    $('errorReloadBtn').addEventListener('click', () => { window.history.go(0); });
    $('errorResetBtn').addEventListener('click', () => {
      storageRemove(STORAGE_KEY);
      storageRemove(LANG_KEY);
      storageRemove(SOUND_KEY);
      window.history.go(0);
    });
    $('errorDismissBtn').addEventListener('click', () => {
      $('errorEscape').hidden = true;
    });

    // Backdrop click closes dialogs safely
    for (const dlg of document.querySelectorAll('dialog')) {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    }

    // Unified keyboard shortcut: '?' opens Help (Esc closes dialog natively; Ctrl/Cmd+S in download.js)
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
      if (e.key === '?' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        $('helpDialog').showModal();
      }
    });
  }

  function handleUrlParams() {
    const qs = new URLSearchParams(location.search);
    const room = qs.get('room');
    if (room && PvP.sanitizeRoomCode(room).length >= 4) {
      $('pvpJoinInput').value = PvP.sanitizeRoomCode(room);
      $('pvpDialog').showModal();
      joinRoomCode(room);
      return;
    }

    if (location.hash && location.hash.length > 1) {
      const hs = new URLSearchParams(location.hash.slice(1));
      const lv = Number(hs.get('level'));
      if (lv >= 1 && lv <= 6) { level = lv; $('levelSelect').value = String(lv); }
      const fen = hs.get('fen');
      if (fen) {
        const parsed = E.fromFen(fen);
        if (parsed) {
          if (history.length > 1) {
            pendingUrlImport = parsed;
            $('urlConfirmSummary').textContent = t('urlConfirmBody');
            $('urlConfirmDialog').showModal();
          } else {
            humanSide = parsed.turn;
            startNewGame(parsed, 'solo');
          }
        }
      }
    }
  }

  // Global error escape hatch
  window.addEventListener('error', (e) => {
    const msg = e && e.message ? String(e.message) : '';
    if (/ResizeObserver loop/i.test(msg)) return;
    showErrorEscape();
  });
  window.addEventListener('unhandledrejection', () => {
    showErrorEscape();
  });

  // Expose safe update guard for site.js
  window.__nmmCanUpdate = () => mode !== 'online' && mode !== 'spectate' && viewPly === 0 && !aiBusy;

  // Boot
  loadLocal();
  wireEvents();
  applyTranslations();
  handleUrlParams();
  if (mode === 'solo' && !pendingUrlImport && viewPly === history.length - 1) {
    const st = history[viewPly].state;
    const res = E.getResult(st, repetitionCountAt(viewPly));
    if (!res.over && st.turn !== humanSide) {
      scheduleAiMove();
    }
  }
})();
