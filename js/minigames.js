// 6 Competitive 2-4 Player Online Arcade Minigames
// Fixed logical arena size so all desktop resolutions play on identical coordinates
export const ARENA_W = 1100;
export const ARENA_H = 680;

export const MINIGAME_LIST = [
  {
    id: 'tanks',
    name: 'Tank Arenası',
    icon: '🛡️',
    desc: 'Duvarlardan 2 kez seken mermilerle rakiplerin kalkanını kır ve vur! Son kalan kazanır.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Hareket &nbsp;•&nbsp; <kbd>Fare</kbd> Nişan &nbsp;•&nbsp; <kbd>Sol Tık</kbd> veya <kbd>Space</kbd> Ateş Et'
  },
  {
    id: 'sumo',
    name: 'Sumo İtişme',
    icon: '💥',
    desc: 'Giderek daralan platformda rakiplerine hızla çarpıp boşluğa uçur! Son kalan kazanır.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Hareket &nbsp;•&nbsp; <kbd>Space</kbd> veya <kbd>Sol Tık</kbd> Güçlü Atılma (Dash)'
  },
  {
    id: 'bomb',
    name: 'Saatli Bomba',
    icon: '💣',
    desc: 'Elinde bomba varsa birine çarpıp bombayı ona devret! Süre bittiğinde bombayı tutan elenir.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Kaç / Kovala &nbsp;•&nbsp; <kbd>Space</kbd> veya <kbd>Sol Tık</kbd> Atılma (Dash)'
  },
  {
    id: 'tron',
    name: 'İz Arenası',
    icon: '⚡',
    desc: 'Arkanda neon duvar izi bırakırsın! Duvarlara veya herhangi bir çizgiye çarpmadan hayatta kal.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Yönlendir &nbsp;•&nbsp; <kbd>Space</kbd> veya <kbd>Sol Tık</kbd> Turbo Hız'
  },
  {
    id: 'coins',
    name: 'Yıldız Kapmaca',
    icon: '⭐',
    desc: 'Süre bitene kadar en çok yıldızı ve elması topla! Rakiplere Dash atarak yıldızlarını düşürebilirsin.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Hareket &nbsp;•&nbsp; <kbd>Space</kbd> veya <kbd>Sol Tık</kbd> Çarpıp Yıldız Düşür'
  },
  {
    id: 'hex',
    name: 'Düşen Karolar',
    icon: '⬢',
    desc: 'Bastığın zemin karoları çatlayıp boşluğa düşer! Boşlukların üzerinden zıplayarak en son hayatta kal.',
    controlsHtml: '<kbd>WASD</kbd> / <kbd>Oklar</kbd> Hareket &nbsp;•&nbsp; <kbd>Space</kbd> veya <kbd>Sol Tık</kbd> Zıpla'
  }
];

const CORNER_SPAWNS = [
  { x: 150, y: 140, angle: 0.5 },
  { x: ARENA_W - 150, y: ARENA_H - 140, angle: Math.PI + 0.5 },
  { x: ARENA_W - 150, y: 140, angle: Math.PI - 0.5 },
  { x: 150, y: ARENA_H - 140, angle: -0.5 }
];

const RING_SPAWNS = [
  { x: ARENA_W / 2 - 125, y: ARENA_H / 2 - 95 },
  { x: ARENA_W / 2 + 125, y: ARENA_H / 2 + 95 },
  { x: ARENA_W / 2 + 125, y: ARENA_H / 2 - 95 },
  { x: ARENA_W / 2 - 125, y: ARENA_H / 2 + 95 }
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function circleRectResolve(px, py, r, rect) {
  const cx = clamp(px, rect.x, rect.x + rect.w);
  const cy = clamp(py, rect.y, rect.y + rect.h);
  const dx = px - cx;
  const dy = py - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 < r * r) {
    const d = Math.sqrt(d2) || 0.001;
    return {
      hit: true,
      x: px + (dx / d) * (r - d),
      y: py + (dy / d) * (r - d),
      nx: dx / d,
      ny: dy / d
    };
  }
  return { hit: false, x: px, y: py, nx: 0, ny: 0 };
}

function segDistSq(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = clamp(t, 0, 1);
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);
  return (px - projX) ** 2 + (py - projY) ** 2;
}

// ============================================================================
// UNIFIED MINIGAME ENGINE
// ============================================================================
export class MinigameController {
  constructor(fxCallbacks) {
    this.fx = fxCallbacks; // { emitEvent(type, x, y, color, extra) }
    this.gameId = 'tanks';
    this.state = null;
  }

