/*
  Snow scene engine (hero section only).

  Pure canvas logic: no DOM access, no network, no storage.
  Cycle: snow falls and piles up from the bottom -> a tractor drives left to
  right plowing it into a growing snowball -> at the right end the ball becomes
  a snowman -> tractor backs out -> snowman melts -> repeat.
*/

const TAU = Math.PI * 2;
const COL = 4; // pile resolution in px
const FILL_TIME = 13; // seconds for a cleared column to refill with snow
const TRACTOR_SCALE = 0.8; // tractor + snowman are intentionally small
const ROOF_FILL = 26; // seconds for the roof to fully re-cover with snow
const SLEIGH_PERIOD = 10; // santa flies by every 10 seconds
const SLEIGH_FLY = 7.6;
const GRAVITY = 420;

/* yard svg geometry (viewBox units, 620 x 240) */
const ROOF = { x0: 298, xp: 440, x1: 582, yBase: 138, yPeak: 32 };
const ROOF_SLOPE = (ROOF.yBase - ROOF.yPeak) / (ROOF.xp - ROOF.x0);
const NB = 72;
const BIN_W = (ROOF.x1 - ROOF.x0) / NB;
const CHIMNEY = { x: 507, top: 40, half: 9 };
const HILL_Y = 214;
const roofLine = (u) =>
  u <= ROOF.xp
    ? ROOF.yBase - (u - ROOF.x0) * ROOF_SLOPE
    : ROOF.yPeak + (u - ROOF.xp) * ROOF_SLOPE;
