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
  const THEME_KEY = 'nmm:theme';
  const MISTAKES_KEY = 'nmm:mistakes:v1';
  const SCHEMA_VERSION = 1;

  // R163 Calibrated eye-care presets
  const THEME_PRESETS = {
    warm: {
      bg: '#f4f1e8', surface: '#fbf9f3', surfaceAlt: '#ece6d8', btn: '#fbf9f3', btnHover: '#ece6d8',
      ink: '#2c2a26', muted: '#59544b', accent: '#38574a', accentSoft: '#e3ece7', accentInk: '#1f392e',
      accentBorder: '#9cb9ab', accentOn: '#ffffff', danger: '#b52b27', dangerSoft: '#fae8e7', dangerBorder: '#e4b5b3',
      line: '#d8d0be', inputBg: '#ffffff', boardBg: '#e7d9bc', boardBorder: '#c3ad85', boardFilter: 'none',
      bannerBg: '#fff5e5', bannerBorder: '#e4c48a', bannerInk: '#3a2b12', labelKey: 'themeWarm'
    },
    parchment: {
      bg: '#dfd9cb', surface: '#e8e2d5', surfaceAlt: '#d6cebd', btn: '#ede7da', btnHover: '#dad2c2',
      ink: '#26221c', muted: '#524b40', accent: '#315243', accentSoft: '#d5e2d8', accentInk: '#1a3327',
      accentBorder: '#8da997', accentOn: '#ffffff', danger: '#a62622', dangerSoft: '#f2dedd', dangerBorder: '#d6a4a2',
      line: '#c2b9a5', inputBg: '#f3efe6', boardBg: '#e1d3b5', boardBorder: '#b7a178', boardFilter: 'brightness(0.97)',
      bannerBg: '#efe4cf', bannerBorder: '#c9ad76', bannerInk: '#36270e', labelKey: 'themeParchment'
    },
    sage: {
      bg: '#d3dfd4', surface: '#dfe9e0', surfaceAlt: '#c5d5c7', btn: '#e4eee5', btnHover: '#ccdbce',
      ink: '#1c261f', muted: '#435247', accent: '#25523d', accentSoft: '#c6dac9', accentInk: '#143324',
      accentBorder: '#7fa48a', accentOn: '#ffffff', danger: '#9e2623', dangerSoft: '#eddcd9', dangerBorder: '#cfa09c',
      line: '#b0c4b3', inputBg: '#edf4ee', boardBg: '#e3d6ba', boardBorder: '#b8a57e', boardFilter: 'brightness(0.96)',
      bannerBg: '#e7e2cd', bannerBorder: '#bca971', bannerInk: '#33290e', labelKey: 'themeSage'
    },
    slate: {
      bg: '#d4dce3', surface: '#e0e7ed', surfaceAlt: '#c6d1db', btn: '#e6ecf1', btnHover: '#ccd6e0',
      ink: '#1b232a', muted: '#45515c', accent: '#284c66', accentSoft: '#c8d9e6', accentInk: '#152e40',
      accentBorder: '#83a2b8', accentOn: '#ffffff', danger: '#9e2727', dangerSoft: '#eedddd', dangerBorder: '#cfa0a0',
      line: '#b2bfcc', inputBg: '#eff3f7', boardBg: '#e4d7bc', boardBorder: '#b7a582', boardFilter: 'brightness(0.96)',
      bannerBg: '#eae4d4', bannerBorder: '#bfa977', bannerInk: '#342912', labelKey: 'themeSlate'
    },
    walnut: {
      bg: '#231f1b', surface: '#2e2923', surfaceAlt: '#3b342c', btn: '#38312a', btnHover: '#473e35',
      ink: '#f3ece0', muted: '#c7bba8', accent: '#7fb399', accentSoft: '#293e34', accentInk: '#d8f0e3',
      accentBorder: '#4e7562', accentOn: '#102018', danger: '#ff9b95', dangerSoft: '#4a2625', dangerBorder: '#8f4c49',
      line: '#4f463b', inputBg: '#1e1a16', boardBg: '#dfcfa9', boardBorder: '#8d754e', boardFilter: 'brightness(0.93)',
      bannerBg: '#41341f', bannerBorder: '#8b6d39', bannerInk: '#f7e5c2', labelKey: 'themeWalnut'
    },
    charcoal: {
      bg: '#161918', surface: '#202523', surfaceAlt: '#2c3330', btn: '#29302d', btnHover: '#37403c',
      ink: '#eef1ed', muted: '#b6bfb9', accent: '#80baa0', accentSoft: '#1f362d', accentInk: '#daf2e6',
      accentBorder: '#4a7562', accentOn: '#0f1f18', danger: '#ff9c97', dangerSoft: '#452424', dangerBorder: '#8a4a49',
      line: '#3d4642', inputBg: '#141716', boardBg: '#ded0ad', boardBorder: '#7c6b4d', boardFilter: 'brightness(0.92)',
      bannerBg: '#3a301d', bannerBorder: '#826939', bannerInk: '#f6e4c1', labelKey: 'themeCharcoal'
    }
  };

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
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => {
    if (!audioCtx || audioCtx.state === 'closed') return;
    audioCtx.close().catch(() => {});
    audioCtx = null;
  });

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
  let evalWorking = false;
  let evalTimer = null;

  // Theme state (R163)
  let themePref = 'warm';

  // Review & Mistakes state
  let reviewRunning = false;
  let reviewToken = 0;

  // Setup mode state
  let setupState = null;
  let setupTool = 'w'; // 'w' | 'b' | 'erase'

  // Study / Guess / Challenge state
  let studyItem = null;
  let studyStates = [];
  let studyMoves = [];
  let studyPly = 0;
  let studyPlayTimer = null;
  let studyGuessOn = false;
  let evalBeforeGuess = false;
  let studyCat = 'all';
  let returnToStudyBackup = null;
  let challengeHidden = false;
  let guessHintLevel = 0;
  let guessAttempted = new Set();
  let guessCorrectCount = 0;
  let guessTotalCount = 0;

  // Pointer drag state (touch offset -30px)
  let dragState = null; // { pointerId, fromSq, x, y, moved }
  let suppressClickUntil = 0;

  // Two-step 3s confirm state (R099)
  const confirmMap = new WeakMap();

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
    let s = pack[key] ?? messages.en[key] ?? '';
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        s = s.replaceAll('{' + k + '}', String(v));
      }
    }
    return s;
  }

  // Color helpers for R163 custom theme luminance derivation
  function parseHex(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function mixHex(a, b, ratio) {
    const ra = parseHex(a), rb = parseHex(b);
    if (!ra || !rb) return a;
    return rgbToHex(
      ra[0] + (rb[0] - ra[0]) * ratio,
      ra[1] + (rb[1] - ra[1]) * ratio,
      ra[2] + (rb[2] - ra[2]) * ratio
    );
  }
  function relLum(hex) {
    const rgb = parseHex(hex) || [244, 241, 232];
    const lin = rgb.map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }
  function contrastRatio(hexA, hexB) {
    const l1 = relLum(hexA), l2 = relLum(hexB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function deriveCustomTheme(hex) {
    const clean = parseHex(hex) ? ('#' + hex.replace('#', '').toLowerCase()) : '#f4f1e8';
    const isDark = relLum(clean) < 0.36;
    const ink = isDark
      ? (contrastRatio('#f2f0ea', clean) >= 7 ? '#f2f0ea' : '#ffffff')
      : (contrastRatio('#1e1d1a', clean) >= 7 ? '#1e1d1a' : '#000000');
    return {
      bg: clean,
      surface: isDark ? mixHex(clean, '#ffffff', 0.07) : mixHex(clean, '#ffffff', 0.42),
      surfaceAlt: isDark ? mixHex(clean, '#ffffff', 0.14) : mixHex(clean, '#000000', 0.07),
      btn: isDark ? mixHex(clean, '#ffffff', 0.11) : mixHex(clean, '#ffffff', 0.56),
      btnHover: isDark ? mixHex(clean, '#ffffff', 0.18) : mixHex(clean, '#000000', 0.09),
      ink,
      muted: isDark ? mixHex(ink, clean, 0.28) : mixHex(ink, clean, 0.26),
      accent: isDark ? '#80baa0' : '#2f5242',
      accentSoft: isDark ? mixHex(clean, '#80baa0', 0.22) : mixHex(clean, '#2f5242', 0.14),
      accentInk: isDark ? '#dff3e9' : '#183025',
      accentBorder: isDark ? '#54826d' : '#7b9f8d',
      accentOn: isDark ? '#0e1d16' : '#ffffff',
      danger: isDark ? '#ff9c97' : '#a62622',
      dangerSoft: isDark ? mixHex(clean, '#b52b27', 0.3) : mixHex('#ffffff', '#b52b27', 0.12),
      dangerBorder: isDark ? '#8f4c49' : '#d6a4a2',
      line: isDark ? mixHex(clean, '#ffffff', 0.22) : mixHex(clean, '#000000', 0.16),
      inputBg: isDark ? mixHex(clean, '#000000', 0.22) : mixHex(clean, '#ffffff', 0.78),
      boardBg: isDark ? '#ded0ad' : '#e7d9bc',
      boardBorder: isDark ? '#7c6b4d' : '#c3ad85',
      boardFilter: isDark ? 'brightness(0.93)' : 'none',
      bannerBg: isDark ? mixHex(clean, '#a97b2f', 0.28) : '#f6ebd4',
      bannerBorder: isDark ? '#8b6d39' : '#d4b473',
      bannerInk: isDark ? '#f7e6c4' : '#35260d'
    };
  }
  function applyTheme(pref) {
    const p = pref || 'warm';
    themePref = (THEME_PRESETS[p] || p.startsWith('custom:')) ? p : 'warm';
    const isCustom = themePref.startsWith('custom:');
    const tokens = isCustom ? deriveCustomTheme(themePref.slice(7)) : THEME_PRESETS[themePref];
    const root = document.documentElement.style;
    root.setProperty('--bg', tokens.bg);
    root.setProperty('--surface', tokens.surface);
    root.setProperty('--surface-alt', tokens.surfaceAlt);
    root.setProperty('--btn', tokens.btn);
    root.setProperty('--btn-hover', tokens.btnHover);
    root.setProperty('--ink', tokens.ink);
    root.setProperty('--muted', tokens.muted);
    root.setProperty('--accent', tokens.accent);
    root.setProperty('--accent-soft', tokens.accentSoft);
    root.setProperty('--accent-ink', tokens.accentInk);
    root.setProperty('--accent-border', tokens.accentBorder);
    root.setProperty('--accent-on', tokens.accentOn);
    root.setProperty('--danger', tokens.danger);
    root.setProperty('--danger-soft', tokens.dangerSoft);
    root.setProperty('--danger-border', tokens.dangerBorder);
    root.setProperty('--line', tokens.line);
    root.setProperty('--border', tokens.line);
    root.setProperty('--input-bg', tokens.inputBg);
    root.setProperty('--board-bg', tokens.boardBg);
    root.setProperty('--board-border', tokens.boardBorder);
    root.setProperty('--board-filter', tokens.boardFilter);
    root.setProperty('--banner-bg', tokens.bannerBg);
    root.setProperty('--banner-border', tokens.bannerBorder);
    root.setProperty('--banner-ink', tokens.bannerInk);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', tokens.bg);

    const swatches = document.querySelectorAll('.theme-swatch');
    for (const sw of swatches) {
      const k = sw.getAttribute('data-theme');
      sw.setAttribute('aria-checked', (!isCustom && k === themePref) ? 'true' : 'false');
    }
    const picker = $('customThemeColor');
    if (picker) picker.value = isCustom ? themePref.slice(7) : tokens.bg;
    const lbl = $('themeCurrentLabel');
    if (lbl) lbl.textContent = isCustom ? themePref.slice(7) : (t(tokens.labelKey) + ' ' + tokens.bg);
  }

  // R099 Two-step 3-second confirmation guard
  function resetConfirm(btn) {
    const rec = confirmMap.get(btn);
    if (!rec) return;
    if (rec.timer) clearTimeout(rec.timer);
    btn.classList.remove('confirm-armed');
    if (rec.labelEl) rec.labelEl.textContent = rec.origText;
    else btn.textContent = rec.origText;
    confirmMap.delete(btn);
  }
  function armConfirm(btn, promptKey, action) {
    if (confirmMap.has(btn)) {
      resetConfirm(btn);
      action();
      return;
    }
    const labelEl = btn.querySelector('.btn-label');
    const origText = labelEl ? labelEl.textContent : btn.textContent;
    const prompt = t(promptKey);
    if (labelEl) labelEl.textContent = prompt;
    else btn.textContent = prompt;
    btn.classList.add('confirm-armed');
    const timer = setTimeout(() => resetConfirm(btn), 3000);
    confirmMap.set(btn, { timer, origText, labelEl });
    showToast(prompt);
  }
  function isGameInProgress() {
    if (mode === 'setup' || mode === 'study' || mode === 'spectate') return false;
    if (pvpEndedMsg || history.length <= 1) return false;
    const st = history[viewPly].state;
    return !E.getResult(st, repetitionCountAt(viewPly)).over;
  }

  // Mistakes notebook storage
  function loadMistakes() {
    try {
      const raw = storageGet(MISTAKES_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(x => x && typeof x.fen === 'string' && typeof x.best === 'string') : [];
    } catch { return []; }
  }
  function saveMistake(stateObj, bestMoveStr, source) {
    const fen = E.toFen(stateObj);
    const list = loadMistakes().filter(x => x.fen !== fen);
    list.unshift({ fen, best: bestMoveStr, source: source || 'guess', at: Date.now() });
    if (list.length > 50) list.length = 50;
    storageSet(MISTAKES_KEY, JSON.stringify(list));
  }

  // Challenge link encoder (obfuscates solution move so friends aren't spoiled)
  function encodeChallenge(stateObj, bestMoveStr) {
    const payload = { f: E.toFen(stateObj), m: bestMoveStr };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ^ 0x5a);
    return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  }
  function decodeChallenge(token) {
    try {
      let b64 = String(token).replaceAll('-', '+').replaceAll('_', '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ 0x5a;
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      if (!obj || typeof obj.f !== 'string' || typeof obj.m !== 'string') return null;
      const st = E.fromFen(obj.f);
      const mv = E.parseMove(obj.m);
      if (!st || !mv || !E.isLegalMove(st, mv)) return null;
      return { state: st, move: mv, notation: E.formatMove(mv) };
    } catch { return null; }
  }
  function buildChallengeUrl(stateObj, bestMoveStr) {
    const base = buildCleanAppUrl();
    return base + '#challenge=' + encodeURIComponent(encodeChallenge(stateObj, bestMoveStr));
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
      const rawTheme = storageGet(THEME_KEY);
      if (rawTheme && (THEME_PRESETS[rawTheme] || /^custom:#[0-9a-f]{6}$/i.test(rawTheme))) themePref = rawTheme;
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

    for (const sw of document.querySelectorAll('.theme-swatch')) {
      const k = sw.getAttribute('data-theme');
      const preset = THEME_PRESETS[k];
      if (preset) {
        const name = t(preset.labelKey);
        sw.setAttribute('aria-label', name);
        sw.title = name;
      }
    }
    applyTheme(themePref);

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

    // Eval overlays (arrows/rings for top moves — hidden in Guess Mode to prevent spoilers)
    if (evalOn && !studyGuessOn && lastEval && lastEval.topMoves && !pendingCapture && !isSetup) {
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
      hit.addEventListener('click', () => {
        if (Date.now() < suppressClickUntil) return;
        handleSquareClick(sq);
      });
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleSquareClick(sq);
        }
      });
      svg.appendChild(hit);
    }

    // Floating dragged stone ghost offset 30px above finger
    if (dragState && dragState.moved) {
      const ghost = svgEl('circle', {
        cx: dragState.x, cy: dragState.y - 30, r: 21,
        fill: st.turn === 'w' ? '#fffdf8' : '#2c2a26',
        stroke: '#38574a', 'stroke-width': 3.5, 'pointer-events': 'none', opacity: 0.92
      });
      ghost.setAttribute('id', 'dragGhost');
      svg.appendChild(ghost);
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
    $('reviewBtn').hidden = !(mode !== 'setup' && mode !== 'study' && res.over && history.length >= 4 && !reviewRunning);
    $('ioChallengeBtn').hidden = !(mode === 'study' && studyPly < studyMoves.length);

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
    $('studyEvalBtn').disabled = studyGuessOn;
    $('studyEvalBtn').setAttribute('aria-pressed', (evalOn && !studyGuessOn) ? 'true' : 'false');
    const showEvalProfile = evalOn && !studyGuessOn && evalAllowed && mode !== 'online' && mode !== 'spectate';
    $('evalProfileSelect').hidden = !showEvalProfile;

    // Evaluation bar (fixed 12px/4px slot, 0px layout shift)
    const evalBar = $('evalBar');
    const evalFill = $('evalBarFill');
    if (evalOn && !studyGuessOn && lastEval) {
      evalBar.classList.remove('eval-bar-hidden');
      const whiteWin = st.turn === 'w' ? lastEval.objectiveWinProb : (1 - lastEval.objectiveWinProb);
      const pctW = Math.max(2, Math.min(98, Math.round(whiteWin * 100)));
      evalFill.style.setProperty('--eval-pct', pctW + '%');
      evalBar.title = `${t('sideWhite')} ${pctW}% / ${t('sideBlack')} ${100 - pctW}%`;
    } else if (evalOn && !studyGuessOn && evalWorking) {
      evalBar.classList.remove('eval-bar-hidden');
    } else {
      evalBar.classList.add('eval-bar-hidden');
    }

    // Eval summary box
    const evBox = $('evalSummary');
    const evText = $('evalSummaryText');
    const evPulse = $('evalPulse');
    if (evalOn && !studyGuessOn && lastEval && !evalWorking) {
      evBox.hidden = false;
      evPulse.hidden = true;
      const topStr = lastEval.topMoves.map(m => m.notation).join(', ');
      if (lastEval.mate) {
        evText.textContent = lastEval.mate.kind === 'win'
          ? t('evalMateWin', { n: lastEval.mate.moves, best: topStr })
          : t('evalMateLoss', { n: lastEval.mate.moves, best: topStr });
      } else {
        const pct = Math.round(lastEval.winProb * 100);
        const ctx = (mode === 'solo' && level < 6) ? t('evalVsOpp', { lv: level }) : t('evalObjective');
        evText.textContent = t('evalLine', { side: sideName(st.turn), pct, ctx, best: topStr });
      }
    } else if (evalOn && !studyGuessOn) {
      evBox.hidden = false;
      evPulse.hidden = false;
      evText.textContent = t('evalWorking');
    } else {
      evBox.hidden = true;
      evPulse.hidden = true;
    }

    // Study hint / reveal visibility
    const showGuessTools = mode === 'study' && studyGuessOn && studyPly < studyMoves.length;
    $('studyHintBtn').hidden = !showGuessTools;
    $('studyRevealBtn').hidden = !showGuessTools;
    $('studyMoves').hidden = (mode === 'study' && challengeHidden);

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
    const timer = aiTimer = setTimeout(() => {
      if (aiTimer !== timer || mode !== 'solo' || history[viewPly].state !== st || st.turn === humanSide) return;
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
    if (studyGuessOn && mode === 'study') return;
    if (evalTimer) { clearTimeout(evalTimer); evalTimer = null; }
    const st = currentState();
    const res = E.getResult(st, mode === 'study' ? 1 : repetitionCountAt(viewPly));
    if (res.over) { lastEval = null; evalWorking = false; renderAll(); return; }
    evalWorking = true;
    renderStatus();
    evalTimer = setTimeout(() => {
      evalTimer = null;
      if (!evalOn || (mode === 'study' && studyGuessOn)) { evalWorking = false; renderStatus(); return; }
      const oppLv = mode === 'solo' ? level : 6;
      const evalOpts = mode === 'online'
        ? { ...PvP.assistCapToEvalOptions(pvpRules.assistCap), opponentLevel: 6 }
        : { profile: evalProfile, opponentLevel: oppLv };
      lastEval = AI.evaluate(st, { ...evalOpts, historyKeys: mode === 'study' ? [] : historyHashKeys(viewPly) });
      evalWorking = false;
      renderAll();
    }, 20);
  }

  // Post-game review: scan moves asynchronously for top 3 blunders
  function startPostGameReview() {
    if (reviewRunning || history.length < 4) return;
    reviewRunning = true;
    const myToken = ++reviewToken;
    const panel = $('reviewPanel');
    const progWrap = $('reviewProgressWrap');
    const progBar = $('reviewProgressBar');
    const status = $('reviewStatus');
    const chart = $('reviewChart');
    const list = $('reviewList');
    panel.hidden = false;
    progWrap.hidden = false;
    progBar.style.width = '0%';
    chart.hidden = true;
    list.textContent = '';
    $('reviewBtn').hidden = true;

    const total = history.length - 1;
    const whiteProbs = new Array(history.length).fill(0.5);
    const drops = [];
    let idx = 0;

    function step() {
      if (myToken !== reviewToken) return;
      if (idx < history.length) {
        status.textContent = t('reviewScanning', { cur: idx + 1, total: history.length });
        progBar.style.width = Math.round(((idx + 1) / history.length) * 100) + '%';
        const st = history[idx].state;
        const r = E.getResult(st, repetitionCountAt(idx));
        if (r.over) {
          whiteProbs[idx] = r.winner === 'w' ? 1 : (r.winner === 'b' ? 0 : 0.5);
        } else {
          const ev = AI.evaluate(st, { maxDepth: 6, maxNodes: 8500, timeMs: 180, opponentLevel: 6 });
          whiteProbs[idx] = st.turn === 'w' ? ev.objectiveWinProb : (1 - ev.objectiveWinProb);
        }
        if (idx >= 1) {
          const prevTurn = history[idx - 1].state.turn;
          const beforeMover = prevTurn === 'w' ? whiteProbs[idx - 1] : (1 - whiteProbs[idx - 1]);
          const afterMover = prevTurn === 'w' ? whiteProbs[idx] : (1 - whiteProbs[idx]);
          const drop = beforeMover - afterMover;
          if (drop >= 0.08 && (mode !== 'solo' || prevTurn === humanSide)) {
            drops.push({ ply: idx - 1, move: history[idx].notation, from: Math.round(beforeMover * 100), to: Math.round(afterMover * 100), drop });
            if (drop >= 0.14) {
              const bestCheck = AI.evaluate(history[idx - 1].state, { maxDepth: 6, maxNodes: 9000, timeMs: 180, opponentLevel: 6 });
              if (bestCheck.topMoves && bestCheck.topMoves[0]) {
                saveMistake(history[idx - 1].state, bestCheck.topMoves[0].notation, 'review');
              }
            }
          }
        }
        idx++;
        setTimeout(step, 16);
        return;
      }

      reviewRunning = false;
      progWrap.hidden = true;
      chart.textContent = '';
      chart.appendChild(svgEl('line', { x1: 0, y1: 32, x2: 280, y2: 32, stroke: '#888', 'stroke-opacity': 0.35, 'stroke-dasharray': '4 3' }));
      const pts = whiteProbs.map((p, i) => {
        const x = total > 0 ? (i / total) * 280 : 140;
        const y = 58 - p * 52;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      chart.appendChild(svgEl('polyline', {
        fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.2, points: pts, 'stroke-linejoin': 'round'
      }));
      chart.hidden = false;

      drops.sort((a, b) => b.drop - a.drop);
      const top3 = drops.slice(0, 3);
      if (!top3.length) {
        status.textContent = t('reviewNoBlunders');
      } else {
        status.textContent = t('reviewSummary', { n: top3.length });
        for (const d of top3) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'review-item';
          const lbl = document.createElement('span');
          lbl.textContent = t('reviewMoveDrop', { ply: d.ply + 1, move: d.move, from: d.from, to: d.to });
          const badge = document.createElement('span');
          badge.className = 'review-drop';
          badge.textContent = `-${Math.round(d.drop * 100)}%`;
          btn.append(lbl, badge);
          btn.addEventListener('click', () => {
            viewPly = d.ply;
            evalOn = true;
            selectedSq = -1;
            pendingCapture = null;
            lastEval = null;
            renderAll();
            runEvaluation();
          });
          list.appendChild(btn);
        }
      }
      renderStatus();
    }
    setTimeout(step, 16);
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
    const map = { all: 'studyCatAll', openings: 'studyCatOpenings', tactics: 'studyCatTactics', endgames: 'studyCatEndgames', mistakes: 'studyCatMistakes' };
    for (const cat of [...C.CATEGORIES, 'mistakes']) {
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
    const mBar = $('studyMistakeBar');
    list.textContent = '';
    if (studyCat === 'mistakes') {
      const mistakes = loadMistakes();
      mBar.hidden = false;
      $('studyMistakeCount').textContent = t('mistakeCountLabel', { n: mistakes.length });
      $('clearMistakesBtn').disabled = mistakes.length === 0;
      if (!mistakes.length) {
        const emp = document.createElement('p');
        emp.className = 'muted';
        emp.textContent = t('mistakesEmpty');
        list.appendChild(emp);
        return;
      }
      for (const m of mistakes) {
        const st = E.fromFen(m.fen);
        if (!st) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-item';
        const strong = document.createElement('strong');
        strong.textContent = `${t('studyCatMistakes')} · ${m.source}`;
        const sp = document.createElement('span');
        sp.textContent = m.fen;
        btn.append(strong, sp);
        btn.addEventListener('click', () => {
          $('studyDialog').close();
          startStudyItem({
            id: 'mistake-' + m.at,
            cat: 'mistakes',
            title: { en: t('studyCatMistakes'), 'zh-TW': t('studyCatMistakes'), 'zh-CN': t('studyCatMistakes') },
            note: { en: '', 'zh-TW': '', 'zh-CN': '' },
            fen: m.fen,
            rules: st.rules,
            moves: [m.best]
          });
          studyGuessOn = true;
          challengeHidden = true;
          $('studyGuessBtn').setAttribute('aria-pressed', 'true');
          $('studyStatus').textContent = t('studyChallengeLoaded');
          renderAll();
        });
        list.appendChild(btn);
      }
      return;
    }
    mBar.hidden = true;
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
    challengeHidden = false;
    guessHintLevel = 0;
    guessAttempted = new Set();
    guessCorrectCount = 0;
    guessTotalCount = 0;
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    $('studyTitle').textContent = customTitle || C.getTitle(item, lang);
    const note = C.getNote(item, lang);
    $('studyNote').textContent = studyGuessOn && studyPly < studyMoves.length ? '' : note;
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
      btn.textContent = `${i + 1}. ${studyGuessOn && i >= studyPly ? '?' : E.formatMove(studyMoves[i])}`;
      btn.addEventListener('click', () => goStudyPly(i + 1));
      box.appendChild(btn);
    }
  }

  function goStudyPly(p) {
    studyPly = Math.max(0, Math.min(studyMoves.length, p));
    selectedSq = -1;
    pendingCapture = null;
    lastEval = null;
    guessHintLevel = 0;
    renderStudyMoves();
    renderAll();
    if (evalOn && !studyGuessOn) runEvaluation();
  }

  function formatGuessStatus(baseMsg) {
    if (guessTotalCount <= 0) return baseMsg;
    return `${baseMsg} · ${t('studyGuessStats', { ok: guessCorrectCount, total: guessTotalCount })}`;
  }

  function evaluateGuessMove(st, candidateMove, expectedMove) {
    if (candidateMove.from === expectedMove.from &&
        candidateMove.to === expectedMove.to &&
        candidateMove.capture === expectedMove.capture) {
      return { ok: true, kind: 'exact', diffPct: 0 };
    }
    if (!E.isLegalMove(st, candidateMove)) return { ok: false, kind: 'illegal' };
    const afterBook = E.applyMove(st, expectedMove);
    const afterCand = E.applyMove(st, candidateMove);
    const evBook = AI.evaluate(afterBook, { maxDepth: 6, maxNodes: 8000, timeMs: 160, opponentLevel: 6 });
    const evCand = AI.evaluate(afterCand, { maxDepth: 6, maxNodes: 8000, timeMs: 160, opponentLevel: 6 });
    const pBook = 1 - evBook.objectiveWinProb;
    const pCand = 1 - evCand.objectiveWinProb;
    const diff = pBook - pCand;
    if (diff <= 0.03) return { ok: true, kind: 'good', diffPct: Math.max(0, Math.round(diff * 100)) };
    return { ok: false, kind: 'wrong', diffPct: Math.round(diff * 100) };
  }

  function submitStudyGuess(candidateMove) {
    const st = studyStates[studyPly];
    const expected = studyMoves[studyPly];
    const isFirst = !guessAttempted.has(studyPly);
    const res = evaluateGuessMove(st, candidateMove, expected);
    if (isFirst) {
      guessAttempted.add(studyPly);
      guessTotalCount++;
      if (res.ok) guessCorrectCount++;
    }
    if (res.ok) {
      const wasChallenge = challengeHidden;
      challengeHidden = false;
      const msg = res.kind === 'exact'
        ? t('studyGuessCorrect', { move: E.formatMove(expected) })
        : t('studyGuessGood', { move: E.formatMove(expected), diff: res.diffPct });
      $('studyStatus').textContent = formatGuessStatus(msg);
      goStudyPly(studyPly + 1);
      if (wasChallenge && studyPly >= studyMoves.length) {
        showToast(t('studyChallengeSolved', { move: E.formatMove(expected) }));
      }
    } else {
      saveMistake(st, E.formatMove(expected), 'guess');
      $('studyStatus').textContent = formatGuessStatus(t('studyGuessWrong', { move: guessHintLevel >= 1 ? E.formatMove(expected) : '?' }));
      renderStatus();
    }
  }

  function handleStudyGuessClick(sq) {
    if (studyPly >= studyMoves.length) return;
    const st = studyStates[studyPly];

    if (pendingCapture) {
      const caps = E.getCapturableSquares(st);
      if (caps.includes(sq)) {
        const mv = { from: pendingCapture.from, to: pendingCapture.to, capture: sq };
        pendingCapture = null;
        submitStudyGuess(mv);
      } else {
        pendingCapture = null;
        renderAll();
      }
      return;
    }

    const phase = E.getPhase(st);
    if (phase === 'place') {
      if ((st.whiteMask | st.blackMask) & (1 << sq)) return;
      if (E.formsMillAfter(st, -1, sq) && E.getCapturableSquares(st).length > 0) {
        pendingCapture = { from: -1, to: sq };
        renderAll();
      } else {
        submitStudyGuess({ from: -1, to: sq, capture: -1 });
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
      const legal = E.generateMoves(st).filter(m => m.from === selectedSq && m.to === sq);
      if (!legal.length) return;
      if (legal[0].capture >= 0) {
        pendingCapture = { from: selectedSq, to: sq };
        renderAll();
      } else {
        submitStudyGuess({ from: selectedSq, to: sq, capture: -1 });
      }
    }
  }

  // New game & Mode switching
  function startNewGame(customInitial = null, newMode = 'solo') {
    cancelAi();
    stopStudyAuto();
    reviewToken++;
    reviewRunning = false;
    $('reviewPanel').hidden = true;
    closePvpSession();
    mode = newMode;
    pvpEndedMsg = '';
    returnToStudyBackup = null;
    challengeHidden = false;
    studyGuessOn = false;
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
    cancelAi();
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
    cancelAi();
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

    // R163 eye-care theme swatches + custom color picker
    for (const sw of document.querySelectorAll('.theme-swatch')) {
      sw.addEventListener('click', () => {
        const key = sw.getAttribute('data-theme');
        if (THEME_PRESETS[key]) {
          storageSet(THEME_KEY, key);
          applyTheme(key);
        }
      });
    }
    $('customThemeColor').addEventListener('input', (e) => {
      const val = e.target.value;
      if (/^#[0-9a-f]{6}$/i.test(val)) {
        const pref = 'custom:' + val.toLowerCase();
        storageSet(THEME_KEY, pref);
        applyTheme(pref);
      }
    });

    // Post-game review buttons
    $('reviewBtn').addEventListener('click', startPostGameReview);
    $('reviewCloseBtn').addEventListener('click', () => {
      reviewToken++;
      reviewRunning = false;
      $('reviewPanel').hidden = true;
      renderStatus();
    });

    // Pointer drag with -30px vertical thumb offset for movement/flying phases
    function clientToSvg(clientX, clientY) {
      const svg = $('boardSvg');
      const rect = svg.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * 460,
        y: ((clientY - rect.top) / rect.height) * 460
      };
    }
    function nearestSq(x, y, maxDist) {
      let best = -1, bestD = maxDist;
      for (let sq = 0; sq < 24; sq++) {
        const [sx, sy] = sqToXY(sq);
        const d = Math.hypot(x - sx, y - sy);
        if (d < bestD) { bestD = d; best = sq; }
      }
      return best;
    }
    $('boardSvg').addEventListener('pointerdown', (e) => {
      if (mode === 'setup' || mode === 'spectate' || aiBusy || pvpEndedMsg || pendingCapture) return;
      const st = currentState();
      if (E.getPhase(st) === 'place') return;
      if (mode === 'solo' && st.turn !== humanSide) return;
      if (mode === 'online' && st.turn !== pvpMySide) return;
      const pt = clientToSvg(e.clientX, e.clientY);
      const sq = nearestSq(pt.x, pt.y, 28);
      if (sq < 0) return;
      const myMask = st.turn === 'w' ? st.whiteMask : st.blackMask;
      if (!(myMask & (1 << sq))) return;
      dragState = { pointerId: e.pointerId, fromSq: sq, startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, moved: false };
      try { $('boardSvg').setPointerCapture(e.pointerId); } catch { /* optional */ }
    });
    $('boardSvg').addEventListener('pointermove', (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const pt = clientToSvg(e.clientX, e.clientY);
      dragState.x = pt.x;
      dragState.y = pt.y;
      if (!dragState.moved && Math.hypot(pt.x - dragState.startX, pt.y - dragState.startY) > 6) {
        dragState.moved = true;
        selectedSq = dragState.fromSq;
      }
      if (dragState.moved) {
        e.preventDefault();
        renderBoard();
      }
    });
    function finishDrag(e) {
      if (!dragState || (e && e.pointerId !== dragState.pointerId)) return;
      const ds = dragState;
      dragState = null;
      if (!ds.moved) return;
      suppressClickUntil = Date.now() + 250;
      const dropSq = nearestSq(ds.x, ds.y - 30, 38);
      const st = currentState();
      if (dropSq >= 0 && dropSq !== ds.fromSq) {
        if (mode === 'study' && studyGuessOn) {
          const legal = E.generateMoves(st).filter(m => m.from === ds.fromSq && m.to === dropSq);
          if (legal.length) {
            if (legal[0].capture >= 0) pendingCapture = { from: ds.fromSq, to: dropSq };
            else submitStudyGuess({ from: ds.fromSq, to: dropSq, capture: -1 });
          }
        } else {
          const legal = E.generateMoves(st).filter(m => m.from === ds.fromSq && m.to === dropSq);
          if (legal.length) {
            if (legal[0].capture >= 0) pendingCapture = { from: ds.fromSq, to: dropSq };
            else commitMove({ from: ds.fromSq, to: dropSq, capture: -1 });
          }
        }
      }
      renderAll();
    }
    $('boardSvg').addEventListener('pointerup', finishDrag);
    $('boardSvg').addEventListener('pointercancel', finishDrag);

    $('copySettingsUrlBtn').addEventListener('click', () => {
      copyText(buildShareUrl(currentState()), t('copySettingsUrl'));
    });

    $('quickShareBtn').addEventListener('click', () => {
      $('exportRoomBox').hidden = !(mode === 'online' || mode === 'spectate');
      $('exportStatus').textContent = '';
      $('importStatus').textContent = '';
      $('ioDialog').showModal();
    });

    function performUndo() {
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
  }
  $('undoBtn').addEventListener('click', () => {
    if (mode !== 'local') return performUndo();
    if ($('localUndo') || $('undoBtn').disabled) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'localUndo';
    const question = document.createElement('p');
    question.textContent = t('pvpReqUndo');
    dialog.setAttribute('aria-label', question.textContent);
    dialog.append(question);
    for (const key of ['pvpDecline', 'pvpAccept']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-btn';
      button.textContent = t(key);
      button.addEventListener('click', () => {
        if (!dialog.open) return;
        dialog.close();
        dialog.remove();
        if (key === 'pvpAccept') performUndo();
      });
      dialog.append(button);
    }
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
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
      if (val === rules.flying) return;
      const apply = () => {
        rules = E.normalizeRules({ ...rules, flying: val });
        if (history.length > 1 && !pvpEndedMsg) {
          startNewGame(null, mode === 'local' ? 'local' : 'solo');
          return;
        }
        if (history.length === 1) {
          initialBoard.rules = { ...rules };
          history[0].state.rules = { ...rules };
        }
        saveLocal();
        syncRuleButtons();
        renderStatus();
      };
      if (isGameInProgress()) armConfirm(val ? $('modeFlyOn') : $('modeFlyOff'), 'confirmRuleReset', apply);
      else apply();
    };
    const setDraw = (val) => {
      if (val === rules.drawLimit) return;
      const apply = () => {
        rules = E.normalizeRules({ ...rules, drawLimit: val });
        if (history.length > 1 && !pvpEndedMsg) {
          startNewGame(null, mode === 'local' ? 'local' : 'solo');
          return;
        }
        if (history.length === 1) {
          initialBoard.rules = { ...rules };
          history[0].state.rules = { ...rules };
        }
        saveLocal();
        syncRuleButtons();
        renderStatus();
      };
      if (isGameInProgress()) armConfirm(val === 50 ? $('modeDraw50') : $('modeDraw100'), 'confirmRuleReset', apply);
      else apply();
    };
    $('modeFlyOn').addEventListener('click', () => setFly(true));
    $('modeFlyOff').addEventListener('click', () => setFly(false));
    $('modeDraw50').addEventListener('click', () => setDraw(50));
    $('modeDraw100').addEventListener('click', () => setDraw(100));

    $('newGameBtn').addEventListener('click', () => {
      const go = () => {
        humanSide = draftSide;
        rules = E.normalizeRules(draftRules);
        $('newGameDialog').close();
        startNewGame(null, mode === 'local' ? 'local' : 'solo');
      };
      if (isGameInProgress()) armConfirm($('newGameBtn'), 'confirmNewGame', go);
      else go();
    });
    $('restartEndgameBtn').addEventListener('click', () => {
      const go = () => {
        humanSide = draftSide;
        rules = E.normalizeRules(draftRules);
        const restarted = E.cloneState(initialBoard);
        restarted.rules = E.normalizeRules(draftRules);
        $('newGameDialog').close();
        startNewGame(restarted, mode === 'local' ? 'local' : 'solo');
      };
      if (isGameInProgress()) armConfirm($('restartEndgameBtn'), 'confirmNewGame', go);
      else go();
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
      const hasAny = setupState.whiteMask !== 0 || setupState.blackMask !== 0 || setupState.whiteHand > 0 || setupState.blackHand > 0;
      const doClear = () => {
        setupState.whiteMask = 0;
        setupState.blackMask = 0;
        setupState.whiteHand = 0;
        setupState.blackHand = 0;
        $('setupWHand').value = '0';
        $('setupBHand').value = '0';
        renderAll();
      };
      if (hasAny) armConfirm($('setupClearBtn'), 'confirmClear', doClear);
      else doClear();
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
      if (studyGuessOn) return;
      evalOn = !evalOn;
      lastEval = null;
      if (evalOn) runEvaluation();
      else renderAll();
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuessOn = !studyGuessOn;
      renderStudyMoves();
      $('studyGuessBtn').setAttribute('aria-pressed', studyGuessOn ? 'true' : 'false');
      if (studyGuessOn) {
        evalBeforeGuess = evalOn;
        lastEval = null;
        guessHintLevel = 0;
        $('studyStatus').textContent = formatGuessStatus(t('studyGuessPrompt'));
      } else {
        evalOn = evalBeforeGuess;
        challengeHidden = false;
        $('studyStatus').textContent = '';
        if (evalOn) runEvaluation();
      }
      renderAll();
    });
    $('studyHintBtn').addEventListener('click', () => {
      if (studyPly >= studyMoves.length) return;
      const expected = studyMoves[studyPly];
      guessHintLevel = Math.min(2, guessHintLevel + 1);
      if (expected.capture >= 0 && pendingCapture) {
        $('studyStatus').textContent = t('studyHintCapture');
      } else if (expected.from >= 0) {
        $('studyStatus').textContent = t('studyHintPhaseMove', { from: E.COORDS[expected.from] });
      } else {
        $('studyStatus').textContent = t('studyHintPhasePlace', { hint: E.COORDS[expected.to][0] });
      }
    });
    $('studyRevealBtn').addEventListener('click', () => {
      if (studyPly >= studyMoves.length) return;
      const expected = studyMoves[studyPly];
      challengeHidden = false;
      $('studyStatus').textContent = t('studyChallengeSolved', { move: E.formatMove(expected) });
      goStudyPly(studyPly + 1);
    });
    $('studyChallengeBtn').addEventListener('click', () => {
      if (studyPly >= studyMoves.length) return;
      const url = buildChallengeUrl(studyStates[studyPly], E.formatMove(studyMoves[studyPly]));
      renderQrInto($('qrBox'), url);
      copyText(url, t('studyChallengeShare'));
      showToast(t('challengeCopiedToast'));
      $('qrDialog').showModal();
    });
    $('ioChallengeBtn').addEventListener('click', () => {
      if (mode !== 'study' || studyPly >= studyMoves.length) return;
      const url = buildChallengeUrl(studyStates[studyPly], E.formatMove(studyMoves[studyPly]));
      copyText(url, t('studyChallengeShare'));
      showToast(t('challengeCopiedToast'));
    });
    $('clearMistakesBtn').addEventListener('click', () => {
      armConfirm($('clearMistakesBtn'), 'confirmClear', () => {
        storageRemove(MISTAKES_KEY);
        renderStudyList();
      });
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      const snap = E.cloneState(studyStates[studyPly]);
      const bk = { item: studyItem, ply: studyPly };
      const restoreEval = studyGuessOn ? evalBeforeGuess : evalOn;
      humanSide = snap.turn;
      startNewGame(snap, 'solo');
      returnToStudyBackup = bk;
      evalOn = restoreEval;
      if (evalOn) runEvaluation();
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
      armConfirm($('pvpActiveResignBtn'), 'confirmResign', () => {
        if (pvpSession) pvpSession.send({ t: 'resign', matchId: pvpGuard.getMatchId(), side: pvpMySide });
        pvpEndedMsg = t('pvpResigned', { side: sideName(pvpMySide) });
        $('pvpDialog').close();
        renderAll();
      });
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
      storageRemove(THEME_KEY);
      storageRemove(MISTAKES_KEY);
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
      const chTok = hs.get('challenge');
      if (chTok) {
        const ch = decodeChallenge(chTok);
        if (ch) {
          startStudyItem({
            id: 'shared-challenge',
            cat: 'tactics',
            title: { en: t('studyChallengeTitle'), 'zh-TW': t('studyChallengeTitle'), 'zh-CN': t('studyChallengeTitle') },
            note: { en: '', 'zh-TW': '', 'zh-CN': '' },
            fen: E.toFen(ch.state),
            rules: ch.state.rules,
            moves: [ch.notation]
          }, t('studyChallengeTitle'));
          studyGuessOn = true;
          challengeHidden = true;
          $('studyGuessBtn').setAttribute('aria-pressed', 'true');
          $('studyStatus').textContent = t('studyChallengeLoaded');
          renderAll();
          return;
        }
      }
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