  initGame(gameId, activePlayers) {
    this.gameId = gameId;
    const basePlayers = activePlayers.map((p, idx) => {
      const sp =
        gameId === 'sumo' || gameId === 'bomb' || gameId === 'hex'
          ? RING_SPAWNS[p.slot]
          : CORNER_SPAWNS[p.slot];
      return {
        slot: p.slot,
        nick: p.nick,
        color: p.color,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        angle: sp.angle ?? Math.atan2(ARENA_H / 2 - sp.y, ARENA_W / 2 - sp.x),
        turretAngle: 0,
        alive: true,
        hp: 2,
        ammo: 3,
        ammoTimer: 0,
        dashCd: 0,
        dashActive: 0,
        score: 0,
        zHeight: 0,
        vz: 0,
        eliminatedOrder: -1
      };
    });

    this.state = {
      gameId,
      timeLeft: this._defaultDuration(gameId),
      elapsed: 0,
      finished: false,
      rankings: [], // array of slots from 1st to last
      elimCounter: 0,
      players: basePlayers,
      walls: [],
      bullets: [],
      arenaRadius: 285,
      bombHolder: -1,
      bombTimer: 9.5,
      bombPassImmunity: 0,
      pillars: [],
      trails: [], // { slot, color, pts: [[x,y], ...] }
      coins: [],
      coinSpawnTimer: 0,
      tiles: []
    };

    if (gameId === 'tanks') this._initTanks();
    else if (gameId === 'sumo') this._initSumo();
    else if (gameId === 'bomb') this._initBomb();
    else if (gameId === 'tron') this._initTron();
    else if (gameId === 'coins') this._initCoins();
    else if (gameId === 'hex') this._initHex();
  }

  _defaultDuration(id) {
    if (id === 'coins') return 38;
    if (id === 'tanks') return 55;
    if (id === 'sumo') return 45;
    if (id === 'tron') return 50;
    if (id === 'hex') return 55;
    if (id === 'bomb') return 60;
    return 45;
  }

  _initTanks() {
    this.state.walls = [
      { x: 280, y: 150, w: 36, h: 150 },
      { x: ARENA_W - 316, y: 150, w: 36, h: 150 },
      { x: 280, y: ARENA_H - 300, w: 36, h: 150 },
      { x: ARENA_W - 316, y: ARENA_H - 300, w: 36, h: 150 },
      { x: ARENA_W / 2 - 90, y: ARENA_H / 2 - 18, w: 180, h: 36 },
      { x: ARENA_W / 2 - 18, y: 120, w: 36, h: 110 },
      { x: ARENA_W / 2 - 18, y: ARENA_H - 230, w: 36, h: 110 }
    ];
  }

  _initSumo() {
    this.state.arenaRadius = 285;
  }

  _initBomb() {
    this.state.pillars = [
      { x: ARENA_W / 2 - 210, y: ARENA_H / 2 - 130, r: 38 },
      { x: ARENA_W / 2 + 210, y: ARENA_H / 2 - 130, r: 38 },
      { x: ARENA_W / 2 - 210, y: ARENA_H / 2 + 130, r: 38 },
      { x: ARENA_W / 2 + 210, y: ARENA_H / 2 + 130, r: 38 }
    ];
    this._assignNewBomb();
  }

  _assignNewBomb() {
    const alive = this.state.players.filter((p) => p.alive);
    if (alive.length <= 1) return;
    const pick = alive[Math.floor(Math.random() * alive.length)];
    this.state.bombHolder = pick.slot;
    this.state.bombTimer = Math.max(6.5, 9.5 - this.state.elimCounter * 1.0);
    this.state.bombPassImmunity = 0.6;
  }

  _initTron() {
    const tronSpawns = [
      { x: 180, y: 180, angle: 0 },
      { x: ARENA_W - 180, y: ARENA_H - 180, angle: Math.PI },
      { x: ARENA_W - 180, y: 180, angle: Math.PI / 2 },
      { x: 180, y: ARENA_H - 180, angle: -Math.PI / 2 }
    ];
    this.state.trails = [];
    for (const p of this.state.players) {
      const sp = tronSpawns[p.slot];
      p.x = sp.x;
      p.y = sp.y;
      p.angle = sp.angle;
      this.state.trails.push({
        slot: p.slot,
        color: p.color,
        pts: [[p.x, p.y]]
      });
    }
  }

  _initCoins() {
    this.state.pillars = [
      { x: ARENA_W / 2, y: ARENA_H / 2, r: 46 }
    ];
    for (let i = 0; i < 10; i++) {
      this._spawnCoin();
    }
  }

  _spawnCoin(forceX = null, forceY = null, value = null) {
    if (this.state.coins.length >= 26) return;
    const x = forceX ?? 90 + Math.random() * (ARENA_W - 180);
    const y = forceY ?? 90 + Math.random() * (ARENA_H - 180);
    // Avoid center pillar
    if (Math.hypot(x - ARENA_W / 2, y - ARENA_H / 2) < 75) return;
    const val = value ?? (Math.random() < 0.2 ? 3 : 1);
    this.state.coins.push({
      id: Math.random().toString(36).slice(2, 7),
      x,
      y,
      val
    });
  }

