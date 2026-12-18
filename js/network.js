// 2-4 Player Online Room-Code WebRTC P2P Network Manager (Star Topology via PeerJS)
export const PLAYER_COLORS = ['#38bdf8', '#fb7185', '#4ade80', '#facc15'];
export const PLAYER_COLOR_NAMES = ['Mavi', 'Kırmızı', 'Yeşil', 'Sarı'];

const PEER_PREFIX = 'partiarena-tr26-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' }
];

export class PartyNetwork {
  constructor() {
    this.isHost = false;
    this.connected = false;
    this.mySlot = 0;
    this.myNick = 'Oyuncu';
    this.roomCode = '';

    this.peer = null;
    this.hostConn = null;          // Used when client
    this.clientConns = new Map();  // slot -> DataConnection (used when host)

    // Array of 4 slots: null or { slot, nick, color, isHost, pingMs, cupScore }
    this.roster = [null, null, null, null];
    this.myPingMs = null;
    this._pingTimer = null;

    // Callbacks
    this.onStatus = null;
    this.onRoomReady = null;
    this.onRosterChange = null;
    this.onMessage = null;
    this.onPingUpdate = null;
    this.onDisconnect = null;
    this.onPlayerLeft = null;
  }

  generateCode(len = 5) {
    let s = '';
    for (let i = 0; i < len; i++) {
      s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return s;
  }

  cleanup() {
    this.connected = false;
    this.myPingMs = null;
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
    for (const conn of this.clientConns.values()) {
      try { conn.close(); } catch (_) {}
    }
    this.clientConns.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch (_) {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    this.roster = [null, null, null, null];
  }

  activePlayers() {
    return this.roster.filter(Boolean);
  }

  // =========================================================================
  // HOST ROOM (Slot 0, accepts up to 3 guests in Slots 1..3)
  // =========================================================================
  hostRoom(nickname) {
    this.cleanup();
    this.isHost = true;
    this.mySlot = 0;
    this.myNick = (nickname || 'Oyuncu 1').trim().slice(0, 14) || 'Oyuncu 1';
    this.roomCode = this.generateCode(5);

    if (typeof window.Peer === 'undefined') {
      if (this.onStatus) this.onStatus('PeerJS yüklenemedi! İnternet bağlantını kontrol et.');
      return;
    }

    if (this.onStatus) this.onStatus('Oda oluşturuluyor...');

    this.peer = new window.Peer(PEER_PREFIX + this.roomCode, {
      config: { iceServers: ICE_SERVERS }
    });

    this.peer.on('open', () => {
      this.connected = true;
      this.myPingMs = 0;
      this.roster[0] = {
        slot: 0,
        nick: this.myNick,
        color: PLAYER_COLORS[0],
        isHost: true,
        pingMs: 0,
        cupScore: 0
      };
      this._startHostPingLoop();
      if (this.onPingUpdate) this.onPingUpdate(0);
      if (this.onRoomReady) this.onRoomReady(this.roomCode);
      if (this.onRosterChange) this.onRosterChange(this.roster);
    });

    this.peer.on('connection', (conn) => {
      this._handleIncomingClient(conn);
    });

    this.peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') {
        this.hostRoom(this.myNick);
        return;
      }
      if (this.onStatus) this.onStatus(`Ağ hatası: ${err.type || err.message}`);
    });
  }

  _handleIncomingClient(conn) {
    let assignedSlot = -1;

    conn.on('open', () => {
      // Wait for client's hello packet with nickname
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;

      // Client ping probe to host
      if (msg.type === '__cping') {
        conn.send({ type: '__cpong', t: msg.t });
        return;
      }

      if (msg.type === '__hpong' && assignedSlot !== -1 && this.roster[assignedSlot]) {
        const rtt = Math.max(1, Math.round(performance.now() - msg.t));
        const prev = this.roster[assignedSlot].pingMs;
        this.roster[assignedSlot].pingMs = prev ? Math.round(prev * 0.55 + rtt * 0.45) : rtt;
        return;
      }

      if (msg.type === 'hello' && assignedSlot === -1) {
        const freeSlot = this.roster.findIndex((s) => s === null);
        if (freeSlot === -1) {
          conn.send({ type: 'room_error', message: 'Bu oda dolu (4/4 oyuncu)!' });
          setTimeout(() => conn.close(), 150);
          return;
        }

        assignedSlot = freeSlot;
        const cleanNick =
          (msg.nick || `Oyuncu ${assignedSlot + 1}`).trim().slice(0, 14) ||
          `Oyuncu ${assignedSlot + 1}`;

        this.clientConns.set(assignedSlot, conn);
        this.roster[assignedSlot] = {
          slot: assignedSlot,
          nick: cleanNick,
          color: PLAYER_COLORS[assignedSlot],
          isHost: false,
          pingMs: null,
          cupScore: 0
        };

        conn.send({
          type: 'welcome',
          slot: assignedSlot,
          roomCode: this.roomCode,
          roster: this.roster
        });

        this.broadcastRoster();
        if (this.onRosterChange) this.onRosterChange(this.roster);
        return;
      }

      if (assignedSlot !== -1 && this.onMessage) {
        this.onMessage(msg, assignedSlot);
      }
    });

    const handleLeave = () => {
      if (assignedSlot !== -1 && this.clientConns.get(assignedSlot) === conn) {
        this.clientConns.delete(assignedSlot);
        this.roster[assignedSlot] = null;
        this.broadcastRoster();
        if (this.onRosterChange) this.onRosterChange(this.roster);
        if (this.onPlayerLeft) this.onPlayerLeft(assignedSlot);
        assignedSlot = -1;
      }
    };

    conn.on('close', handleLeave);
    conn.on('error', handleLeave);
  }

  _startHostPingLoop() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = setInterval(() => {
      if (!this.connected || !this.isHost) return;
      const now = performance.now();
      for (const conn of this.clientConns.values()) {
        if (conn.open) conn.send({ type: '__hping', t: now });
      }
      // Broadcast updated ping values to lobby clients
      const pings = this.roster.map((p) => (p ? p.pingMs : null));
      this.broadcast({ type: '__roster_pings', pings });
      if (this.onRosterChange) this.onRosterChange(this.roster);
      // Compute host's average peer ping for top-right display
      const guestPings = this.roster.slice(1).filter((p) => p && p.pingMs !== null).map((p) => p.pingMs);
      const avg = guestPings.length
        ? Math.round(guestPings.reduce((a, b) => a + b, 0) / guestPings.length)
        : 0;
      this.myPingMs = avg;
      if (this.onPingUpdate) this.onPingUpdate(avg);
    }, 1000);
  }

  broadcastRoster() {
    this.broadcast({ type: 'roster', roster: this.roster });
  }

  broadcast(payload) {
    if (!this.isHost) return;
    for (const conn of this.clientConns.values()) {
      if (conn && conn.open) {
        conn.send(payload);
      }
    }
  }

  // =========================================================================
  // JOIN ROOM AS GUEST (Slots 1..3)
  // =========================================================================
  joinRoom(codeInput, nickname) {
    const cleanCode = (codeInput || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 4) {
      if (this.onStatus) this.onStatus('Lütfen 5 haneli oda kodunu eksiksiz gir.');
      return;
    }

    this.cleanup();
    this.isHost = false;
    this.roomCode = cleanCode;
    this.myNick = (nickname || 'Oyuncu').trim().slice(0, 14) || 'Oyuncu';

    if (typeof window.Peer === 'undefined') {
      if (this.onStatus) this.onStatus('PeerJS yüklenemedi! İnternet bağlantını kontrol et.');
      return;
    }

    if (this.onStatus) this.onStatus(`"${cleanCode}" odasına bağlanılıyor...`);

    this.peer = new window.Peer({
      config: { iceServers: ICE_SERVERS }
    });

    this.peer.on('open', () => {
      const conn = this.peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        conn.send({ type: 'hello', nick: this.myNick });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === '__hping') {
          conn.send({ type: '__hpong', t: msg.t });
          return;
        }

        if (msg.type === '__cpong' && typeof msg.t === 'number') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.t));
          this.myPingMs = this.myPingMs === null ? rtt : Math.round(this.myPingMs * 0.55 + rtt * 0.45);
          if (this.onPingUpdate) this.onPingUpdate(this.myPingMs);
          return;
        }

        if (msg.type === '__roster_pings' && Array.isArray(msg.pings)) {
          msg.pings.forEach((ms, idx) => {
            if (this.roster[idx]) this.roster[idx].pingMs = ms;
          });
          if (this.onRosterChange) this.onRosterChange(this.roster);
          return;
        }

        if (msg.type === 'room_error') {
          if (this.onStatus) this.onStatus(`❌ ${msg.message}`);
          this.cleanup();
          return;
        }

        if (msg.type === 'welcome') {
          this.connected = true;
          this.mySlot = msg.slot;
          this.roomCode = msg.roomCode;
          this.roster = msg.roster;
          this._startClientPingLoop();
          if (this.onRoomReady) this.onRoomReady(this.roomCode);
          if (this.onRosterChange) this.onRosterChange(this.roster);
          return;
        }

        if (msg.type === 'roster') {
          this.roster = msg.roster;
          if (this.onRosterChange) this.onRosterChange(this.roster);
          return;
        }

        if (this.onMessage) {
          this.onMessage(msg, 0);
        }
      });

      conn.on('close', () => {
        const wasConn = this.connected;
        this.cleanup();
        if (wasConn && this.onDisconnect) {
          this.onDisconnect('Oda kurucu bağlantıyı kapattı.');
        }
      });
    });

    this.peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable') {
        if (this.onStatus) this.onStatus('❌ Bu kodla açık bir oda bulunamadı.');
      } else if (this.onStatus) {
        this.onStatus(`Bağlantı hatası: ${err.type || err.message}`);
      }
    });
  }

  _startClientPingLoop() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    const probe = () => {
      if (this.hostConn && this.hostConn.open) {
        this.hostConn.send({ type: '__cping', t: performance.now() });
      }
    };
    setTimeout(probe, 100);
    this._pingTimer = setInterval(probe, 1000);
  }

  sendToHost(payload) {
    if (!this.isHost && this.hostConn && this.hostConn.open) {
      this.hostConn.send(payload);
    }
  }
}