const GIFT_COLORS = [
  ['#ff4d4d', '#ffffff'],
  ['#3db6ff', '#ffe27a'],
  ['#ffd24a', '#d93b2b'],
  ['#5fd16a', '#ffffff'],
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const seg = (t, start, dur) => clamp((t - start) / dur, 0, 1);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createSnowEngine() {
  let W = 0;
  let H = 0;
  let B = 0; // ground baseline (bottom of what the visitor can see)
  let S = 1;
  let lite = false;
  let cols = 0;
  let clock = 0;
  let yard = null; // { x, y, k } top-left of the yard svg in canvas px, k = px per svg unit

  let noise = new Float32Array(0);
  let clearedAt = new Float32Array(0);
  let heights = new Float32Array(0);
  let smooth = new Float32Array(0);
  const roofCover = new Float32Array(NB);

  let flakes = [];
  let crystals = [];
  let particles = [];
  let gifts = [];
  let caps = []; // phone only: snow caps sitting on the search bar + buttons

  const ph = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU];

  const ptr = { on: false, have: false, x: 0, y: 0, px: 0, py: 0 };

  const rig = {
    phase: 'wait',
    t: 0,
    x: 0,
    wheel: 0,
    ballR: 0,
    ballRot: 0,
    spawnAcc: 0,
    dropAcc: 0,
    first: true,
  };

  const sl = {
    timer: 3.5,
    flying: false,
    t: 0,
    x: 0,
    y: 0,
    vx: 0,
    ang: 0,
    gifts: 0,
    giftT: 0,
    trail: 0,
  };

  /* ---------- geometry ---------- */
  const BL = () => 148 * S; // blade leading edge from tractor origin
  const rMax = () => 36 * S;
  const snowmanX = () => W - 100 * S;
  const ground = () => B - 3 * S;
  const startX = () => -BL() - 12 * S;
  const endX = () => snowmanX() - rMax() - BL() + 8 * S;
  const speed = () => clamp(W / 9, 45, 160);
  const mobile = () => W < 900;
  const cap = () => (lite ? 12 : 33) * S;
  const base = () => 5 * S;
  const zoom = () =>
    yard ? (mobile() ? clamp(yard.k * 0.9, 0.38, 1.05) : clamp(yard.k * 0.85, 0.55, 1.05)) : 0.8;

  const ux = (x) => (x - yard.x) / yard.k; // canvas -> svg units
  const sx = (u) => yard.x + u * yard.k; // svg -> canvas
  const sy = (v) => yard.y + v * yard.k;

  function buildFlakes() {
    const count = clamp(Math.round((W * H) / 8500), W < 900 ? 36 : 60, 190);
    flakes = [];
    for (let i = 0; i < count; i += 1) flakes.push(spawnFlake(true));
    crystals = [];
    const cc = clamp(Math.round(W / 170), 4, 14);
    for (let i = 0; i < cc; i += 1) {
      crystals.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 4.5 + Math.random() * 4.5,
        vy: 24 + Math.random() * 18,
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 1.2,
        ph: Math.random() * TAU,
        ux: 0,
        uy: 0,
      });
    }
  }

  function spawnFlake(anywhere) {
    const size = 1.4 + Math.pow(Math.random(), 1.7) * 3.2;
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -8 - Math.random() * 40,
      r: size,
      vy: 28 + size * 15 + Math.random() * 10,
      ph: Math.random() * TAU,
      sway: 6 + Math.random() * 12,
      ux: 0,
      uy: 0,
    };
  }

  function resetCycle(initial) {
    rig.phase = 'wait';
    rig.t = 0;
    rig.x = startX();
    rig.ballR = 0;
    rig.ballRot = 0;
    rig.first = initial;
    particles = particles.filter(
      (p) => p.kind !== 'spray' && p.kind !== 'drop' && p.kind !== 'ripple',
    );
  }

  function setYard(g) {
    yard =
      g && g.k > 0
        ? { x: g.x, y: g.y, k: g.k, u0: g.u0 ?? 8, u1: g.u1 ?? 612 }
        : null;
  }

  function setCaps(list) {
    caps = list || [];
  }

  function pointer(x, y) {
    if (x === null || x === undefined) {
      ptr.on = false;
      return;
    }
    ptr.on = true;
    ptr.x = x;
    ptr.y = y;
  }

  function resize(w, h, b) {
    const oldW = W;
    W = Math.max(1, w);
    H = Math.max(1, h);
    B = clamp(b || H, Math.min(H, 200), H);
    S = clamp(Math.min(H / 560, W / 1000), W < 900 ? 0.5 : 0.62, 1.25) * TRACTOR_SCALE;
    lite = W < 300;

    const n = Math.ceil(W / COL) + 2;
    const prevClear = clearedAt;
    const prevCols = cols;
    cols = n;
    noise = new Float32Array(n);
    clearedAt = new Float32Array(n);
    heights = new Float32Array(n);
    smooth = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const x = i * COL;
      noise[i] =
        0.9 +
        0.12 * Math.sin(x * 0.011 + ph[0]) +
        0.07 * Math.sin(x * 0.027 + ph[1]) +
        0.04 * Math.sin(x * 0.067 + ph[2]);
      if (prevCols) {
        const j = clamp(Math.round((i / n) * prevCols), 0, prevCols - 1);
        clearedAt[i] = prevClear[j];
      } else {
        clearedAt[i] = clock - FILL_TIME * 0.5;
      }
    }
    if (!prevCols) {
      for (let i = 0; i < NB; i += 1) roofCover[i] = 0.72 + Math.random() * 0.2;
    }

    buildFlakes();

    if (oldW > 0 && rig.phase !== 'wait') rig.x *= W / oldW;
    if (!prevCols) resetCycle(true);
    else if (rig.phase === 'wait') rig.x = startX();
  }

  /* ---------- simulation ---------- */
  function columnHeight(i) {
    const age = (clock - clearedAt[i]) / FILL_TIME;
    const grow = easeOutQuad(clamp(age, 0, 1));
    return base() + (cap() - base()) * noise[i] * grow;
  }

  function surfaceAt(x) {
    const i = clamp(Math.round(x / COL), 0, cols - 1);
    let s = B - heights[i];
    if (yard) {
      const u = ux(x);
      if (u > ROOF.x0 && u < ROOF.x1) s = Math.min(s, sy(roofLine(u)) - 1);
      else if (u > yard.u0 && u < yard.u1) s = Math.min(s, sy(HILL_Y));
    }
    return s;
  }

  function clearRange(x0, x1) {
    const i0 = clamp(Math.floor(x0 / COL), 0, cols - 1);
    const i1 = clamp(Math.ceil(x1 / COL), 0, cols - 1);
    for (let i = i0; i <= i1; i += 1) clearedAt[i] = clock;
  }

  function addParticle(p) {
    if (particles.length < 220) particles.push(p);
  }

  const roofMax = (u) => ROOF.yBase - roofLine(u) + 9;

  /* mouse: pushes snow around and wipes the roof / ground piles */
  function applyPointer(dt) {
    if (!ptr.on) {
      ptr.have = false;
      return;
    }
    if (!ptr.have) {
      ptr.px = ptr.x;
      ptr.py = ptr.y;
      ptr.have = true;
    }
    const dx = ptr.x - ptr.px;
    const dy = ptr.y - ptr.py;
    const moved = Math.hypot(dx, dy);
    ptr.px = ptr.x;
    ptr.py = ptr.y;

    const R = 90;
    const push = (list) => {
      for (let i = 0; i < list.length; i += 1) {
        const f = list[i];
        const ddx = f.x - ptr.x;
        const ddy = f.y - ptr.y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const k = 1 - d / R;
          f.ux += ((ddx / d) * 320 * k + dx * 5 * k) * dt * 8;
          f.uy += ((ddy / d) * 320 * k + dy * 5 * k) * dt * 8;
        }
      }
    };
    push(flakes);
    push(crystals);

    if (moved < 0.8) return;

    if (yard) {
      const RW = 44;
      for (let i = 0; i < NB; i += 1) {
        if (roofCover[i] <= 0) continue;
        const u = ROOF.x0 + (i + 0.5) * BIN_W;
        const bx = sx(u);
        if (Math.abs(bx - ptr.x) > RW) continue;
        const th = roofCover[i] * roofMax(u);
        const my = sy(roofLine(u) + th * 0.5);
        const d = Math.hypot(bx - ptr.x, my - ptr.y);
        if (d < RW) {
          roofCover[i] = Math.max(0, roofCover[i] - (moved / 65) * (1 - d / RW));
        }
      }
    }

    if (ptr.y > B - cap() - 50) {
      const a = Math.min(0.85, moved / 70);
      const i0 = clamp(Math.floor((ptr.x - 44) / COL), 0, cols - 1);
      const i1 = clamp(Math.ceil((ptr.x + 44) / COL), 0, cols - 1);
      for (let i = i0; i <= i1; i += 1) {
        const d = Math.abs(i * COL - ptr.x);
        if (d < 44) {
          const age = Math.min(clock - clearedAt[i], FILL_TIME);
          clearedAt[i] = clock - age * (1 - a * (1 - d / 44));
        }
      }
    }
  }

  function dropGift(first) {
    const Z = zoom();
    gifts.push({
      x: sl.x + 18 * Z,
      y: sl.y + 16 * Z,
      vx: sl.vx * (first ? 0.9 : 0.7),
      vy: 20,
      rot: Math.random() * TAU,
      spin: (Math.random() - 0.5) * 6,
      size: (12 + Math.random() * 5) * Z,
      c: GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)],
      state: 'fall',
      rest: 0,
    });
  }

  function sleighPath(x) {
    const Z = zoom();
    const enter = -240 * Z * (1 - easeOutCubic(clamp(sl.t / 1.4, 0, 1)));
    if (mobile()) {
      // phones: one steady lane across the top, just above the house sticker
      return 100 * Z + 3 + Math.sin(sl.t * 2.4) * 2 * Z + enter;
    }
    const cx = sx(440);
    const yTop = 118 * Z + 14; // keeps the whole sleigh inside the hero
    const yHouse = Math.max(yTop + 30, sy(ROOF.yPeak) - 112 * Z);
    const sigma = 0.12 * W + 60;
    return (
      yTop +
      (yHouse - yTop) * Math.exp(-Math.pow((x - cx) / sigma, 2)) +
      Math.sin(sl.t * 2.4) * 4 * Z +
      enter
    );
  }

  function updateSleigh(dt) {
    const Z = zoom();
    if (!sl.flying) {
      sl.timer -= dt;
      if (sl.timer <= 0) {
        sl.flying = true;
        sl.t = 0;
        sl.gifts = 0;
        sl.giftT = 0;
      }
      return;
    }
    sl.t += dt;
    const fly = mobile() ? 6 : SLEIGH_FLY;
    const xs = mobile() ? W * 0.42 : W * 0.34;
    sl.vx = (W + 200 * Z - xs) / fly;
    sl.x = xs + sl.vx * sl.t;
    sl.y = sleighPath(sl.x);
    sl.ang = Math.atan2(sleighPath(sl.x + 12) - sleighPath(sl.x - 12), 24) * 0.8;

    // gift drops: first one aimed at the chimney, then two more
    if (sl.gifts === 0) {
      const d = Math.max(20, sy(CHIMNEY.top) - (sl.y + 20 * Z));
      const tf = Math.sqrt((2 * d) / GRAVITY);
      if (sl.x >= sx(CHIMNEY.x) - 0.9 * sl.vx * tf) {
        dropGift(true);
        sl.gifts = 1;
        sl.giftT = 0;
      }
    } else if (sl.gifts < 3) {
      sl.giftT += dt;
      if (sl.giftT >= 0.5) {
        dropGift(false);
        sl.gifts += 1;
        sl.giftT = 0;
      }
    }

    // sparkle trail
    sl.trail += dt * 36;
    while (sl.trail >= 1) {
      sl.trail -= 1;
      addParticle({
        kind: Math.random() < 0.4 ? 'glint' : 'spark',
        x: sl.x - (30 + Math.random() * 30) * Z,
        y: sl.y + (Math.random() - 0.3) * 30 * Z,
        vx: -(10 + Math.random() * 30),
        vy: 10 + Math.random() * 30,
        g: 40,
        life: 0.7 + Math.random() * 0.6,
        max: 1.3,
        r: (1.2 + Math.random() * 1.8) * Z,
      });
    }

    if (sl.x > W + 200 * Z) {
      sl.flying = false;
      sl.timer = Math.max(0.5, SLEIGH_PERIOD - (mobile() ? 6 : SLEIGH_FLY));
    }
  }

  function burst(x, y, n, kind) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * TAU;
      const v = 30 + Math.random() * 70;
      addParticle({
        kind,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 30,
        g: 160,
        life: 0.5 + Math.random() * 0.4,
        max: 0.9,
        r: 1.4 + Math.random() * 1.8,
      });
    }
  }

  function updateGifts(dt) {
    for (let i = gifts.length - 1; i >= 0; i -= 1) {
      const g = gifts[i];
      if (g.state === 'fall') {
        g.vy += GRAVITY * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.rot += g.spin * dt;
        const u = ux(g.x);
        if (
          Math.abs(u - CHIMNEY.x) < CHIMNEY.half &&
          g.y >= sy(CHIMNEY.top) &&
          g.y < sy(CHIMNEY.top) + 30
        ) {
          burst(g.x, sy(CHIMNEY.top), 12, 'glint');
          gifts.splice(i, 1);
          continue;
        }
        let surf = B - base();
        if (u > ROOF.x0 + 6 && u < ROOF.x1 - 6) surf = sy(roofLine(u));
        else if (u > yard.u0 && u < yard.u1) surf = sy(HILL_Y);
        if (g.y + g.size * 0.5 >= surf) {
          g.y = surf - g.size * 0.5;
          g.state = 'rest';
          g.rest = 0;
          g.rot = u > ROOF.x0 && u < ROOF.x1 ? (u < ROOF.xp ? -1 : 1) * Math.atan(ROOF_SLOPE) : 0;
          burst(g.x, surf, 6, 'spark');
        }
        if (g.x > W + 40 || g.y > H + 40) gifts.splice(i, 1);
      } else {
        g.rest += dt;
        if (g.rest > 2.8) {
          burst(g.x, g.y, 8, 'glint');
          gifts.splice(i, 1);
        }
      }
    }
  }

  function update(dt) {
    clock += dt;

    for (let i = 0; i < cols; i += 1) heights[i] = columnHeight(i);

    applyPointer(dt);

    const dec = Math.exp(-2.4 * dt);
    for (let i = 0; i < flakes.length; i += 1) {
      const f = flakes[i];
      f.y += (f.vy + f.uy) * dt;
      f.x += (Math.sin(clock * 0.7 + f.ph) * f.sway + 7 + f.ux) * dt;
      f.ux *= dec;
      f.uy *= dec;
      if (f.x > W + 6) f.x = -6;
      if (f.x < -10) f.x = W + 6;
      if (f.y >= surfaceAt(f.x) - 1 || f.y > H + 20) {
        const n = spawnFlake(false);
        f.x = n.x;
        f.y = n.y;
        f.r = n.r;
        f.vy = n.vy;
        f.sway = n.sway;
        f.ux = 0;
        f.uy = 0;
      }
    }
    for (let i = 0; i < crystals.length; i += 1) {
      const c = crystals[i];
      c.y += (c.vy + c.uy) * dt;
      c.x += (Math.sin(clock * 0.5 + c.ph) * 10 + 5 + c.ux) * dt;
      c.ux *= dec;
      c.uy *= dec;
      c.rot += c.spin * dt;
      if (c.x > W + 10) c.x = -10;
      if (c.x < -14) c.x = W + 10;
      if (c.y >= surfaceAt(c.x) - 2 || c.y > H + 20) {
        c.y = -12;
        c.x = Math.random() * W;
        c.ux = 0;
        c.uy = 0;
      }
    }

    if (yard) {
      // roof slowly re-covers with fresh snow
      for (let i = 0; i < NB; i += 1) {
        roofCover[i] = Math.min(1, roofCover[i] + dt / ROOF_FILL);
      }
      // chimney smoke
      if (Math.random() < (mobile() ? 3.5 : 6) * dt) {
        const k = yard.k;
        addParticle({
          kind: 'csmoke',
          x: sx(CHIMNEY.x) + (Math.random() - 0.5) * 6 * k,
          y: sy(CHIMNEY.top - 4),
          vx: -(8 + Math.random() * 14) * k + Math.sin(clock * 0.9) * 6,
          vy: -(26 + Math.random() * 12) * k,
          g: 0,
          life: 3.6,
          max: 3.6,
          r: (4.5 + Math.random() * 2) * k,
        });
      }
      if (!lite) {
        updateSleigh(dt);
        updateGifts(dt);
      }
    }

    if (!lite) updateRig(dt);

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += (p.g || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'drop' && p.y >= p.gy) {
        particles.splice(i, 1);
        addParticle({
          kind: 'ripple',
          x: p.x,
          y: p.gy,
          vx: 0,
          vy: 0,
          g: 0,
          life: 0.55,
          max: 0.55,
          r: 2 * S,
        });
      }
    }
  }

  function updateRig(dt) {
    rig.t += dt;
    const bl = BL();
    const g = ground();

    if (rig.phase === 'wait') {
      rig.x = startX();
      if (rig.t >= (rig.first ? 2.5 : 5)) {
        rig.phase = 'drive';
        rig.t = 0;
        rig.first = false;
      }
      return;
    }

    if (rig.phase === 'drive') {
      const dx = speed() * dt;
      rig.x += dx;
      rig.wheel += dx / (24 * S);
      const p = clamp((rig.x - startX()) / (endX() - startX()), 0, 1);
      rig.ballR = lerp(4 * S, rMax(), Math.pow(p, 0.55));
      const bx = rig.x + bl + rig.ballR - 8 * S;
      rig.ballRot += dx / rig.ballR;
      clearRange(rig.x + bl - 30 * S, bx + rig.ballR + 14 * S);

      rig.spawnAcc += dt * 46;
      while (rig.spawnAcc >= 1) {
        rig.spawnAcc -= 1;
        const spx = rig.x + bl - 6 * S;
        if (spx > -10 && spx < W) {
          addParticle({
            kind: 'spray',
            x: spx,
            y: g - (8 + Math.random() * 20) * S,
            vx: 40 + Math.random() * 110,
            vy: -(40 + Math.random() * 110),
            g: 280,
            life: 0.55 + Math.random() * 0.35,
            max: 0.9,
            r: (1.2 + Math.random() * 1.8) * S,
          });
        }
      }

      if (rig.x >= endX()) {
        rig.x = endX();
        rig.ballR = rMax();
        clearRange(snowmanX() - rMax() - 6 * S, W + 10);
        rig.phase = 'build';
        rig.t = 0;
      }
    } else if (rig.phase === 'exit') {
      // never reverses: keeps driving forward, off the right edge
      const dx = speed() * dt;
      rig.x += dx;
      rig.wheel += dx / (24 * S);
    } else if (rig.phase === 'melt') {
      const m = clamp(rig.t / 3, 0, 1);
      rig.dropAcc += dt * (m < 0.9 ? 42 : 0);
      while (rig.dropAcc >= 1) {
        rig.dropAcc -= 1;
        const x = snowmanX() + (Math.random() - 0.5) * 70 * S * (1 + m * 0.4);
        const top = g - (2 * rMax() * (1 - m * 0.9) + 40 * S * (1 - m));
        addParticle({
          kind: 'drop',
          x,
          y: g - Math.random() * Math.max(6 * S, top > 0 ? g - top : 40 * S),
          gy: g - 2 * S,
          vx: (Math.random() - 0.5) * 12,
          vy: 10,
          g: 640,
          life: 2,
          max: 2,
          r: (1.6 + Math.random() * 1.4) * S,
        });
      }
    }

    // exhaust smoke while the tractor is on screen
    if (rig.x + bl > 0 && rig.x < W) {
      const rate = rig.phase === 'drive' || rig.phase === 'exit' ? 7 : 4;
      if (Math.random() < rate * dt) {
        addParticle({
          kind: 'smoke',
          x: rig.x + 87 * S,
          y: g - 82 * S,
          vx: -14 - Math.random() * 10,
          vy: -(22 + Math.random() * 10),
          g: 0,
          life: 1.6,
          max: 1.6,
          r: (3 + Math.random() * 2) * S,
        });
      }
    }

    if (rig.phase === 'build' && rig.t >= 3.9) {
      rig.phase = 'hold';
      rig.t = 0;
    } else if (rig.phase === 'hold' && rig.t >= 2.6) {
      rig.phase = 'melt';
      rig.t = 0;
      rig.dropAcc = 0;
    } else if (rig.phase === 'melt' && rig.t >= 3) {
      rig.phase = 'exit';
      rig.t = 0;
    } else if (rig.phase === 'exit' && rig.x > W + 30 * S) {
      resetCycle(false);
    }
  }

  /* ---------- drawing ---------- */
  function drawPile(ctx) {
    // smoothed heights (5-tap) so plow edges read as soft drifts
    for (let i = 0; i < cols; i += 1) {
      const a = heights[Math.max(0, i - 2)];
      const b = heights[Math.max(0, i - 1)];
      const c = heights[i];
      const d = heights[Math.min(cols - 1, i + 1)];
      const e = heights[Math.min(cols - 1, i + 2)];
      smooth[i] = (a + 2 * b + 3 * c + 2 * d + e) / 9;
    }

    // back layer (depth)
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < cols; i += 1) {
      const lift = (smooth[i] - base()) * 0.22 + 3 * S;
      const wob = Math.sin(i * 0.09 + ph[1]) * 1.2 * S;
      ctx.lineTo(i * COL, B - smooth[i] - lift - wob);
    }
    ctx.lineTo(W + COL * 2, H);
    ctx.closePath();
    ctx.fillStyle = '#d9e7f3';
    ctx.fill();

    // front layer
    const grad = ctx.createLinearGradient(0, B - cap() - 10 * S, 0, H);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#eef5fb');
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < cols; i += 1) {
      ctx.lineTo(i * COL, B - smooth[i]);
    }
    ctx.lineTo(W + COL * 2, H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < cols; i += 1) {
      const y = B - smooth[i];
      if (i === 0) ctx.moveTo(0, y);
      else ctx.lineTo(i * COL, y);
    }
    ctx.strokeStyle = 'rgba(150, 185, 215, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function drawBall(ctx, x, y, r, rot, squash = 1) {
    if (r <= 0.5) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, squash);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.65, '#eaf2fa');
    g.addColorStop(1, '#c6d9ea');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(140, 175, 208, 0.6)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.lineCap = 'round';
    for (let k = 0; k < 4; k += 1) {
      const a = rot + k * 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.45 + 0.13 * k), a, a + 0.9);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.strokeStyle = 'rgba(120, 155, 190, 0.7)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }

  /* snowman accessories (shared by the build + melt animations) */
  function faceAt(ctx, x, y3, r3, e) {
    const u = S * (r3 / (rMax() * 0.53));
    ctx.fillStyle = '#2b2a2e';
    ctx.beginPath();
    ctx.arc(x - r3 * 0.28, y3 - r3 * 0.2, 2.4 * u * e, 0, TAU);
    ctx.arc(x + r3 * 0.34, y3 - r3 * 0.2, 2.4 * u * e, 0, TAU);
    ctx.fill();
    for (let k = 0; k < 5; k += 1) {
      const a = 0.35 + k * 0.58;
      ctx.beginPath();
      ctx.arc(
        x + r3 * 0.05 + Math.cos(a) * r3 * 0.42,
        y3 + r3 * 0.12 + Math.sin(a) * r3 * 0.22,
        1.5 * u * e,
        0,
        TAU,
      );
      ctx.fill();
    }
  }

  function noseAt(ctx, x, y, r3, e) {
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(x + r3 * 0.08, y - 3 * S * e);
    ctx.lineTo(x + r3 * 0.08 + 17 * S * e, y + 2 * S);
    ctx.lineTo(x + r3 * 0.08, y + 3 * S * e);
    ctx.closePath();
    ctx.fill();
  }

  function scarfAt(ctx, x, sy2, wR, alpha, sway) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ff6418';
    ctx.lineWidth = 7 * S;
    ctx.beginPath();
    ctx.moveTo(x - wR * 0.8, sy2 - 1 * S);
    ctx.quadraticCurveTo(x, sy2 + 7 * S, x + wR * 0.8, sy2 - 1 * S);
    ctx.stroke();
    ctx.strokeStyle = '#4e8d43';
    ctx.lineWidth = 2 * S;
    ctx.beginPath();
    ctx.moveTo(x - wR * 0.6, sy2 + 1 * S);
    ctx.quadraticCurveTo(x, sy2 + 8 * S, x + wR * 0.6, sy2 + 1 * S);
    ctx.stroke();
    ctx.strokeStyle = '#ff6418';
    ctx.lineWidth = 6 * S;
    ctx.beginPath();
    ctx.moveTo(x - wR * 0.55, sy2 + 3 * S);
    ctx.quadraticCurveTo(x - wR * 0.8 + sway, sy2 + 14 * S, x - wR * 0.6 + sway, sy2 + 24 * S);
    ctx.stroke();
    ctx.restore();
  }

  function armsAt(ctx, x, y2, spread, len) {
    ctx.strokeStyle = '#6a4527';
    ctx.lineWidth = 3 * S;
    ctx.lineCap = 'round';
    const ay = y2 - 4 * S;
    ctx.beginPath();
    ctx.moveTo(x + spread, ay);
    ctx.lineTo(x + spread + len, ay - len * 0.55);
    ctx.moveTo(x + spread + len * 0.65, ay - len * 0.36);
    ctx.lineTo(x + spread + len * 0.78, ay - len * 0.8);
    ctx.moveTo(x - spread, ay);
    ctx.lineTo(x - spread - len, ay - len * 0.45);
    ctx.moveTo(x - spread - len * 0.6, ay - len * 0.27);
    ctx.lineTo(x - spread - len * 0.72, ay - len * 0.7);
    ctx.stroke();
  }

  function hatAt(ctx, x, hy, R3) {
    ctx.fillStyle = '#3f9a44';
    ctx.beginPath();
    ctx.moveTo(x - R3 * 0.9, hy + 6 * S);
    ctx.quadraticCurveTo(x - R3 * 0.9, hy - R3 * 1.0, x, hy - R3 * 1.0);
    ctx.quadraticCurveTo(x + R3 * 0.9, hy - R3 * 1.0, x + R3 * 0.9, hy + 6 * S);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b6f31';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - R3 * 0.98, hy, R3 * 1.96, 10 * S, 5 * S);
    else ctx.rect(x - R3 * 0.98, hy, R3 * 1.96, 10 * S);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,155,190,.7)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, hy - R3 * 1.0 - 3 * S, 5 * S, 0, TAU);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.stroke();
  }

  function buttonsAt(ctx, x, y2, r2, s) {
    ctx.fillStyle = '#2b2a2e';
    for (let k = 0; k < 3; k += 1) {
      ctx.beginPath();
      ctx.arc(x + 1 * S, y2 - r2 * 0.38 + k * r2 * 0.38, 2.6 * S * s, 0, TAU);
      ctx.fill();
    }
  }

  /* fully built snowman, with pop-in animation while tb < ~3.5 */
  function drawSnowmanBuild(ctx, tb) {
    const R1 = rMax();
    const R2 = R1 * 0.72;
    const R3 = R1 * 0.53;
    const g = ground();
    const x = snowmanX();
    const y1 = g - R1;
    const y2 = y1 - (R1 + R2) * 0.82;
    const y3 = y2 - (R2 + R3) * 0.82;

    drawBall(ctx, x, y1, R1, 0.6);

    const pm = seg(tb, 0.2, 0.7);
    if (pm > 0) {
      const e = easeOutBack(pm);
      drawBall(ctx, x, lerp(y1 - R1 * 0.4, y2, e), R2 * Math.max(0.05, e), 2.4);
    }
    const ph2 = seg(tb, 1.0, 0.7);
    if (ph2 > 0) {
      const e = easeOutBack(ph2);
      drawBall(ctx, x, lerp(y2 - R2 * 0.4, y3, e), R3 * Math.max(0.05, e), 1.1);
    }
    const pb = seg(tb, 1.7, 0.4);
    if (pb > 0) buttonsAt(ctx, x, y2, R2, pb);

    const ps = seg(tb, 2.0, 0.5);
    if (ps > 0) scarfAt(ctx, x, y3 + R3 * 0.82, R3, ps, Math.sin(clock * 2.2) * 2 * S);

    const pf = seg(tb, 1.75, 0.45);
    if (pf > 0) {
      const e = easeOutBack(pf);
      faceAt(ctx, x, y3, R3, e);
      noseAt(ctx, x, y3 - R3 * 0.02, R3, e);
    }
    const pa = seg(tb, 2.3, 0.5);
    if (pa > 0) armsAt(ctx, x, y2 - R2 * 0.15, R2 * 0.85, 34 * S * easeOutCubic(pa));

    const pt = seg(tb, 2.7, 0.8);
    if (pt > 0) {
      const e = easeOutBack(pt);
      hatAt(ctx, x, y3 - R3 * 0.62 - (1 - e) * 70 * S, R3);
    }
  }

  /* melting: balls sink into each other, drips fall, a puddle spreads */
  function pose(mm) {
    const R1 = rMax();
    const R2 = R1 * 0.72;
    const R3 = R1 * 0.53;
    const g = ground();
    const rx1 = R1 * (1 + 0.32 * easeOutCubic(mm));
    const ry1 = R1 * (1 - 0.93 * Math.pow(mm, 0.85));
    const r2 = R2 * clamp(1 - mm * 1.18, 0, 1);
    const r3 = R3 * clamp(1 - mm * 1.55, 0, 1);
    const y1 = g - ry1;
    const top1 = g - 2 * ry1;
    const y2 = top1 + 0.18 * ry1 - 0.82 * r2;
    const top2 = y2 - r2;
    const y3 = top2 + 0.18 * r2 - 0.82 * r3;
    return { R1, R2, R3, rx1, ry1, r2, r3, y1, y2, y3, g };
  }

  function drawPuddle(ctx, mm) {
    const x = snowmanX();
    const g = ground();
    const rx = 12 * S + 74 * S * easeOutCubic(mm);
    const ry = rx * 0.14;
    const a = 0.9 * (1 - sstep(0.82, 1, mm));
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.ellipse(x, g - 1.5 * S, rx, ry, 0, 0, TAU);
    ctx.fillStyle = 'rgba(138, 196, 242, 0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(80, 140, 200, 0.85)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.18, g - 2.5 * S, rx * 0.5, ry * 0.4, 0, Math.PI * 1.05, Math.PI * 1.9);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function drawSnowmanMelt(ctx, mm) {
    const x = snowmanX();
    const P = pose(mm);
    drawPuddle(ctx, mm);

    ctx.save();
    ctx.globalAlpha = 1 - sstep(0.82, 1, mm);

    drawBall(ctx, x, P.y1, P.rx1, 0.6, P.ry1 / P.rx1);
    if (P.r2 > 1) {
      drawBall(ctx, x, P.y2, P.r2, 2.4);
      buttonsAt(ctx, x, P.y2, P.r2, P.r2 / P.R2);
    }
    if (P.r3 > 1) drawBall(ctx, x, P.y3, P.r3, 1.1);

    // arms ride down on whatever is underneath
    armsAt(ctx, x, P.y2, Math.max(P.r2 * 0.85, 16 * S), 34 * S);
    // scarf + carrot + hat settle onto the puddle
    scarfAt(ctx, x, P.y3 + P.r3 * 0.82 + 4 * S, Math.max(P.r3, P.R3 * 0.55), 1, 0);
    const faceA = clamp(P.r3 / (P.R3 * 0.35), 0, 1);
    if (faceA > 0.05) {
      ctx.save();
      ctx.globalAlpha *= faceA;
      faceAt(ctx, x, P.y3, P.r3, 1);
      ctx.restore();
    }
    noseAt(ctx, x, P.y3 - P.r3 * 0.02, P.r3, 1);
    hatAt(ctx, x, P.y3 - P.r3 * 0.62, P.R3);

    ctx.restore();
  }

  /* dynamic snow blanket on the house roof */
  function drawRoofSnow(ctx) {
    if (!yard) return;
    const k = yard.k;
    const top = [];
    const bot = [];
    const cov = (i) => {
      const a = roofCover[Math.max(0, i - 1)];
      const b = roofCover[Math.min(NB - 1, i)];
      const c = roofCover[Math.min(NB - 1, i + 1)];
      return (a + 2 * b + c) / 4;
    };
    let any = false;
    for (let i = 0; i <= NB; i += 1) {
      const u = ROOF.x0 + i * BIN_W;
      const c = cov(i);
      if (c > 0.01) any = true;
      const th = c * roofMax(u) + (c > 0.05 ? Math.sin(u * 0.6 + ph[0]) * 1.8 * c : 0);
      const v = roofLine(u);
      top.push([sx(u), sy(v - 1.5)]);
      bot.push([sx(u), sy(v + Math.max(0, th))]);
    }
    if (!any) return;

    const path = (offset) => {
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i += 1) ctx.lineTo(top[i][0], top[i][1]);
      for (let i = bot.length - 1; i >= 0; i -= 1) ctx.lineTo(bot[i][0], bot[i][1] + offset);
      ctx.closePath();
    };
    path(3 * k);
    ctx.fillStyle = '#d3e2f0';
    ctx.fill();
    path(0);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160, 195, 225, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function wheel(ctx, cx, cy, r, angle, lugs) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = '#2a2a2e';
    ctx.fill();
    ctx.strokeStyle = '#17171a';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < lugs; i += 1) {
      const a = (i / lugs) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - 3.6), Math.sin(a) * (r - 3.6));
      ctx.lineTo(Math.cos(a) * (r + 1.2), Math.sin(a) * (r + 1.2));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, TAU);
    ctx.fillStyle = '#ffc94d';
    ctx.fill();
    ctx.strokeStyle = '#e0a21c';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = '#e0a21c';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * TAU;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, TAU);
    ctx.fillStyle = '#7a5a12';
    ctx.fill();
    ctx.restore();
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  function drawTractor(ctx) {
    const moving = rig.phase === 'drive' || rig.phase === 'exit';
    const bob = moving
      ? Math.sin(clock * 24) * 0.8 + Math.sin(clock * 10) * 0.5
      : Math.sin(clock * 13) * 0.5;
    ctx.save();
    ctx.translate(rig.x, ground() + bob * S);
    ctx.scale(S, S);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // blade arm (behind hood)
    ctx.fillStyle = '#5b6b7d';
    ctx.fillRect(108, -34, 22, 7);

    // exhaust
    ctx.fillStyle = '#3a3f47';
    rr(ctx, 84, -80, 6, 30, 2);
    ctx.fill();
    rr(ctx, 82, -83, 10, 5, 2);
    ctx.fill();

    // chassis
    ctx.fillStyle = '#34363b';
    rr(ctx, 18, -30, 96, 9, 4);
    ctx.fill();

    // round hood
    ctx.fillStyle = '#ff6418';
    rr(ctx, 54, -56, 66, 34, 14);
    ctx.fill();
    ctx.strokeStyle = '#b8420a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#e9530c';
    rr(ctx, 56, -34, 62, 10, 6);
    ctx.fill();
    // snow on the hood
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(62, -54);
    ctx.quadraticCurveTo(72, -64, 84, -57);
    ctx.quadraticCurveTo(98, -65, 112, -55);
    ctx.closePath();
    ctx.fill();

    // cab
    ctx.fillStyle = '#ff6418';
    rr(ctx, 8, -86, 54, 60, 14);
    ctx.fill();
    ctx.strokeStyle = '#b8420a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#cfe9f5';
    rr(ctx, 14, -80, 42, 32, 9);
    ctx.fill();
    ctx.strokeStyle = '#2f3b49';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // driver
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(35, -60, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3f9a44';
    ctx.beginPath();
    ctx.arc(35, -63, 10.4, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(35, -75, 3.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b2a2e';
    ctx.beginPath();
    ctx.arc(31, -60, 1.5, 0, TAU);
    ctx.arc(39, -60, 1.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#a2452d';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(35, -57, 3.4, 0.2, Math.PI - 0.2);
    ctx.stroke();
    // roof + snow
    ctx.fillStyle = '#2f3b49';
    rr(ctx, 3, -93, 64, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(5, -93);
    ctx.quadraticCurveTo(18, -104, 34, -95);
    ctx.quadraticCurveTo(50, -105, 65, -93);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,175,208,.7)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // fender + wheels
    ctx.strokeStyle = '#e9530c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(36, -24, 28, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    wheel(ctx, 36, -24, 24, rig.wheel, 12);
    wheel(ctx, 100, -13, 13, rig.wheel * 1.8, 9);

    // headlight glow
    const glow = ctx.createRadialGradient(122, -44, 1, 122, -44, 18);
    glow.addColorStop(0, 'rgba(255,225,130,.8)');
    glow.addColorStop(1, 'rgba(255,225,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(122, -44, 18, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(119, -44, 3.6, 0, TAU);
    ctx.fill();

    // little plow blade (front-most)
    ctx.fillStyle = '#4a5a6c';
    ctx.beginPath();
    ctx.moveTo(122, 0);
    ctx.quadraticCurveTo(140, -14, 130, -42);
    ctx.lineTo(141, -42);
    ctx.quadraticCurveTo(156, -14, 135, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2f3b49';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(130, -4);
    ctx.quadraticCurveTo(146, -16, 137, -38);
    ctx.stroke();
    ctx.fillStyle = '#17171a';
    ctx.fillRect(121, -3, 15, 3);

    ctx.restore();
  }

  function leg(ctx, x0, y0, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = '#2f2420';
    ctx.beginPath();
    ctx.arc(x2, y2, 3.4, 0, TAU);
    ctx.fill();
  }

  /* snow-covered flying reindeer (faces right) */
  function flyDeer(ctx, x, y, phase, rudolph) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.62, 0.62);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const sw = Math.sin(phase);

    ctx.strokeStyle = '#7a4c2b';
    ctx.lineWidth = 7;
    leg(ctx, 22, 8, 44 + sw * 6, 20 - sw * 3, 58 + sw * 6, 14);
    leg(ctx, -22, 8, -44 - sw * 6, 20 + sw * 3, -60 - sw * 6, 12);

    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d3c3ae';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-35, -6, 6, 5, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a8693a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 16, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e9cfa8';
    ctx.beginPath();
    ctx.ellipse(3, 8, 24, 6, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#9a6137';
    ctx.lineWidth = 7.5;
    leg(ctx, 14, 9, 36 - sw * 6, 22 + sw * 3, 52 - sw * 6, 16);
    leg(ctx, -14, 9, -38 + sw * 6, 22 - sw * 3, -54 + sw * 6, 14);

    ctx.strokeStyle = '#a8693a';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(24, -6);
    ctx.quadraticCurveTo(34, -14, 40, -26);
    ctx.stroke();

    // antlers
    ctx.strokeStyle = '#6a4527';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(44, -38);
    ctx.bezierCurveTo(40, -52, 46, -60, 42, -70);
    ctx.moveTo(43, -52);
    ctx.bezierCurveTo(36, -56, 32, -60, 29, -60);
    ctx.moveTo(45, -60);
    ctx.bezierCurveTo(52, -64, 55, -68, 55, -72);
    ctx.moveTo(50, -38);
    ctx.bezierCurveTo(52, -52, 60, -58, 62, -68);
    ctx.moveTo(54, -52);
    ctx.bezierCurveTo(60, -54, 65, -58, 68, -58);
    ctx.stroke();

    // head
    ctx.fillStyle = '#a8693a';
    ctx.beginPath();
    ctx.ellipse(46, -30, 12, 9.5, -0.18, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e0b88c';
    ctx.beginPath();
    ctx.ellipse(56, -27, 8, 6, 0, 0, TAU);
    ctx.fill();
    if (rudolph) {
      ctx.fillStyle = 'rgba(255,45,45,.35)';
      ctx.beginPath();
      ctx.arc(62, -27, 8 + Math.sin(clock * 8) * 1.2, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = rudolph ? '#ff2d2d' : '#2b2220';
    ctx.beginPath();
    ctx.arc(62, -27, 3.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1f1a18';
    ctx.beginPath();
    ctx.arc(49, -33, 2.1, 0, TAU);
    ctx.fill();

    // scarf
    ctx.strokeStyle = '#ff6418';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(30, -10);
    ctx.quadraticCurveTo(38, -6, 44, -16);
    ctx.stroke();

    // snow on back, head and antler tips
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d0e1f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-24, -11);
    ctx.quadraticCurveTo(-8, -26, 8, -18);
    ctx.quadraticCurveTo(22, -26, 30, -11);
    ctx.quadraticCurveTo(6, -15, -6, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(45, -38, 7, 3, -0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    [
      [42, -70],
      [55, -72],
      [62, -68],
      [29, -60],
      [68, -58],
    ].forEach(([px, py]) => {
      ctx.moveTo(px + 3.2, py);
      ctx.arc(px, py, 3.2, 0, TAU);
    });
    ctx.fill();
    ctx.restore();
  }

  function drawSleigh(ctx) {
    if (!sl.flying) return;
    const Z = zoom();
    ctx.save();
    ctx.translate(sl.x, sl.y);
    ctx.rotate(sl.ang);
    ctx.scale(Z, Z);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const flap = clock * 9;
    flyDeer(ctx, 232, -46, flap, true);
    flyDeer(ctx, 150, -36, flap + 1.3, false);

    // reins
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(64, -26);
    ctx.quadraticCurveTo(100, -22, 146, -34);
    ctx.moveTo(146, -34);
    ctx.quadraticCurveTo(190, -34, 226, -44);
    ctx.stroke();

    // runner
    ctx.strokeStyle = '#e8b630';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-64, -2);
    ctx.lineTo(60, 2);
    ctx.quadraticCurveTo(84, 2, 80, -16);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-28, -8);
    ctx.lineTo(-28, 0);
    ctx.moveTo(30, -8);
    ctx.lineTo(30, 1);
    ctx.stroke();

    // sack of gifts
    ctx.fillStyle = '#8d5a34';
    ctx.beginPath();
    ctx.ellipse(-44, -46, 16, 17, -0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff4d4d';
    ctx.fillRect(-52, -68, 9, 9);
    ctx.fillStyle = '#3db6ff';
    ctx.fillRect(-40, -70, 9, 9);

    // sleigh body
    ctx.fillStyle = '#d6302a';
    ctx.beginPath();
    ctx.moveTo(-58, -8);
    ctx.lineTo(-56, -36);
    ctx.quadraticCurveTo(-52, -44, -38, -42);
    ctx.lineTo(40, -36);
    ctx.quadraticCurveTo(66, -34, 74, -16);
    ctx.quadraticCurveTo(68, -8, 56, -8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 3;
    ctx.stroke();

    // santa
    ctx.fillStyle = '#e8292a';
    ctx.beginPath();
    ctx.ellipse(-8, -50, 17, 15, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-25, -46, 34, 4);
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(-6, -72, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(-3, -66, 9, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b2a2e';
    ctx.beginPath();
    ctx.arc(-1, -75, 1.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e8292a';
    ctx.beginPath();
    ctx.moveTo(-17, -77);
    ctx.quadraticCurveTo(-10, -100, -2, -98);
    ctx.lineTo(5, -77);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-18, -79, 25, 5);
    ctx.beginPath();
    ctx.arc(-2, -99, 4, 0, TAU);
    ctx.fill();
    // waving arm
    const wave = Math.sin(clock * 6) * 0.4;
    ctx.strokeStyle = '#e8292a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(6, -52);
    ctx.lineTo(6 + Math.cos(-0.9 + wave) * 22, -52 + Math.sin(-0.9 + wave) * 22);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(6 + Math.cos(-0.9 + wave) * 24, -52 + Math.sin(-0.9 + wave) * 24, 4, 0, TAU);
    ctx.fill();

    // snow on the sleigh
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d0e1f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-56, -38);
    ctx.quadraticCurveTo(-30, -50, -4, -40);
    ctx.quadraticCurveTo(24, -48, 44, -37);
    ctx.quadraticCurveTo(10, -38, -20, -37);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawGifts(ctx) {
    for (let i = 0; i < gifts.length; i += 1) {
      const g = gifts[i];
      const a = g.state === 'rest' ? 1 - sstep(2.2, 2.8, g.rest) : 1;
      const s = g.size;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot);
      ctx.fillStyle = g.c[0];
      ctx.strokeStyle = 'rgba(0,0,0,.25)';
      ctx.lineWidth = 1;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.fillStyle = g.c[1];
      ctx.fillRect(-s * 0.09, -s / 2, s * 0.18, s);
      ctx.fillRect(-s / 2, -s * 0.09, s, s * 0.18);
      ctx.beginPath();
      ctx.arc(-s * 0.18, -s * 0.58, s * 0.2, 0, TAU);
      ctx.arc(s * 0.18, -s * 0.58, s * 0.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* phone only: fluffy snow caps resting on the search bar and buttons */
  function drawCaps(ctx) {
    if (!mobile() || !caps.length) return;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(150, 185, 215, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    for (let i = 0; i < caps.length; i += 1) {
      const c = caps[i];
      const x0 = c.x + 9;
      const x1 = c.x + c.w - 9;
      const y = c.y;
      ctx.beginPath();
      ctx.moveTo(x0, y + 3);
      for (let px = x0; px <= x1; px += 3) {
        const bump = 3 + 3.4 * Math.abs(Math.sin(px * 0.085 + i * 1.7 + ph[2]));
        ctx.lineTo(px, y - bump);
      }
      ctx.lineTo(x1, y + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawParticles(ctx) {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const k = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'smoke') {
        ctx.globalAlpha = 0.5 * k;
        ctx.fillStyle = '#aab5c3';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + (1 - k) * 2.4), 0, TAU);
        ctx.fill();
      } else if (p.kind === 'csmoke') {
        ctx.globalAlpha = 0.62 * Math.min(1, k * 1.6) * Math.min(1, (1 - k) * 8 + 0.2);
        ctx.fillStyle = '#b4bfcc';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + (1 - k) * 3.4), 0, TAU);
        ctx.fill();
      } else if (p.kind === 'glint') {
        ctx.globalAlpha = k;
        ctx.fillStyle = '#ffd24a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'drop') {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = 'rgba(120, 185, 240, 1)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r * 0.75, p.r * 1.3, 0, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ripple') {
        const r = p.r + (1 - k) * 12 * S;
        ctx.globalAlpha = k;
        ctx.strokeStyle = 'rgba(90, 150, 205, 0.9)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.25, 0, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = k;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(120,165,210,.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(120,165,210,.7)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFlakes(ctx) {
    const layers = [
      { min: 0, max: 2.2, a: 0.75 },
      { min: 2.2, max: 3.3, a: 0.92 },
      { min: 3.3, max: 99, a: 1 },
    ];
    ctx.strokeStyle = 'rgba(110, 155, 205, 0.8)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#ffffff';
    for (let l = 0; l < layers.length; l += 1) {
      const L = layers[l];
      ctx.globalAlpha = L.a;
      ctx.beginPath();
      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        if (f.r >= L.min && f.r < L.max) {
          ctx.moveTo(f.x + f.r, f.y);
          ctx.arc(f.x, f.y, f.r, 0, TAU);
        }
      }
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(120, 165, 215, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < crystals.length; i += 1) {
      const c = crystals[i];
      for (let k = 0; k < 3; k += 1) {
        const a = c.rot + (k * Math.PI) / 3;
        ctx.moveTo(c.x - Math.cos(a) * c.r, c.y - Math.sin(a) * c.r);
        ctx.lineTo(c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r);
      }
    }
    ctx.stroke();
  }

  function draw(ctx) {
    if (!W) return;
    drawRoofSnow(ctx);
    drawPile(ctx);

    if (!lite) {
      if (rig.phase === 'build') drawSnowmanBuild(ctx, rig.t);
      else if (rig.phase === 'hold') drawSnowmanBuild(ctx, 10);
      else if (rig.phase === 'melt') drawSnowmanMelt(ctx, clamp(rig.t / 3, 0, 1));

      if (rig.phase === 'drive') {
        const bx = rig.x + BL() + rig.ballR - 8 * S;
        drawBall(ctx, bx, ground() - rig.ballR + 2 * S, rig.ballR, rig.ballRot);
      }
      if (rig.phase !== 'wait' && rig.x + BL() > -20 && rig.x < W + 10) drawTractor(ctx);
    }

    drawCaps(ctx);
    drawParticles(ctx);
    if (!lite) {
      drawGifts(ctx);
      drawSleigh(ctx);
    }
    drawFlakes(ctx);
  }

  /* run ahead so a static frame (reduced motion) shows the finished scene */
  function warm() {
    let guard = 0;
    while (guard < 2000 && !(rig.phase === 'hold' && rig.t > 1.5)) {
      update(0.05);
      guard += 1;
      if (lite && guard > 300) break;
    }
    particles = particles.filter((p) => p.kind === 'csmoke');
    gifts = [];
    sl.flying = false;
  }

  return {
    resize,
    update,
    draw,
    warm,
    setYard,
    setCaps,
    pointer,
    get width() {
      return W;
    },
    get height() {
      return H;
    },
    get state() {
      return {
        phase: rig.phase,
        t: rig.t,
        x: rig.x,
        clock,
        sleigh: sl.flying ? sl.x : null,
        gifts: gifts.length,
      };
    },
  };
}