  _initHex() {
    const cols = 12;
    const rows = 7;
    const tileW = 72;
    const tileH = 66;
    const startX = (ARENA_W - (cols - 0.5) * tileW) / 2 + tileW / 2;
    const startY = (ARENA_H - (rows - 1) * tileH) / 2;

    this.state.tiles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const offset = (r % 2) * (tileW * 0.5);
        this.state.tiles.push({
          x: startX + c * tileW + offset - tileW * 0.25,
          y: startY + r * tileH,
          r: 33,
          status: 0, // 0 = intact, 1 = cracking, 2 = fallen
          timer: 0
        });
      }
    }
  }

  // =========================================================================
  // AUTHORITATIVE HOST UPDATE (60Hz)
  // =========================================================================
  updateHost(dt, inputsBySlot) {
    const st = this.state;
    if (!st || st.finished) return;

    st.elapsed += dt;
    st.timeLeft = Math.max(0, st.timeLeft - dt);

    if (st.gameId === 'tanks') this._stepTanks(dt, inputsBySlot);
    else if (st.gameId === 'sumo') this._stepSumo(dt, inputsBySlot);
    else if (st.gameId === 'bomb') this._stepBomb(dt, inputsBySlot);
    else if (st.gameId === 'tron') this._stepTron(dt, inputsBySlot);
    else if (st.gameId === 'coins') this._stepCoins(dt, inputsBySlot);
    else if (st.gameId === 'hex') this._stepHex(dt, inputsBySlot);

    this._checkFinishConditions();
  }

  _eliminatePlayer(p) {
    if (!p.alive) return;
    p.alive = false;
    this.state.elimCounter += 1;
    p.eliminatedOrder = this.state.elimCounter;
    this.fx.emitEvent('explode', p.x, p.y, p.color);
  }

  _checkFinishConditions() {
    const st = this.state;
    if (st.finished) return;

    if (st.gameId === 'coins') {
      if (st.timeLeft <= 0) {
        st.finished = true;
        st.rankings = [...st.players]
          .sort((a, b) => b.score - a.score)
          .map((p) => p.slot);
      }
      return;
    }

    const alive = st.players.filter((p) => p.alive);
    if (alive.length <= 1 || st.timeLeft <= 0) {
      st.finished = true;
      // Survivors ranked first (by hp/center closeness), then reverse elimination order
      const survivors = [...alive].sort((a, b) => b.hp - a.hp);
      const dead = st.players
        .filter((p) => !p.alive)
        .sort((a, b) => b.eliminatedOrder - a.eliminatedOrder);
      st.rankings = [...survivors, ...dead].map((p) => p.slot);
    }
  }

  // --- 1. TANKS ---
  _stepTanks(dt, inputs) {
    const st = this.state;
    const R = 21;
    const SPEED = 215;

    for (const p of st.players) {
      if (!p.alive) continue;
      const inp = inputs[p.slot] || { mx: 0, my: 0, aim: p.turretAngle, fire: false };

      if (p.ammo < 3) {
        p.ammoTimer += dt;
        if (p.ammoTimer >= 0.85) {
          p.ammoTimer = 0;
          p.ammo += 1;
        }
      }
      if (p.dashCd > 0) p.dashCd -= dt;

      const len = Math.hypot(inp.mx, inp.my);
      if (len > 0.05) {
        const vx = (inp.mx / len) * SPEED;
        const vy = (inp.my / len) * SPEED;
        p.x += vx * dt;
        p.y += vy * dt;
        p.angle = Math.atan2(vy, vx);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.04, dt);
      p.vy *= Math.pow(0.04, dt);

      if (typeof inp.aim === 'number') {
        p.turretAngle = inp.aim;
      } else {
        p.turretAngle = p.angle;
      }

      // Arena bounds & walls
      p.x = clamp(p.x, 40 + R, ARENA_W - 40 - R);
      p.y = clamp(p.y, 40 + R, ARENA_H - 40 - R);
      for (const w of st.walls) {
        const res = circleRectResolve(p.x, p.y, R, w);
        if (res.hit) {
          p.x = res.x;
          p.y = res.y;
        }
      }

      // Fire bullet
      if (inp.fire && p.ammo > 0 && p.dashCd <= 0) {
        p.ammo -= 1;
        p.dashCd = 0.24;
        const dirX = Math.cos(p.turretAngle);
        const dirY = Math.sin(p.turretAngle);
        st.bullets.push({
          owner: p.slot,
          color: p.color,
          x: p.x + dirX * (R + 10),
          y: p.y + dirY * (R + 10),
          vx: dirX * 470,
          vy: dirY * 470,
          bounces: 2,
          age: 0
        });
        this.fx.emitEvent('shoot', p.x + dirX * 24, p.y + dirY * 24, p.color);
      }
    }

    // Tank-vs-tank separation
    this._separatePlayers(R, 0.5);

    // Update Bullets
    for (let i = st.bullets.length - 1; i >= 0; i--) {
      const b = st.bullets[i];
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      let bounced = false;
      if (b.x < 44 || b.x > ARENA_W - 44) {
        b.vx *= -1;
        b.x = clamp(b.x, 44, ARENA_W - 44);
        bounced = true;
      }
      if (b.y < 44 || b.y > ARENA_H - 44) {
        b.vy *= -1;
        b.y = clamp(b.y, 44, ARENA_H - 44);
        bounced = true;
      }

      for (const w of st.walls) {
        const res = circleRectResolve(b.x, b.y, 6, w);
        if (res.hit) {
          b.x = res.x;
          b.y = res.y;
          if (Math.abs(res.nx) > Math.abs(res.ny)) b.vx *= -1;
          else b.vy *= -1;
          bounced = true;
        }
      }

      if (bounced) {
        if (b.bounces > 0) {
          b.bounces -= 1;
          this.fx.emitEvent('bounce', b.x, b.y, b.color);
        } else {
          st.bullets.splice(i, 1);
          continue;
        }
      }

      // Hit players
      let hitSomeone = false;
      for (const p of st.players) {
        if (!p.alive) continue;
        if (p.slot === b.owner && b.age < 0.18) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) < R + 6) {
          p.hp -= 1;
          p.vx += b.vx * 0.65;
          p.vy += b.vy * 0.65;
          if (p.hp <= 0) {
            this._eliminatePlayer(p);
          } else {
            this.fx.emitEvent('bump', p.x, p.y, p.color);
          }
          hitSomeone = true;
          break;
        }
      }

      if (hitSomeone || b.age > 5.5) {
        st.bullets.splice(i, 1);
      }
    }
  }

  // --- 2. SUMO ---
  _stepSumo(dt, inputs) {
    const st = this.state;
    const R = 24;
    st.arenaRadius = Math.max(95, 285 - st.elapsed * 4.2);

    for (const p of st.players) {
      if (!p.alive) continue;
      const inp = inputs[p.slot] || { mx: 0, my: 0, fire: false };

      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.dashActive > 0) p.dashActive -= dt;

      const len = Math.hypot(inp.mx, inp.my);
      if (len > 0.05) {
        p.angle = Math.atan2(inp.my, inp.mx);
        p.vx += (inp.mx / len) * 880 * dt;
        p.vy += (inp.my / len) * 880 * dt;
      }

      if (inp.fire && p.dashCd <= 0) {
        p.dashCd = 1.15;
        p.dashActive = 0.22;
        p.vx += Math.cos(p.angle) * 560;
        p.vy += Math.sin(p.angle) * 560;
        this.fx.emitEvent('dash', p.x, p.y, p.color);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.06, dt);
      p.vy *= Math.pow(0.06, dt);
    }

    // High-impact elastic Sumo collisions
    const alive = st.players.filter((p) => p.alive);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        if (dist < R * 2) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = R * 2 - dist;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const boostA = a.dashActive > 0 ? 1.85 : 1.0;
          const boostB = b.dashActive > 0 ? 1.85 : 1.0;
          const baseForce = 380;

          a.vx -= nx * baseForce * boostB;
          a.vy -= ny * baseForce * boostB;
          b.vx += nx * baseForce * boostA;
          b.vy += ny * baseForce * boostA;
          this.fx.emitEvent('bump', (a.x + b.x) / 2, (a.y + b.y) / 2, '#ffffff');
        }
      }
    }

    // Check ring-out
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    for (const p of alive) {
      if (Math.hypot(p.x - cx, p.y - cy) > st.arenaRadius + 10) {
        this._eliminatePlayer(p);
      }
    }
  }

  // --- 3. HOT POTATO BOMB ---
  _stepBomb(dt, inputs) {
    const st = this.state;
    const R = 21;
    if (st.bombPassImmunity > 0) st.bombPassImmunity -= dt;

    for (const p of st.players) {
      if (!p.alive) continue;
      const inp = inputs[p.slot] || { mx: 0, my: 0, fire: false };
      const isHolder = st.bombHolder === p.slot;
      const speed = isHolder ? 285 : 242;

      if (p.dashCd > 0) p.dashCd -= dt;
      const len = Math.hypot(inp.mx, inp.my);
      if (len > 0.05) {
        p.angle = Math.atan2(inp.my, inp.mx);
        p.x += (inp.mx / len) * speed * dt;
        p.y += (inp.my / len) * speed * dt;
      }

      if (inp.fire && p.dashCd <= 0) {
        p.dashCd = 1.35;
        p.vx = Math.cos(p.angle) * 440;
        p.vy = Math.sin(p.angle) * 440;
        this.fx.emitEvent('dash', p.x, p.y, p.color);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.03, dt);
      p.vy *= Math.pow(0.03, dt);

      p.x = clamp(p.x, 45 + R, ARENA_W - 45 - R);
      p.y = clamp(p.y, 45 + R, ARENA_H - 45 - R);

      for (const pil of st.pillars) {
        const dx = p.x - pil.x;
        const dy = p.y - pil.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < R + pil.r) {
          p.x = pil.x + (dx / d) * (R + pil.r);
          p.y = pil.y + (dy / d) * (R + pil.r);
        }
      }
    }

    // Check bomb transfer on contact
    const holder = st.players.find((p) => p.alive && p.slot === st.bombHolder);
    if (!holder) {
      this._assignNewBomb();
    } else {
      for (const other of st.players) {
        if (!other.alive || other === holder) continue;
        const d = Math.hypot(other.x - holder.x, other.y - holder.y);
        if (d < R * 2 + 4 && st.bombPassImmunity <= 0) {
          st.bombHolder = other.slot;
          st.bombPassImmunity = 0.65;
          this.fx.emitEvent('bombPass', other.x, other.y, '#facc15');
          break;
        }
      }

      this._separatePlayers(R, 0.7);

      st.bombTimer -= dt;
      if (st.bombTimer <= 0) {
        this._eliminatePlayer(holder);
        const remaining = st.players.filter((p) => p.alive);
        if (remaining.length > 1) {
          this._assignNewBomb();
        }
      }
    }
  }

  // --- 4. TRON LIGHT TRAILS ---
  _stepTron(dt, inputs) {
    const st = this.state;
    const BASE_SPEED = 215;

    for (const p of st.players) {
      if (!p.alive) continue;
      const inp = inputs[p.slot] || { mx: 0, my: 0, fire: false };

      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.dashActive > 0) p.dashActive -= dt;

      if (inp.fire && p.dashCd <= 0) {
        p.dashCd = 2.6;
        p.dashActive = 0.55;
        this.fx.emitEvent('dash', p.x, p.y, p.color);
      }

      // Smooth target-direction steering with max turn rate so U-turns don't self-kill
      if (Math.hypot(inp.mx, inp.my) > 0.1) {
        const targetA = Math.atan2(inp.my, inp.mx);
        let diff = targetA - p.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = 7.4 * dt;
        p.angle += clamp(diff, -maxTurn, maxTurn);
      }

      const spd = BASE_SPEED * (p.dashActive > 0 ? 1.55 : 1.0);
      p.x += Math.cos(p.angle) * spd * dt;
      p.y += Math.sin(p.angle) * spd * dt;

      // Record trail vertex every ~10px
      const trail = st.trails.find((t) => t.slot === p.slot);
      if (trail) {
        const last = trail.pts[trail.pts.length - 1];
        if (Math.hypot(p.x - last[0], p.y - last[1]) >= 10) {
          trail.pts.push([Math.round(p.x), Math.round(p.y)]);
        }
      }

      // Border crash
      if (p.x < 46 || p.x > ARENA_W - 46 || p.y < 46 || p.y > ARENA_H - 46) {
        this._eliminatePlayer(p);
        continue;
      }

      // Trail collision check
      let crashed = false;
      for (const tr of st.trails) {
        const pts = tr.pts;
        const limit = tr.slot === p.slot ? pts.length - 5 : pts.length - 1;
        for (let k = 0; k < limit; k++) {
          const d2 = segDistSq(p.x, p.y, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]);
          if (d2 < 10 * 10) {
            crashed = true;
            break;
          }
        }
        if (crashed) break;
      }
      if (crashed) {
        this._eliminatePlayer(p);
      }
    }
  }

  // --- 5. COIN / STAR RUSH ---
  _stepCoins(dt, inputs) {
    const st = this.state;
    const R = 21;

    st.coinSpawnTimer += dt;
    if (st.coinSpawnTimer >= 0.65) {
      st.coinSpawnTimer = 0;
      this._spawnCoin();
    }

    for (const p of st.players) {
      const inp = inputs[p.slot] || { mx: 0, my: 0, fire: false };
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.dashActive > 0) p.dashActive -= dt;

      const len = Math.hypot(inp.mx, inp.my);
      if (len > 0.05) {
        p.angle = Math.atan2(inp.my, inp.mx);
        p.x += (inp.mx / len) * 255 * dt;
        p.y += (inp.my / len) * 255 * dt;
      }

      if (inp.fire && p.dashCd <= 0) {
        p.dashCd = 1.25;
        p.dashActive = 0.24;
        p.vx = Math.cos(p.angle) * 520;
        p.vy = Math.sin(p.angle) * 520;
        this.fx.emitEvent('dash', p.x, p.y, p.color);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.04, dt);
      p.vy *= Math.pow(0.04, dt);

      p.x = clamp(p.x, 45 + R, ARENA_W - 45 - R);
      p.y = clamp(p.y, 45 + R, ARENA_H - 45 - R);

      for (const pil of st.pillars) {
        const dx = p.x - pil.x;
        const dy = p.y - pil.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < R + pil.r) {
          p.x = pil.x + (dx / d) * (R + pil.r);
          p.y = pil.y + (dy / d) * (R + pil.r);
        }
      }

      // Collect coins
      for (let i = st.coins.length - 1; i >= 0; i--) {
        const c = st.coins[i];
        if (Math.hypot(p.x - c.x, p.y - c.y) < R + (c.val === 3 ? 17 : 13)) {
          p.score += c.val;
          this.fx.emitEvent('coin', c.x, c.y, c.val === 3 ? '#38bdf8' : '#facc15', c.val);
          st.coins.splice(i, 1);
        }
      }
    }

    // Dash-steal collisions between players!
    for (let i = 0; i < st.players.length; i++) {
      for (let j = i + 1; j < st.players.length; j++) {
        const a = st.players[i];
        const b = st.players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < R * 2) {
          const nx = dx / distSafe(d);
          const ny = dy / distSafe(d);
          const overlap = R * 2 - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          if (a.dashActive > 0 && b.score > 0) {
            const drop = Math.min(2, b.score);
            b.score -= drop;
            b.vx += nx * 360;
            b.vy += ny * 360;
            a.dashActive = 0;
            for (let k = 0; k < drop; k++) {
              const ang = Math.random() * Math.PI * 2;
              this._spawnCoin(
                clamp(b.x + Math.cos(ang) * 58, 70, ARENA_W - 70),
                clamp(b.y + Math.sin(ang) * 58, 70, ARENA_H - 70),
                1
              );
            }
            this.fx.emitEvent('bump', b.x, b.y, '#facc15');
          } else if (b.dashActive > 0 && a.score > 0) {
            const drop = Math.min(2, a.score);
            a.score -= drop;
            a.vx -= nx * 360;
            a.vy -= ny * 360;
            b.dashActive = 0;
            for (let k = 0; k < drop; k++) {
              const ang = Math.random() * Math.PI * 2;
              this._spawnCoin(
                clamp(a.x + Math.cos(ang) * 58, 70, ARENA_W - 70),
                clamp(a.y + Math.sin(ang) * 58, 70, ARENA_H - 70),
                1
              );
            }
            this.fx.emitEvent('bump', a.x, a.y, '#facc15');
          }
        }
      }
    }
  }

  // --- 6. FALLING TILES (HEX-A-GONE) ---
  _stepHex(dt, inputs) {
    const st = this.state;
    const R = 19;

    // Step cracking tiles
    for (const t of st.tiles) {
      if (t.status === 1) {
        t.timer += dt;
        if (t.timer >= 0.58) {
          t.status = 2; // fallen!
        }
      }
    }

    for (const p of st.players) {
      if (!p.alive) continue;
      const inp = inputs[p.slot] || { mx: 0, my: 0, fire: false };

      const len = Math.hypot(inp.mx, inp.my);
      if (len > 0.05) {
        p.angle = Math.atan2(inp.my, inp.mx);
        p.x += (inp.mx / len) * 225 * dt;
        p.y += (inp.my / len) * 225 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.05, dt);
      p.vy *= Math.pow(0.05, dt);

      p.x = clamp(p.x, 45, ARENA_W - 45);
      p.y = clamp(p.y, 45, ARENA_H - 45);

      // Jump mechanic
      if (inp.fire && p.zHeight === 0) {
        p.vz = 260;
        p.zHeight = 1;
        this.fx.emitEvent('jump', p.x, p.y, p.color);
      }

      if (p.zHeight > 0 || p.vz > 0) {
        p.zHeight += p.vz * dt;
        p.vz -= 920 * dt;
        if (p.zHeight <= 0) {
          p.zHeight = 0;
          p.vz = 0;
        }
      }

      // Ground check when not airborne
      if (p.zHeight === 0) {
        let onSolid = false;
        for (const t of st.tiles) {
          if (t.status === 2) continue;
          if (Math.hypot(p.x - t.x, p.y - t.y) < t.r + 7) {
            onSolid = true;
            if (t.status === 0 && st.elapsed > 0.6) {
              t.status = 1;
            }
          }
        }
        if (!onSolid) {
          this._eliminatePlayer(p);
        }
      }
    }

    this._separatePlayers(R, 0.8);
  }

  _separatePlayers(R, bounceFactor) {
    const alive = this.state.players.filter((p) => p.alive && p.zHeight === 0);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < R * 2) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = R * 2 - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;
          a.vx -= nx * 90 * bounceFactor;
          a.vy -= ny * 90 * bounceFactor;
          b.vx += nx * 90 * bounceFactor;
          b.vy += ny * 90 * bounceFactor;
        }
      }
    }
  }

  // =========================================================================
  // COMPACT NETWORK SNAPSHOT & CLIENT RECONCILIATION
  // =========================================================================
  serializeSnapshot() {
    const st = this.state;
    if (!st) return null;
    const snap = {
      g: st.gameId,
      t: Math.round(st.timeLeft * 10) / 10,
      p: st.players.map((p) => [
        p.slot,
        Math.round(p.x * 10) / 10,
        Math.round(p.y * 10) / 10,
        Math.round(p.angle * 100) / 100,
        Math.round(p.turretAngle * 100) / 100,
        p.alive ? 1 : 0,
        p.hp,
        p.ammo,
        p.score,
        Math.round(p.zHeight),
        Math.round(Math.max(0, p.dashCd) * 10) / 10
      ])
    };

    if (st.gameId === 'tanks') {
      snap.b = st.bullets.map((b) => [Math.round(b.x), Math.round(b.y), b.color]);
    } else if (st.gameId === 'sumo') {
      snap.ar = Math.round(st.arenaRadius);
    } else if (st.gameId === 'bomb') {
      snap.bh = st.bombHolder;
      snap.bt = Math.round(st.bombTimer * 10) / 10;
    } else if (st.gameId === 'tron') {
      snap.tr = st.trails.map((tr) => ({ s: tr.slot, pts: tr.pts }));
    } else if (st.gameId === 'coins') {
      snap.c = st.coins.map((c) => [Math.round(c.x), Math.round(c.y), c.val]);
    } else if (st.gameId === 'hex') {
      snap.tl = st.tiles.map((t) => t.status);
    }
    return snap;
  }

  applySnapshotOnClient(snap) {
    const st = this.state;
    if (!st || !snap || snap.g !== st.gameId) return;

    st.timeLeft = snap.t;
    for (const arr of snap.p) {
      const pl = st.players.find((x) => x.slot === arr[0]);
      if (!pl) continue;
      pl.targetX = arr[1];
      pl.targetY = arr[2];
      pl.angle = arr[3];
      pl.turretAngle = arr[4];
      pl.alive = arr[5] === 1;
      pl.hp = arr[6];
      pl.ammo = arr[7];
      pl.score = arr[8];
      pl.zHeight = arr[9];
      pl.dashCd = arr[10];
    }

    if (snap.b) {
      st.bullets = snap.b.map((b) => ({ x: b[0], y: b[1], color: b[2] }));
    }
    if (typeof snap.ar === 'number') st.arenaRadius = snap.ar;
    if (typeof snap.bh === 'number') st.bombHolder = snap.bh;
    if (typeof snap.bt === 'number') st.bombTimer = snap.bt;
    if (snap.tr) {
      for (const tData of snap.tr) {
        const localT = st.trails.find((x) => x.slot === tData.s);
        if (localT) localT.pts = tData.pts;
      }
    }
    if (snap.c) {
      st.coins = snap.c.map((c) => ({ x: c[0], y: c[1], val: c[2] }));
    }
    if (snap.tl && st.tiles.length === snap.tl.length) {
      for (let i = 0; i < snap.tl.length; i++) {
        st.tiles[i].status = snap.tl[i];
      }
    }
  }

  interpolateClient(dt) {
    if (!this.state) return;
    for (const p of this.state.players) {
      if (typeof p.targetX === 'number') {
        p.x += (p.targetX - p.x) * Math.min(1, dt * 20);
        p.y += (p.targetY - p.y) * Math.min(1, dt * 20);
      }
    }
  }

  // =========================================================================
  // 2D ARCADE CANVAS RENDERER
  // =========================================================================
  render(ctx, nowSec, mySlot) {
    const st = this.state;
    if (!st) return;

    // Arena Background
    ctx.fillStyle = '#0b1221';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Subtle Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= ARENA_W; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_H);
      ctx.stroke();
    }
    for (let y = 0; y <= ARENA_H; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_W, y);
      ctx.stroke();
    }

    // Mode-specific Arena Floor & Props
    if (st.gameId === 'sumo') {
      this._drawSumoRing(ctx, nowSec);
    } else if (st.gameId === 'hex') {
      this._drawHexTiles(ctx, nowSec);
    } else {
      // Standard Neon Arena Border
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 4;
      ctx.strokeRect(40, 40, ARENA_W - 80, ARENA_H - 80);
    }

    // Walls (Tanks)
    for (const w of st.walls) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(w.x, w.y, w.w, w.h, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Pillars (Bomb / Coins)
    for (const pil of st.pillars) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pil.x, pil.y, pil.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Tron Trails
    if (st.gameId === 'tron') {
      for (const tr of st.trails) {
        if (tr.pts.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = tr.color;
        ctx.shadowColor = tr.color;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(tr.pts[0][0], tr.pts[0][1]);
        for (let i = 1; i < tr.pts.length; i++) {
          ctx.lineTo(tr.pts[i][0], tr.pts[i][1]);
        }
        const owner = st.players.find((p) => p.slot === tr.slot);
        if (owner && owner.alive) {
          ctx.lineTo(owner.x, owner.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Coins & Diamonds
    if (st.gameId === 'coins') {
      for (const c of st.coins) {
        const pulse = 1 + Math.sin(nowSec * 6 + c.x) * 0.12;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(pulse, pulse);
        if (c.val === 3) {
          ctx.fillStyle = '#38bdf8';
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.moveTo(0, -15);
          ctx.lineTo(13, 0);
          ctx.lineTo(0, 15);
          ctx.lineTo(-13, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#facc15';
          ctx.shadowColor = '#facc15';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Tank Bullets
    for (const b of st.bullets) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Players
    for (const p of st.players) {
      if (!p.alive) continue;
      this._drawPlayer(ctx, p, st, nowSec, p.slot === mySlot);
    }
  }

  _drawSumoRing(ctx, nowSec) {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    const r = this.state.arenaRadius;

    // Danger outer aura
    const grad = ctx.createRadialGradient(cx, cy, r * 0.75, cx, cy, r + 45);
    grad.addColorStop(0, 'rgba(30, 41, 59, 0.95)');
    grad.addColorStop(0.82, 'rgba(244, 63, 94, 0.25)');
    grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 45, 0, Math.PI * 2);
    ctx.fill();

    // Inner ring
    ctx.fillStyle = '#152036';
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 5 + Math.sin(nowSec * 6) * 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner Sumo circle lines
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.stroke();
  }

  _drawHexTiles(ctx, nowSec) {
    for (const t of this.state.tiles) {
      if (t.status === 2) continue;
      ctx.save();
      let shakeX = 0;
      let shakeY = 0;
      if (t.status === 1) {
        shakeX = Math.sin(nowSec * 55 + t.x) * 2.5;
        shakeY = Math.cos(nowSec * 55 + t.y) * 2.5;
      }
      ctx.translate(t.x + shakeX, t.y + shakeY);

      ctx.fillStyle = t.status === 1 ? '#f97316' : '#1e293b';
      ctx.strokeStyle = t.status === 1 ? '#fef08a' : '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k - Math.PI / 6;
        const hx = Math.cos(a) * t.r;
        const hy = Math.sin(a) * t.r;
        if (k === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawPlayer(ctx, p, st, nowSec, isMe) {
    const jumpScale = 1 + (p.zHeight || 0) * 0.0055;
    const drawY = p.y - (p.zHeight || 0) * 0.55;

    // Ground shadow when jumping
    if (p.zHeight > 0) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 8, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(p.x, drawY);
    ctx.scale(jumpScale, jumpScale);

    // Highlight ring under local player
    if (isMe) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (st.gameId === 'tanks') {
      // Shield aura if hp == 2
      if (p.hp >= 2) {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Tank body
      ctx.save();
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-19, -16, 38, 32, 7);
      ctx.fill();
      ctx.restore();

      // Turret barrel
      ctx.save();
      ctx.rotate(p.turretAngle);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(4, -4, 22, 8);
      ctx.restore();

      // Ammo pips above tank
      for (let a = 0; a < 3; a++) {
        ctx.fillStyle = a < p.ammo ? '#facc15' : 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc(-9 + a * 9, -31, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Circular Arcade Character Avatar
      const r = st.gameId === 'sumo' ? 24 : st.gameId === 'tron' ? 12 : 20;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Cute directional eyes
      const ex = Math.cos(p.angle) * (r * 0.42);
      const ey = Math.sin(p.angle) * (r * 0.42);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bomb icon & fuse countdown if holding bomb!
    if (st.gameId === 'bomb' && st.bombHolder === p.slot) {
      const flash = Math.sin(nowSec * 18) > 0;
      ctx.fillStyle = flash ? '#ef4444' : '#facc15';
      ctx.font = 'bold 20px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText(`💣 ${st.bombTimer.toFixed(1)}s`, 0, -32);
    }

    // Nickname label
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 12px Segoe UI';
    ctx.textAlign = 'center';
    const labelText = st.gameId === 'coins' ? `${p.nick} (${p.score}⭐)` : p.nick;
    ctx.fillText(labelText, 0, 37);

    ctx.restore();
  }
}

function distSafe(d) {
  return d < 0.001 ? 0.001 : d;
}
