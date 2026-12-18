import { PartyNetwork, PLAYER_COLORS, PLAYER_COLOR_NAMES } from './network.js';
import { MinigameController, MINIGAME_LIST, ARENA_W, ARENA_H } from './minigames.js';
import { audio } from './audio.js';

class PartyArenaApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.net = new PartyNetwork();

    // Viewport transform (maps fixed 1100x680 arena to any desktop window)
    this.view = { scale: 1, offsetX: 0, offsetY: 0 };

    // Phase: 'connect' | 'lobby' | 'intro' | 'playing' | 'scoreboard'
    this.phase = 'connect';
    this.isCupMode = true;
    this.cupTarget = 12;
    this.roundNumber = 0;
    this.gameBag = [];

    // FX state
    this.particles = [];
    this.popups = [];
    this.shakeAmount = 0;

    // Minigame engine
    this.mg = new MinigameController({
      emitEvent: (type, x, y, color, extra) => {
        this._spawnLocalFX(type, x, y, color, extra);
        if (this.net.isHost) {
          this.net.broadcast({ type: 'fx', fxType: type, x: Math.round(x), y: Math.round(y), color, extra });
        }
      }
    });

    // Inputs (Host collects all 4 slots; Client sends own input)
    this.keys = {};
    this.mouseWorld = { x: ARENA_W / 2, y: ARENA_H / 2 };
    this.mouseDown = false;
    this.actionLatch = false;
    this.inputsBySlot = {};

    // Timers
    this.introTimer = 0;
    this.lastBeepSec = -1;
    this.syncAccum = 0;
    this.lastFrameTime = performance.now();
    this._fpsCount = 0;
    this._fpsAccum = 0;

    this._resizeCanvas();
    this._buildMinigameCards();
    this._bindInputs();
    this._bindUI();
    this._bindNetwork();
    this._restoreSavedNickAndUrl();

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // =========================================================================
  // VIEWPORT & PARTICLES
  // =========================================================================
  _resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sw = window.innerWidth;
    const sh = window.innerHeight;
    this.canvas.width = Math.floor(sw * dpr);
    this.canvas.height = Math.floor(sh * dpr);

    const padTop = 64;
    const padSide = 24;
    const availW = Math.max(320, sw - padSide * 2);
    const availH = Math.max(240, sh - padTop - 20);
    const scale = Math.min(availW / ARENA_W, availH / ARENA_H);

    this.view = {
      dpr,
      scale,
      offsetX: (sw - ARENA_W * scale) * 0.5,
      offsetY: padTop + (availH - ARENA_H * scale) * 0.5
    };
  }

  screenToArena(clientX, clientY) {
    return {
      x: (clientX - this.view.offsetX) / this.view.scale,
      y: (clientY - this.view.offsetY) / this.view.scale
    };
  }

  _spawnLocalFX(type, x, y, color = '#ffffff', extra = null) {
    if (type === 'shoot') {
      audio.shoot();
      this._burst(x, y, color, 6, 130, 0.25);
    } else if (type === 'bounce') {
      audio.bounce();
      this._burst(x, y, color, 5, 95, 0.22);
    } else if (type === 'dash') {
      audio.dash();
      this._burst(x, y, color, 10, 160, 0.32);
    } else if (type === 'bump') {
      audio.bump();
      this.shakeAmount = Math.max(this.shakeAmount, 7);
      this._burst(x, y, color, 12, 200, 0.35);
    } else if (type === 'explode') {
      audio.explode();
      this.shakeAmount = Math.max(this.shakeAmount, 15);
      this._burst(x, y, color, 28, 290, 0.65);
    } else if (type === 'coin') {
      audio.coin(extra === 3);
      this._burst(x, y, color, extra === 3 ? 16 : 8, 150, 0.4);
      this.popups.push({ x, y, text: `+${extra || 1}`, color, age: 0 });
    } else if (type === 'jump') {
      audio.jump();
      this._burst(x, y, color, 7, 100, 0.25);
    } else if (type === 'bombPass') {
      audio.bombPass();
      this.shakeAmount = Math.max(this.shakeAmount, 9);
      this._burst(x, y, '#facc15', 16, 220, 0.4);
      this.popups.push({ x, y: y - 16, text: 'BOMBA!', color: '#ef4444', age: 0 });
    }
  }

  _burst(x, y, color, count, maxSpd, life) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 30 + Math.random() * maxSpd;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        color,
        r: 2.5 + Math.random() * 3.5,
        age: 0,
        life: life * (0.7 + Math.random() * 0.5)
      });
    }
  }

  _spawnConfetti() {
    for (let i = 0; i < 70; i++) {
      const col = PLAYER_COLORS[i % PLAYER_COLORS.length];
      this.particles.push({
        x: Math.random() * ARENA_W,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 140,
        vy: 120 + Math.random() * 200,
        color: col,
        r: 4 + Math.random() * 4,
        age: 0,
        life: 2.8
      });
    }
  }

  _updateAndDrawFX(ctx, dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.life) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.2, dt);
      const alpha = 1 - pt.age / pt.life;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += dt;
      if (pop.age >= 0.85) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y -= 36 * dt;
      ctx.globalAlpha = 1 - pop.age / 0.85;
      ctx.fillStyle = pop.color;
      ctx.font = '900 18px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  // =========================================================================
  // TOURNAMENT & ROUND FLOW
  // =========================================================================
  _nextShuffledGameId() {
    if (this.gameBag.length === 0) {
      this.gameBag = MINIGAME_LIST.map((m) => m.id);
      for (let i = this.gameBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.gameBag[i], this.gameBag[j]] = [this.gameBag[j], this.gameBag[i]];
      }
    }
    return this.gameBag.pop();
  }

  hostStartCup() {
    if (!this.net.isHost) return;
    if (this.net.activePlayers().length < 2) return;

    this.isCupMode = true;
    this.cupTarget = Number(document.getElementById('cup-target-select').value) || 12;
    this.roundNumber = 0;
    this.gameBag = [];

    for (const p of this.net.roster) {
      if (p) p.cupScore = 0;
    }
    this.net.broadcastRoster();
    this.hostLaunchMinigame(this._nextShuffledGameId());
  }

  hostStartSingleGame(gameId) {
    if (!this.net.isHost) return;
    if (this.net.activePlayers().length < 2) return;

    this.isCupMode = false;
    this.hostLaunchMinigame(gameId);
  }

  hostLaunchMinigame(gameId) {
    this.roundNumber += 1;
    const active = this.net.activePlayers();
    this.inputsBySlot = {};

    const startPacket = {
      type: 'start_intro',
      gameId,
      isCupMode: this.isCupMode,
      cupTarget: this.cupTarget,
      roundNumber: this.roundNumber,
      players: active
    };

    this._beginIntroPhase(startPacket);
    this.net.broadcast(startPacket);
  }

  _beginIntroPhase(pkt) {
    this.phase = 'intro';
    this.isCupMode = pkt.isCupMode;
    this.cupTarget = pkt.cupTarget;
    this.roundNumber = pkt.roundNumber;
    this.introTimer = 3.2;
    this.lastBeepSec = 4;

    this.mg.initGame(pkt.gameId, pkt.players);

    // Screens & HUD visibility
    document.getElementById('connect-screen').classList.remove('active');
    document.getElementById('lobby-screen').classList.remove('active');
    document.getElementById('scoreboard-overlay').classList.add('hidden');
    document.getElementById('top-bar').classList.remove('hidden');
    document.getElementById('btn-back-lobby').classList.toggle('hidden', !this.net.isHost);

    const meta = MINIGAME_LIST.find((m) => m.id === pkt.gameId) || MINIGAME_LIST[0];
    document.getElementById('hud-mode-pill').textContent = this.isCupMode
      ? `🏆 KUPA (${this.cupTarget}P)`
      : '🎯 SERBEST OYUN';
    document.getElementById('hud-game-title').textContent = `${meta.icon} ${meta.name}`;
    document.getElementById('hud-timer-box').classList.remove('hidden');

    document.getElementById('intro-round-tag').textContent = this.isCupMode
      ? `KUPA TURU ${this.roundNumber}`
      : 'SERBEST MAÇ';
    document.getElementById('intro-icon').textContent = meta.icon;
    document.getElementById('intro-title').textContent = meta.name;
    document.getElementById('intro-desc').textContent = meta.desc;
    document.getElementById('intro-controls').innerHTML = meta.controlsHtml;
    document.getElementById('intro-countdown').textContent = '3';
    document.getElementById('intro-overlay').classList.remove('hidden');
  }

  _finishRoundOnHost() {
    const rankings = this.mg.state.rankings;
    const playerCount = rankings.length;
    const pointTable = playerCount <= 2 ? [3, 1] : [3, 2, 1, 0];

    const gains = {};
    rankings.forEach((slot, idx) => {
      const pts = pointTable[idx] ?? 0;
      gains[slot] = pts;
      if (this.net.roster[slot]) {
        this.net.roster[slot].cupScore = (this.net.roster[slot].cupScore || 0) + pts;
      }
    });

    // Check Cup Champion (must reach cupTarget AND hold sole 1st place!)
    let championSlot = -1;
    let isTiebreaker = false;
    if (this.isCupMode) {
      const active = this.net.activePlayers().sort((a, b) => b.cupScore - a.cupScore);
      if (active.length >= 2 && active[0].cupScore >= this.cupTarget) {
        if (active[0].cupScore > active[1].cupScore) {
          championSlot = active[0].slot;
        } else {
          isTiebreaker = true;
        }
      } else if (active.length === 1 && active[0].cupScore >= this.cupTarget) {
        championSlot = active[0].slot;
      }
    }

    this.net.broadcastRoster();
    const resultPacket = {
      type: 'round_end',
      rankings,
      gains,
      roster: this.net.roster,
      championSlot,
      isTiebreaker
    };

    this._showScoreboard(resultPacket);
    this.net.broadcast(resultPacket);
  }

  _showScoreboard(pkt) {
    this.phase = 'scoreboard';
    this.net.roster = pkt.roster;
    document.getElementById('intro-overlay').classList.add('hidden');
    document.getElementById('scoreboard-overlay').classList.remove('hidden');

    const sub = document.getElementById('score-subtitle');
    const head = document.getElementById('score-headline');
    const nextBtn = document.getElementById('btn-next-round');

    if (pkt.championSlot !== -1 && this.net.roster[pkt.championSlot]) {
      const champ = this.net.roster[pkt.championSlot];
      sub.textContent = '🏆 TURNUVA ŞAMPİYONU!';
      head.textContent = `👑 ${champ.nick} Kupayı Kazandı!`;
      nextBtn.textContent = '🏆 Yeni Kupa Başlat';
      nextBtn.dataset.action = 'new_cup';
      audio.champion();
      this._spawnConfetti();
    } else {
      const winnerSlot = pkt.rankings[0];
      const winner = this.net.roster[winnerSlot];
      sub.textContent = pkt.isTiebreaker
        ? '⚡ ZİRVEDE BERABERLİK — UZATMA TURU!'
        : `TUR ${this.roundNumber} SONUCU`;
      head.textContent = winner ? `🥇 ${winner.nick} Turu Kazandı!` : 'Tur Bitti!';
      nextBtn.textContent = this.isCupMode ? 'Sıradaki Kupa Oyununa Geç →' : 'Rastgele Yeni Oyun →';
      nextBtn.dataset.action = 'next_game';
      audio.win();
    }

    // Build rows sorted by total Cup Score
    const rowsEl = document.getElementById('score-rows');
    rowsEl.innerHTML = '';
    const sorted = this.net.activePlayers().sort((a, b) => b.cupScore - a.cupScore);

    sorted.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'score-row';
      row.style.borderColor = idx === 0 ? p.color : 'rgba(148, 163, 184, 0.22)';

      const gain = pkt.gains[p.slot] ?? 0;
      const rankMedal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '4.';

      row.innerHTML = `
        <div class="score-row-left">
          <span>${rankMedal}</span>
          <span class="hud-dot" style="background:${p.color}"></span>
          <span>${this._escape(p.nick)}</span>
        </div>
        <div>
          ${gain > 0 ? `<span class="score-gain">+${gain} Puan</span>` : ''}
          <span class="score-total">${p.cupScore} P</span>
        </div>
      `;
      rowsEl.appendChild(row);
    });

    document.getElementById('host-next-controls').classList.toggle('hidden', !this.net.isHost);
    document.getElementById('guest-score-wait').classList.toggle('hidden', this.net.isHost);
  }

  returnToLobby() {
    this.phase = 'lobby';
    document.getElementById('intro-overlay').classList.add('hidden');
    document.getElementById('scoreboard-overlay').classList.add('hidden');
    document.getElementById('connect-screen').classList.remove('active');
    document.getElementById('lobby-screen').classList.add('active');
    document.getElementById('btn-back-lobby').classList.add('hidden');
    document.getElementById('hud-timer-box').classList.add('hidden');
    document.getElementById('hud-game-title').textContent = `Oda: ${this.net.roomCode}`;
    this._renderLobbySlots();
  }

  // =========================================================================
  // MAIN LOOP (60+ FPS)
  // =========================================================================
  loop(nowMs) {
    requestAnimationFrame(this.loop);
    const dt = Math.min((nowMs - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = nowMs;
    const nowSec = nowMs / 1000;

    // FPS meter
    this._fpsCount += 1;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.5) {
      const fps = Math.round(this._fpsCount / this._fpsAccum);
      document.getElementById('hud-fps').textContent = `${fps} FPS`;
      this._fpsCount = 0;
      this._fpsAccum = 0;
    }

    if (this.phase === 'intro') {
      this.introTimer -= dt;
      const ceilSec = Math.ceil(this.introTimer);
      if (ceilSec !== this.lastBeepSec && ceilSec >= 1 && ceilSec <= 3) {
        this.lastBeepSec = ceilSec;
        document.getElementById('intro-countdown').textContent = String(ceilSec);
        audio.beep(false);
      }
      if (this.introTimer <= 0) {
        this.phase = 'playing';
        document.getElementById('intro-overlay').classList.add('hidden');
        audio.beep(true);
      }
    } else if (this.phase === 'playing') {
      const myInp = this._sampleLocalInput();

      if (this.net.isHost) {
        this.inputsBySlot[0] = myInp;
        this.mg.updateHost(dt, this.inputsBySlot);
        // Clear one-shot fire latches after host step
        for (const slotKey of Object.keys(this.inputsBySlot)) {
          if (this.inputsBySlot[slotKey] && !this.inputsBySlot[slotKey].held) {
            this.inputsBySlot[slotKey].fire = false;
          }
        }

        this.syncAccum += dt;
        if (this.syncAccum >= 0.033) {
          this.syncAccum = 0;
          this.net.broadcast({ type: 'snap', s: this.mg.serializeSnapshot() });
        }

        if (this.mg.state && this.mg.state.finished) {
          this._finishRoundOnHost();
        }
      } else {
        this.mg.interpolateClient(dt);
        this.syncAccum += dt;
        if (this.syncAccum >= 0.033 || myInp.justPressed) {
          this.syncAccum = 0;
          this.net.sendToHost({ type: 'inp', inp: myInp });
        }
      }

      this._updateInGameTopStrip();
    }

    // Draw 2D Canvas
    this._renderCanvas(dt, nowSec);
  }

  _renderCanvas(dt, nowSec) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    if (this.phase === 'intro' || this.phase === 'playing' || this.phase === 'scoreboard') {
      let sx = 0;
      let sy = 0;
      if (this.shakeAmount > 0.2) {
        sx = (Math.random() - 0.5) * this.shakeAmount;
        sy = (Math.random() - 0.5) * this.shakeAmount;
        this.shakeAmount *= Math.pow(0.01, dt);
      } else {
        this.shakeAmount = 0;
      }

      ctx.scale(this.view.dpr, this.view.dpr);
      ctx.translate(this.view.offsetX + sx, this.view.offsetY + sy);
      ctx.scale(this.view.scale, this.view.scale);

      this.mg.render(ctx, nowSec, this.net.mySlot);
      this._updateAndDrawFX(ctx, dt);
    }
    ctx.restore();
  }

  _updateInGameTopStrip() {
    const st = this.mg.state;
    if (!st) return;
    document.getElementById('hud-timer').textContent = String(Math.ceil(st.timeLeft));

    const strip = document.getElementById('hud-player-strip');
    strip.innerHTML = st.players
      .map((p) => {
        const cupPts = this.net.roster[p.slot]?.cupScore ?? 0;
        const extra = st.gameId === 'coins' ? ` • ${p.score}⭐` : ` • ${cupPts}P`;
        return `<div class="hud-p-chip ${p.alive ? '' : 'dead'}" style="border-color:${p.color}">
          <span class="hud-dot" style="background:${p.color}"></span>
          <span>${this._escape(p.nick)}${extra}</span>
        </div>`;
      })
      .join('');
  }

  // =========================================================================
  // DESKTOP INPUTS
  // =========================================================================
  _sampleLocalInput() {
    let mx = 0;
    let my = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) my -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) my += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;

    let aim = 0;
    if (this.mg.state) {
      const me = this.mg.state.players.find((p) => p.slot === this.net.mySlot);
      if (me) {
        aim = Math.atan2(this.mouseWorld.y - me.y, this.mouseWorld.x - me.x);
      }
    }

    const held = Boolean(this.keys['Space'] || this.mouseDown);
    const justPressed = this.actionLatch;
    this.actionLatch = false;

    return {
      mx,
      my,
      aim: Math.round(aim * 1000) / 1000,
      fire: held || justPressed,
      held,
      justPressed
    };
  }

  _bindInputs() {
    window.addEventListener('resize', () => this._resizeCanvas());

    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        if (e.key === 'Enter' && document.activeElement.id === 'room-code-input') {
          document.getElementById('btn-join-room').click();
        }
        return;
      }
      if (e.code === 'Space' && !this.keys['Space']) {
        this.actionLatch = true;
      }
      this.keys[e.code] = true;
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
      this.keys = {};
      this.mouseDown = false;
    });

    window.addEventListener('pointermove', (e) => {
      this.mouseWorld = this.screenToArena(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0) {
        audio.init();
        this.mouseWorld = this.screenToArena(e.clientX, e.clientY);
        this.mouseDown = true;
        this.actionLatch = true;
      }
    });

    window.addEventListener('pointerup', () => {
      this.mouseDown = false;
    });
  }

  // =========================================================================
  // UI & NETWORK BINDINGS
  // =========================================================================
  _buildMinigameCards() {
    const grid = document.getElementById('minigame-cards-grid');
    grid.innerHTML = '';
    for (const mg of MINIGAME_LIST) {
      const card = document.createElement('div');
      card.className = 'mg-card';
      card.dataset.id = mg.id;
      card.innerHTML = `
        <div class="mg-card-top">
          <span class="mg-icon">${mg.icon}</span>
          <span class="mg-name">${mg.name}</span>
        </div>
        <div class="mg-blurb">${mg.desc}</div>
      `;
      card.addEventListener('click', () => {
        if (!this.net.isHost) return;
        if (this.net.activePlayers().length < 2) return;
        audio.init();
        this.hostStartSingleGame(mg.id);
      });
      grid.appendChild(card);
    }
  }

  _renderLobbySlots() {
    const container = document.getElementById('lobby-slots');
    container.innerHTML = '';
    const activeCount = this.net.activePlayers().length;

    for (let i = 0; i < 4; i++) {
      const p = this.net.roster[i];
      const div = document.createElement('div');
      div.className = `slot-card ${p ? 'occupied' : ''}`;
      if (p) {
        div.style.borderColor = p.color;
        const pingTxt = p.isHost ? 'Host' : p.pingMs !== null ? `${p.pingMs} ms` : 'Bağlandı';
        const meBadge = i === this.net.mySlot ? ' (Sen)' : '';
        div.innerHTML = `
          <div class="slot-avatar" style="background:${p.color}">${p.isHost ? '👑' : i + 1}</div>
          <div class="slot-name">${this._escape(p.nick)}${meBadge}</div>
          <div class="slot-meta">${PLAYER_COLOR_NAMES[i]} • ${pingTxt} • ${p.cupScore || 0} P</div>
        `;
      } else {
        div.innerHTML = `
          <div class="slot-avatar" style="background:rgba(148,163,184,0.16);color:#64748b">+</div>
          <div class="slot-name" style="color:#64748b">Bekleniyor...</div>
          <div class="slot-meta">${i + 1}. Oyuncu Slotu</div>
        `;
      }
      container.appendChild(div);
    }

    // Host vs Guest lobby permissions
    const startBtn = document.getElementById('btn-start-cup');
    const guestMsg = document.getElementById('guest-wait-msg');
    const targetSel = document.getElementById('cup-target-select');

    if (this.net.isHost) {
      startBtn.classList.remove('hidden');
      guestMsg.classList.add('hidden');
      targetSel.disabled = false;
      startBtn.disabled = activeCount < 2;
      startBtn.textContent =
        activeCount < 2
          ? '⏳ Başlamak İçin En Az 2 Oyuncu Gerekli'
          : `🏆 ${activeCount} Kişilik Kupa Turnuvasını Başlat!`;
    } else {
      startBtn.classList.add('hidden');
      guestMsg.classList.remove('hidden');
      targetSel.disabled = true;
    }

    document.querySelectorAll('.mg-card').forEach((card) => {
      card.classList.toggle('disabled', !this.net.isHost || activeCount < 2);
    });
  }

  _updatePingHUD(ms) {
    const pingEl = document.getElementById('hud-ping');
    const sigEl = document.getElementById('hud-signal');
    if (ms === null || ms === undefined) {
      pingEl.textContent = '-- ms';
      sigEl.className = 'sig-bars bad';
      return;
    }
    pingEl.textContent = `${ms} ms`;
    if (ms <= 60) {
      pingEl.style.color = '#4ade80';
      sigEl.className = 'sig-bars good';
    } else if (ms <= 130) {
      pingEl.style.color = '#facc15';
      sigEl.className = 'sig-bars fair';
    } else if (ms <= 220) {
      pingEl.style.color = '#fb923c';
      sigEl.className = 'sig-bars poor';
    } else {
      pingEl.style.color = '#ef4444';
      sigEl.className = 'sig-bars bad';
    }
  }

  _bindNetwork() {
    this.net.onStatus = (txt) => {
      document.getElementById('connect-status').textContent = txt;
    };

    this.net.onPingUpdate = (ms) => {
      this._updatePingHUD(ms);
    };

    this.net.onRoomReady = (code) => {
      this.phase = 'lobby';
      document.getElementById('connect-screen').classList.remove('active');
      document.getElementById('lobby-screen').classList.add('active');
      document.getElementById('top-bar').classList.remove('hidden');
      document.getElementById('hud-timer-box').classList.add('hidden');
      document.getElementById('hud-game-title').textContent = `Oda: ${code}`;
      document.getElementById('lobby-room-code').textContent = code;
      document.getElementById('lobby-role-tag').textContent = this.net.isHost
        ? '👑 Oda Kurucu (Host)'
        : `🎮 ${this.net.mySlot + 1}. Oyuncu`;
      this._renderLobbySlots();
    };

    this.net.onRosterChange = () => {
      if (this.phase === 'lobby') {
        this._renderLobbySlots();
      }
    };

    this.net.onDisconnect = (reason) => {
      this._leaveToMainMenu(reason);
    };

    this.net.onPlayerLeft = (slot) => {
      if (this.phase === 'playing' && this.mg.state) {
        const pl = this.mg.state.players.find((p) => p.slot === slot);
        if (pl && pl.alive) {
          pl.alive = false;
        }
      }
    };

    this.net.onMessage = (msg, fromSlot) => {
      if (!msg || !msg.type) return;

      if (this.net.isHost) {
        if (msg.type === 'inp' && msg.inp) {
          const prev = this.inputsBySlot[fromSlot];
          this.inputsBySlot[fromSlot] = {
            ...msg.inp,
            // Preserve latched fire if host hasn't stepped yet
            fire: Boolean(msg.inp.fire || (prev && prev.fire))
          };
        }
      } else {
        if (msg.type === 'start_intro') {
          this._beginIntroPhase(msg);
        } else if (msg.type === 'snap') {
          this.mg.applySnapshotOnClient(msg.s);
        } else if (msg.type === 'fx') {
          this._spawnLocalFX(msg.fxType, msg.x, msg.y, msg.color, msg.extra);
        } else if (msg.type === 'round_end') {
          this._showScoreboard(msg);
        } else if (msg.type === 'return_lobby') {
          this.returnToLobby();
        }
      }
    };
  }

  _bindUI() {
    const getNick = () => {
      const val = document.getElementById('nick-input').value.trim();
      if (val) localStorage.setItem('partiarena_nick', val);
      return val || `Oyuncu${Math.floor(10 + Math.random() * 89)}`;
    };

    document.getElementById('btn-host-room').addEventListener('click', () => {
      audio.init();
      this.net.hostRoom(getNick());
    });

    document.getElementById('btn-join-room').addEventListener('click', () => {
      audio.init();
      const code = document.getElementById('room-code-input').value;
      this.net.joinRoom(code, getNick());
    });

    document.getElementById('btn-copy-code').addEventListener('click', (e) => {
      navigator.clipboard?.writeText(this.net.roomCode);
      const btn = e.currentTarget;
      btn.textContent = '✅ Kopyalandı!';
      setTimeout(() => (btn.textContent = '📋 Kodu Kopyala'), 1500);
    });

    document.getElementById('btn-copy-invite').addEventListener('click', (e) => {
      const url = `${window.location.origin}${window.location.pathname}?room=${this.net.roomCode}`;
      navigator.clipboard?.writeText(url);
      const btn = e.currentTarget;
      btn.textContent = '✅ Link Kopyalandı!';
      setTimeout(() => (btn.textContent = '🔗 Davet Linki'), 1500);
    });

    document.getElementById('btn-open-test-tab').addEventListener('click', () => {
      const url = `${window.location.origin}${window.location.pathname}?room=${this.net.roomCode}`;
      window.open(url, '_blank');
    });

    // Mode tabs in Lobby
    const tabCup = document.getElementById('tab-cup-mode');
    const tabSingle = document.getElementById('tab-single-mode');
    const cupPanel = document.getElementById('cup-panel');
    const singlePanel = document.getElementById('single-panel');
    const cupTargetWrap = document.getElementById('cup-target-wrap');

    tabCup.addEventListener('click', () => {
      tabCup.classList.add('active');
      tabSingle.classList.remove('active');
      cupPanel.classList.remove('hidden');
      singlePanel.classList.add('hidden');
      cupTargetWrap.classList.remove('hidden');
    });

    tabSingle.addEventListener('click', () => {
      tabSingle.classList.add('active');
      tabCup.classList.remove('active');
      singlePanel.classList.remove('hidden');
      cupPanel.classList.add('hidden');
      cupTargetWrap.classList.add('hidden');
    });

    document.getElementById('btn-start-cup').addEventListener('click', () => {
      audio.init();
      this.hostStartCup();
    });

    document.getElementById('btn-next-round').addEventListener('click', (e) => {
      if (!this.net.isHost) return;
      audio.init();
      if (e.currentTarget.dataset.action === 'new_cup') {
        this.hostStartCup();
      } else {
        this.hostLaunchMinigame(this._nextShuffledGameId());
      }
    });

    const triggerReturnLobby = () => {
      if (!this.net.isHost) return;
      this.returnToLobby();
      this.net.broadcast({ type: 'return_lobby' });
    };

    document.getElementById('btn-return-lobby').addEventListener('click', triggerReturnLobby);
    document.getElementById('btn-back-lobby').addEventListener('click', triggerReturnLobby);

    document.getElementById('btn-sound').addEventListener('click', (e) => {
      const on = audio.toggle();
      e.currentTarget.textContent = on ? '🔊' : '🔇';
    });

    const leaveFn = () => this._leaveToMainMenu('');
    document.getElementById('btn-leave').addEventListener('click', leaveFn);
    document.getElementById('btn-lobby-leave').addEventListener('click', leaveFn);
  }

  _leaveToMainMenu(statusMsg = '') {
    this.net.cleanup();
    this.phase = 'connect';
    document.getElementById('top-bar').classList.add('hidden');
    document.getElementById('intro-overlay').classList.add('hidden');
    document.getElementById('scoreboard-overlay').classList.add('hidden');
    document.getElementById('lobby-screen').classList.remove('active');
    document.getElementById('connect-screen').classList.add('active');
    document.getElementById('connect-status').textContent = statusMsg;
  }

  _restoreSavedNickAndUrl() {
    const saved = localStorage.getItem('partiarena_nick');
    if (saved) {
      document.getElementById('nick-input').value = saved;
    }
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      document.getElementById('room-code-input').value = room.toUpperCase().slice(0, 5);
    }
  }

  _escape(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__partyArena = new PartyArenaApp();
});
