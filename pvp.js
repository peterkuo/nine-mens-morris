'use strict';

// Zero-dependency WebRTC P2P room transport using PeerJS signaling WebSocket.
// Supports 4-digit room codes, up to 8 read-only spectators, rule sync (including
// Nine Men's Morris flying & drawLimit), AI assist consent, and strict disconnect vs resign handling.
const BoardPvP = (() => {
  const SIGNAL_URL = 'wss://0.peerjs.com/peerjs';
  const MAX_SPECTATORS = 8;
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function randomToken(len = 8) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function generateRoomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function sanitizeRoomCode(raw) {
    return String(raw || '').replace(/[^0-9]/g, '').slice(0, 6);
  }

  function defaultRules() {
    return { undo: 'consent', assist: 'off', assistCap: 3, flying: true, drawLimit: 50 };
  }

  function normalizeRules(r) {
    const base = defaultRules();
    if (!r || typeof r !== 'object') return base;
    let assist = 'off';
    if (r.assist === 'both' || r.assist === 'white' || r.assist === 'black') {
      assist = r.assist;
    }
    return {
      undo: r.undo === 'none' ? 'none' : 'consent',
      assist,
      assistCap: Number.isInteger(Number(r.assistCap)) ? Math.max(1, Math.min(6, Number(r.assistCap))) : 3,
      flying: r.flying !== false,
      drawLimit: Number(r.drawLimit) === 100 ? 100 : 50
    };
  }

  function canUseAssist(rules, side) {
    if (!rules || rules.assist === 'off') return false;
    if (rules.assist === 'both') return true;
    if (rules.assist === 'white') return side === 'w';
    if (rules.assist === 'black') return side === 'b';
    return false;
  }

  function assistCapToEvalOptions(cap) {
    const lv = Math.max(1, Math.min(6, Number(cap) || 3));
    if (lv <= 2) return { profile: 'fast', maxDepth: lv === 1 ? 2 : 3, timeMs: 320 };
    if (lv <= 4) return { profile: 'fast', maxDepth: lv === 3 ? 5 : 8, timeMs: 700 };
    if (lv === 5) return { profile: 'deep', maxDepth: 12, timeMs: 1400 };
    return { profile: 'deep', maxDepth: 16, timeMs: 2200 };
  }

  // Pure protocol validator & sequence guard (also unit-tested in P2P fault-injection suite)
  function createProtocolGuard(matchId = 'm0') {
    let curMatchId = String(matchId);
    let lastSeq = 0;
    const seenSeqs = new Set();

    function reset(newMatchId) {
      curMatchId = String(newMatchId || ('m' + Date.now()));
      lastSeq = 0;
      seenSeqs.clear();
    }

    function validatePacket(msg) {
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') {
        return { ok: false, reason: 'malformed' };
      }
      if (msg.matchId && msg.matchId !== curMatchId && msg.t !== 'hello' && msg.t !== 'rematch-ok') {
        return { ok: false, reason: 'stale_match' };
      }
      if (msg.t === 'move') {
        const seq = Number(msg.seq);
        if (!Number.isInteger(seq) || seq <= 0) return { ok: false, reason: 'bad_seq' };
        if (seenSeqs.has(seq)) return { ok: false, reason: 'duplicate' };
        if (seq !== lastSeq + 1) return { ok: false, reason: 'out_of_order' };
        if (!msg.move || typeof msg.move !== 'object' ||
            !Number.isInteger(msg.move.from) || !Number.isInteger(msg.move.to) || !Number.isInteger(msg.move.capture)) {
          return { ok: false, reason: 'bad_move_shape' };
        }
        seenSeqs.add(seq);
        lastSeq = seq;
      }
      return { ok: true };
    }

    function rollbackSeq(n) {
      const target = Math.max(0, Math.trunc(Number(n) || 0));
      lastSeq = target;
      for (const s of seenSeqs) {
        if (s > target) seenSeqs.delete(s);
      }
    }

    return {
      reset,
      getMatchId: () => curMatchId,
      getLastSeq: () => lastSeq,
      setSeq: (n) => { lastSeq = Math.max(0, Math.trunc(Number(n) || 0)); },
      rollbackSeq,
      validatePacket
    };
  }

  function openSession(role, gameFamily, roomCode, callbacks = {}) {
    const code = sanitizeRoomCode(roomCode);
    const onStatus = typeof callbacks.onStatus === 'function' ? callbacks.onStatus : () => {};
    const onMessage = typeof callbacks.onMessage === 'function' ? callbacks.onMessage : () => {};
    const onSpectator = typeof callbacks.onSpectator === 'function' ? callbacks.onSpectator : () => {};

    if (!code || code.length < 4) {
      onStatus('error', 'invalidCode');
      return { role, roomCode: code, send: () => false, broadcastSpectators: () => {}, sendToSpectator: () => false, spectatorCount: () => 0, close: () => {}, isConnected: () => false };
    }
    if (typeof WebSocket === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      onStatus('error', 'unsupported');
      return { role, roomCode: code, send: () => false, broadcastSpectators: () => {}, sendToSpectator: () => false, spectatorCount: () => 0, close: () => {}, isConnected: () => false };
    }

    const hostId = `taione-${gameFamily}-${code}-h`;
    const myId = role === 'host' ? hostId : `taione-${gameFamily}-${code}-g-${randomToken(5)}`;
    const token = randomToken(10);
    const guestConnId = 'dc_' + randomToken(6);
    let activeConnId = guestConnId;

    let ws = null;
    let pc = null;
    let dc = null;
    let remotePeerId = role === 'guest' ? hostId : null;
    let closed = false;
    let connected = false;
    let heartbeatTimer = null;
    let connectTimer = null;
    let pendingIce = [];
    let remoteDescSet = false;
    const spectators = new Map();

    function countConnectedSpectators() {
      let n = 0;
      for (const s of spectators.values()) if (s.connected) n++;
      return n;
    }

    function sendSignal(obj) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify(obj)); return true; } catch { return false; }
      }
      return false;
    }

    function setupDataChannel(channel) {
      dc = channel;
      dc.onopen = () => {
        if (closed) return;
        connected = true;
        if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
        onStatus('connected', '');
      };
      dc.onmessage = (ev) => {
        if (closed) return;
        try {
          const msg = JSON.parse(ev.data);
          onMessage(msg);
        } catch { /* ignore invalid JSON */ }
      };
      dc.onclose = () => {
        if (closed) return;
        const wasConnected = connected;
        connected = false;
        if (wasConnected) onStatus('disconnected', 'peerClosed');
      };
      dc.onerror = () => {
        if (!closed && connected) {
          connected = false;
          onStatus('disconnected', 'channelError');
        }
      };
    }

    function createPeerConnection(targetPeerId, connId) {
      const conn = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      conn.onicecandidate = (ev) => {
        if (ev.candidate && !closed) {
          sendSignal({
            type: 'CANDIDATE',
            dst: targetPeerId,
            payload: { candidate: ev.candidate, type: 'data', connectionId: connId }
          });
        }
      };
      conn.onconnectionstatechange = () => {
        if (closed) return;
        if (conn.connectionState === 'failed' || conn.connectionState === 'disconnected') {
          if (connected && conn === pc) {
            connected = false;
            onStatus('disconnected', 'iceLost');
          }
        }
      };
      return conn;
    }

    async function handleOffer(fromPeer, payload) {
      const connId = payload.connectionId || guestConnId;
      const isSpectatorJoin = (role === 'host' && (connected || (pc && pc.connectionState === 'connecting')));

      if (isSpectatorJoin) {
        if (spectators.size >= MAX_SPECTATORS) return;
        const spc = createPeerConnection(fromPeer, connId);
        const entry = { pc: spc, dc: null, remoteDescSet: false, pendingIce: [], connected: false };
        spectators.set(fromPeer, entry);
        spc.ondatachannel = (ev) => {
          entry.dc = ev.channel;
          entry.dc.onopen = () => {
            entry.connected = true;
            onSpectator('join', fromPeer, countConnectedSpectators());
          };
          entry.dc.onclose = () => {
            entry.connected = false;
            spectators.delete(fromPeer);
            onSpectator('leave', fromPeer, countConnectedSpectators());
          };
        };
        try {
          await spc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          entry.remoteDescSet = true;
          for (const c of entry.pendingIce) await spc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          entry.pendingIce = [];
          const ans = await spc.createAnswer();
          await spc.setLocalDescription(ans);
          sendSignal({
            type: 'ANSWER',
            dst: fromPeer,
            payload: { sdp: spc.localDescription, type: 'data', connectionId: connId }
          });
        } catch {
          spectators.delete(fromPeer);
        }
        return;
      }

      remotePeerId = fromPeer;
      activeConnId = connId;
      if (pc) { try { pc.close(); } catch {} }
      pc = createPeerConnection(fromPeer, connId);
      remoteDescSet = false;
      pendingIce = [];
      pc.ondatachannel = (ev) => setupDataChannel(ev.channel);

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        remoteDescSet = true;
        for (const c of pendingIce) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        pendingIce = [];
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        sendSignal({
          type: 'ANSWER',
          dst: fromPeer,
          payload: { sdp: pc.localDescription, type: 'data', connectionId: connId }
        });
      } catch {
        onStatus('error', 'negotiationFailed');
      }
    }

    async function startGuestOffer() {
      pc = createPeerConnection(hostId, guestConnId);
      const channel = pc.createDataChannel('nmm', { ordered: true });
      setupDataChannel(channel);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'OFFER',
          dst: hostId,
          payload: { sdp: pc.localDescription, type: 'data', connectionId: guestConnId, serialization: 'json' }
        });
      } catch {
        onStatus('error', 'offerFailed');
      }
    }

    onStatus('connecting', '');
    try {
      ws = new WebSocket(`${SIGNAL_URL}?key=peerjs&id=${encodeURIComponent(myId)}&token=${encodeURIComponent(token)}`);
    } catch {
      onStatus('error', 'wsFailed');
      return { role, roomCode: code, send: () => false, broadcastSpectators: () => {}, sendToSpectator: () => false, spectatorCount: () => 0, close: () => {}, isConnected: () => false };
    }

    connectTimer = setTimeout(() => {
      if (!connected && !closed && role === 'guest') {
        onStatus('error', 'timeout');
      }
    }, 15000);

    ws.onopen = () => {
      heartbeatTimer = setInterval(() => sendSignal({ type: 'HEARTBEAT' }), 20000);
    };

    ws.onmessage = async (ev) => {
      if (closed) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'OPEN') {
        if (role === 'host') {
          onStatus('waiting', code);
        } else {
          startGuestOffer();
        }
      } else if (msg.type === 'OFFER' && role === 'host') {
        await handleOffer(msg.src, msg.payload);
      } else if (msg.type === 'ANSWER' && role === 'guest' && pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          remoteDescSet = true;
          for (const c of pendingIce) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          pendingIce = [];
        } catch {
          onStatus('error', 'answerFailed');
        }
      } else if (msg.type === 'CANDIDATE' && msg.payload && msg.payload.candidate) {
        const spec = spectators.get(msg.src);
        if (spec) {
          if (spec.remoteDescSet) spec.pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate)).catch(() => {});
          else spec.pendingIce.push(msg.payload.candidate);
        } else if (pc) {
          if (remoteDescSet) pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate)).catch(() => {});
          else pendingIce.push(msg.payload.candidate);
        }
      } else if (msg.type === 'ID-TAKEN') {
        onStatus('error', 'idTaken');
      } else if (msg.type === 'ERROR') {
        if (!connected) onStatus('error', msg.payload?.msg || 'signalError');
      }
    };

    ws.onerror = () => {
      if (!closed && !connected) onStatus('error', 'signalError');
    };

    function send(obj) {
      if (!dc || dc.readyState !== 'open') return false;
      try { dc.send(JSON.stringify(obj)); return true; } catch { return false; }
    }

    function sendToSpectator(peerId, obj) {
      const s = spectators.get(peerId);
      if (!s || !s.dc || s.dc.readyState !== 'open') return false;
      try { s.dc.send(JSON.stringify(obj)); return true; } catch { return false; }
    }

    function broadcastSpectators(obj) {
      const raw = JSON.stringify(obj);
      for (const s of spectators.values()) {
        if (s.dc && s.dc.readyState === 'open') {
          try { s.dc.send(raw); } catch {}
        }
      }
    }

    function close() {
      closed = true;
      connected = false;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (connectTimer) clearTimeout(connectTimer);
      try { if (dc) dc.close(); } catch {}
      try { if (pc) pc.close(); } catch {}
      for (const s of spectators.values()) {
        try { if (s.dc) s.dc.close(); } catch {}
        try { if (s.pc) s.pc.close(); } catch {}
      }
      spectators.clear();
      try { if (ws) ws.close(); } catch {}
    }

    return {
      role,
      roomCode: code,
      send,
      sendToSpectator,
      broadcastSpectators,
      spectatorCount: countConnectedSpectators,
      close,
      isConnected: () => connected
    };
  }

  return {
    MAX_SPECTATORS,
    generateRoomCode,
    sanitizeRoomCode,
    defaultRules,
    normalizeRules,
    canUseAssist,
    assistCapToEvalOptions,
    createProtocolGuard,
    openSession
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = BoardPvP;
}
