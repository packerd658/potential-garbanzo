// Procedural 3/4-view body: a flat, five-sided rocky carapace with five legs
// spaced evenly around it. Each leg has one elbow and ends in a
// three-fingered hand he walks on. No head, no eyes: mood is posture, leg
// motion and the glow of the voice vent on top of the shell.
//
// Everything is real 3D (x right, y up, z toward viewer) projected to a
// slightly-from-above camera, and drawn without SVG filters so it stays
// smooth on an old phone.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

// camera
const CX = 200, H0 = 262, KZ = 0.32, KY = 0.95;
const proj = (p) => {
  const s = 1 + p[2] * 0.0012;
  return [CX + p[0] * s, H0 + (p[2] * KZ - p[1] * KY) * s];
};
const f1 = (n) => n.toFixed(1);

// body geometry
const UPPER = 120, FORE = 125;
const HIP_R = 80, HIP_Y = 10, FOOT_R = 178;
const LEG_ANG = [0, 1, 2, 3, 4].map((i) => ((90 + i * 72) * Math.PI) / 180); // leg 0 points at the viewer
const WAVE_LEG = 4;  // front-right
const PONDER_LEG = 1; // front-left

const MOODS = {
  idle:      { height: 88, bounce: 2,   speed: 1.2,  tap: 0,    tilt: 0,   sway: 7,  shake: 0, glow: "#f2b25c" },
  happy:     { height: 96, bounce: 6,   speed: 3.2,  tap: 0.18, tilt: 3,   sway: 10, shake: 0, glow: "#ffd45c" },
  excited:   { height: 106, bounce: 10,  speed: 5.5,  tap: 0.35, tilt: 6,   sway: 16, shake: 0, glow: "#ffe86b" },
  curious:   { height: 94, bounce: 1.5, speed: 1.4,  tap: 0,    tilt: 12,  sway: 4,  shake: 0, glow: "#7fd6ff", lift: 1 },
  sad:       { height: 62,  bounce: 1.5, speed: 0.7,  tap: 0,    tilt: -7,  sway: 2,  shake: 0, glow: "#7f8fb5" },
  alarm:     { height: 100, bounce: 4,   speed: 8,    tap: 0.25, tilt: 0,   sway: 3,  shake: 3, glow: "#ff5640" },
  sleepy:    { height: 48,  bounce: 1.5, speed: 0.45, tap: 0,    tilt: -4,  sway: 0,  shake: 0, glow: "#4a5470" },
  bored:     { height: 76, bounce: 1,   speed: 0.6,  tap: 0,    tilt: 5,   sway: 10, shake: 0, glow: "#9a8fd0" },
  hungry:    { height: 64, bounce: 1.5, speed: 0.8,  tap: 0,    tilt: -6,  sway: 2,  shake: 0, glow: "#e8a54b" },
  listening: { height: 100, bounce: 1,   speed: 1.5,  tap: 0,    tilt: -9,  sway: 3,  shake: 0, glow: "#5ff0d0" },
};

// seeded random so the rock looks the same every launch
let seed = 20;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---- carapace mesh: three rings of 10 verts (5 corners + 5 edge midpoints) + cap
function buildShell() {
  const ring = (r, y, jit, pinch) => {
    const out = [];
    for (let k = 0; k < 10; k++) {
      // corners sit between the legs
      const a = ((90 + 36 + k * 36) * Math.PI) / 180;
      const rr = r * (k % 2 ? pinch : 1) * (1 + (rnd() - 0.5) * jit);
      out.push([Math.cos(a) * rr, y + (rnd() - 0.5) * jit * 20, Math.sin(a) * rr]);
    }
    return out;
  };
  const bottom = ring(84, 0, 0.16, 0.86);
  const rim = ring(104, 26, 0.22, 0.82);
  const dome = ring(64, 52, 0.3, 0.86);
  const cap = [0, 64, 0];
  const verts = [...bottom, ...rim, ...dome, cap];
  const B = 0, R = 10, D = 20, C = 30;
  const faces = [];
  for (let k = 0; k < 10; k++) {
    const n = (k + 1) % 10;
    faces.push([B + k, B + n, R + n, R + k]); // skirt
    faces.push([R + k, R + n, D + n, D + k]); // shoulder
    faces.push([D + k, D + n, C]);            // cap
  }
  const tints = faces.map(() => 0.85 + rnd() * 0.3);
  // mineral speckles on the dome
  const specks = [];
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * 70;
    const y = r < 62 ? 64 - (r / 64) * 12 : 52 - ((r - 62) / 40) * 26;
    specks.push({ p: [Math.cos(a) * r, y + 0.5, Math.sin(a) * r], s: 0.8 + rnd() * 1.8, c: rnd() < 0.5 ? "#cdbba2" : "#2a221c" });
  }
  // a couple of cracks across the top
  const cracks = [
    [[-50, 56, -12], [-24, 62, -5], [-8, 63, 13], [10, 60, 31]],
    [[40, 56, -28], [52, 50, -48], [74, 38, -56]],
    [[26, 62, 10], [54, 54, 18], [84, 36, 22]],
  ];
  return { verts, faces, tints, specks, cracks };
}

const LIGHT = (() => { const v = [-0.45, 0.85, 0.35]; const m = Math.hypot(...v); return v.map((x) => x / m); })();
const BASE = [106, 93, 80]; // rock brown-grey

export class Body {
  constructor(container) {
    this.svg = el("svg", { viewBox: "0 45 400 290", class: "rocky-svg" }, container);
    const defs = el("defs", {}, this.svg);
    defs.innerHTML = `
      <radialGradient id="shadowGrad"><stop offset="0%" stop-color="#000" stop-opacity=".55"/><stop offset="100%" stop-color="#000" stop-opacity="0"/></radialGradient>
      <radialGradient id="ventGrad"><stop offset="0%" stop-color="var(--glow)" stop-opacity="1"/><stop offset="100%" stop-color="var(--glow)" stop-opacity="0"/></radialGradient>`;

    this.shadow = el("ellipse", { fill: "url(#shadowGrad)" }, this.svg);
    this.backLegs = el("g", {}, this.svg);
    this.shellG = el("g", { "stroke-linejoin": "round" }, this.svg);
    this.topG = el("g", {}, this.svg);
    this.frontLegs = el("g", {}, this.svg);
    this.fx = el("g", {}, this.svg);

    this.mesh = buildShell();
    this.facePaths = this.mesh.faces.map(() => el("path", { "stroke-width": 0.8 }, this.shellG));
    this.crackPaths = this.mesh.cracks.map(() => el("path", { class: "crack" }, this.topG));
    this.speckEls = this.mesh.specks.map((s) => el("circle", { r: s.s, fill: s.c, opacity: 0.55 }, this.topG));
    this.ventGlow = el("ellipse", { fill: "url(#ventGrad)", opacity: 0.3 }, this.topG);
    this.vent = el("ellipse", { fill: "#16120f", stroke: "#2a231d", "stroke-width": 1.5 }, this.topG);
    this.ventCore = el("ellipse", { opacity: 0.4 }, this.topG);

    this.legs = LEG_ANG.map((ang, i) => {
      const g = el("g", {});
      const upper = el("path", { class: "leg upper" }, g);
      const fore = el("path", { class: "leg fore" }, g);
      const elbow = el("circle", { class: "joint" }, g);
      const wrist = el("circle", { class: "joint" }, g);
      const fingers = [0, 1, 2].map(() => el("path", { class: "finger" }, g));
      return { i, ang, g, upper, fore, elbow, wrist, fingers, wave: 0, front: null };
    });

    this.zzz = el("text", { x: CX + 70, y: 110, class: "zzz", opacity: 0 }, this.fx);
    this.zzz.textContent = "z z z";

    this.mood = "idle";
    this.cur = { ...MOODS.idle };
    this.level = 0;
    this.waveUntil = 0;
    this.pokeAt = -1e9;
    this.t0 = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  setMood(m) {
    if (!MOODS[m]) m = "idle";
    this.mood = m;
    document.documentElement.dataset.mood = m;
  }

  note(midi) {
    this.level = 1;
    const g = el("g", { transform: `translate(${f1(this.ventX)},${f1(this.ventY)})` }, this.fx);
    const ring = el("ellipse", { cx: 0, cy: 0, rx: 18, ry: 7, class: "ring", stroke: MOODS[this.mood].glow }, g);
    ring.style.setProperty("--s", 2 + ((midi % 12) / 12) * 2.5);
    setTimeout(() => g.remove(), 1100);
  }

  wave(seconds = 2.5) { this.waveUntil = performance.now() + seconds * 1000; }
  poke() { this.pokeAt = performance.now(); }

  _loop(now) {
    const t = (now - this.t0) / 1000;
    const target = MOODS[this.mood];
    for (const k of ["height", "bounce", "speed", "tap", "tilt", "sway", "shake"]) this.cur[k] += (target[k] - this.cur[k]) * 0.06;
    const c = this.cur;
    this.level *= 0.9;

    const sp = (now - this.pokeAt) / 1000;
    const poke = sp < 0.6 ? Math.sin(sp * Math.PI * 5) * (1 - sp / 0.6) * 9 : 0;

    // body pose
    const by = c.height + Math.sin(t * c.speed * 2) * c.bounce * 0.5 - this.level * 3 - poke;
    const bx = Math.sin(t * 0.37) * 5 + (c.shake ? Math.sin(t * 60) * c.shake : 0);
    const yaw = ((Math.sin(t * 0.31) * c.sway + (c.shake ? Math.sin(t * 41) * 2 : 0)) * Math.PI) / 180;
    const pitch = ((c.tilt + Math.sin(t * 0.5) * 1.5 + poke * 0.4) * Math.PI) / 180;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), spi = Math.sin(pitch);
    const squash = 1 + this.level * 0.04;
    const toWorld = ([x, y, z]) => {
      y *= squash;
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const y2 = y * cp - z1 * spi, z2 = y * spi + z1 * cp;
      return [x1 + bx, y2 + by, z2];
    };
    const yawOnly = ([x, y, z]) => [x * cy + z * sy + bx * 0.5, y, -x * sy + z * cy];

    // ---- shell
    const W = this.mesh.verts.map(toWorld);
    const P = W.map(proj);
    const order = this.mesh.faces.map((f, idx) => {
      const z = f.reduce((s, v) => s + W[v][2], 0) / f.length;
      return [idx, z];
    }).sort((a, b) => a[1] - b[1]);
    order.forEach(([idx], k) => {
      const f = this.mesh.faces[idx];
      const path = this.facePaths[idx];
      // back-face cull using projected winding
      const [a, b, d] = [P[f[0]], P[f[1]], P[f[2]]];
      const cross = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      if (cross < 0) { path.setAttribute("d", ""); return; }
      // lambert shading from the 3D normal
      const u = W[f[1]].map((v, j) => v - W[f[0]][j]);
      const v = W[f[2]].map((v, j) => v - W[f[0]][j]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const m = Math.hypot(...n) || 1;
      const lam = Math.max(0, -(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / m);
      const lum = (0.3 + 0.85 * lam) * this.mesh.tints[idx];
      const col = `rgb(${BASE.map((ch) => Math.min(255, ch * lum) | 0).join(",")})`;
      path.setAttribute("fill", col);
      path.setAttribute("stroke", col); // hide seams between facets
      path.setAttribute("d", "M" + f.map((vi) => f1(P[vi][0]) + "," + f1(P[vi][1])).join("L") + "Z");
      this.shellG.appendChild(path); // painter's order
    });

    this.mesh.specks.forEach((s, i) => {
      const [x, y] = proj(toWorld(s.p));
      this.speckEls[i].setAttribute("cx", f1(x)); this.speckEls[i].setAttribute("cy", f1(y));
    });
    this.mesh.cracks.forEach((cr, i) => {
      this.crackPaths[i].setAttribute("d", "M" + cr.map((p) => proj(toWorld(p)).map(f1).join(",")).join("L"));
    });

    // voice vent on top
    const vc = proj(toWorld([0, 64.5, 0]));
    const vx = proj(toWorld([17, 64.5, 0])), vz = proj(toWorld([0, 64.5, 17]));
    const rx = Math.hypot(vx[0] - vc[0], vx[1] - vc[1]), ry = Math.hypot(vz[0] - vc[0], vz[1] - vc[1]);
    [this.vent, this.ventCore, this.ventGlow].forEach((e, i) => {
      const k = [1, 0.6, 2.6][i];
      e.setAttribute("cx", f1(vc[0])); e.setAttribute("cy", f1(vc[1]));
      e.setAttribute("rx", f1(rx * k)); e.setAttribute("ry", f1(ry * k));
    });
    this.ventX = vc[0]; this.ventY = vc[1];
    this.ventCore.setAttribute("fill", target.glow);
    const listenPulse = this.mood === "listening" ? 0.35 + 0.35 * Math.sin(t * 6) : 0;
    this.ventGlow.setAttribute("opacity", (0.3 + this.level * 0.7 + listenPulse).toFixed(2));
    this.ventCore.setAttribute("opacity", (0.4 + this.level * 0.6).toFixed(2));

    // ---- legs
    const waving = now < this.waveUntil;
    for (const L of this.legs) {
      const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
      const hip = toWorld([ca * HIP_R, HIP_Y, sa * HIP_R]);

      // where the hand wants to be
      const phase = t * c.speed * 2 + L.i * 2.3;
      const tap = Math.max(0, Math.sin(phase)) * c.tap * 55;
      let foot = yawOnly([ca * (FOOT_R - tap * 0.3), tap, sa * (FOOT_R - tap * 0.3)]);

      const want = (waving && L.i === WAVE_LEG) || (target.lift && L.i === PONDER_LEG);
      L.wave += ((want ? 1 : 0) - L.wave) * 0.08;
      if (L.wave > 0.01) {
        let goal;
        if (waving && L.i === WAVE_LEG) {
          const s = Math.sin(t * 9);
          goal = yawOnly([ca * 150 - sa * s * 30, 205 + Math.cos(t * 9) * 8, sa * 150 + ca * s * 30]);
        } else {
          goal = yawOnly([ca * 100, by + 30, sa * 100 + 30]); // hand raised in thought
        }
        foot = foot.map((v, j) => v + (goal[j] - v) * L.wave);
      }

      // 2-bone IK in the vertical plane through hip and hand; elbow goes up
      const dx = foot[0] - hip[0], dz = foot[2] - hip[2];
      let du = Math.hypot(dx, dz) || 0.001;
      const ux = dx / du, uz = dz / du;
      const dv = foot[1] - hip[1];
      let d = Math.hypot(du, dv);
      d = Math.min(Math.max(d, Math.abs(UPPER - FORE) + 1), UPPER + FORE - 0.5);
      const base = Math.atan2(dv, du);
      const alpha = Math.acos(Math.min(1, Math.max(-1, (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d))));
      const e1 = base + alpha, e2 = base - alpha;
      const ea = Math.sin(e1) > Math.sin(e2) ? e1 : e2;
      const eu = Math.cos(ea) * UPPER, ev = Math.sin(ea) * UPPER;
      const elbow = [hip[0] + ux * eu, hip[1] + ev, hip[2] + uz * eu];

      const H = proj(hip), E = proj(elbow), F = proj(foot);
      const depth = 1 + ((hip[2] + foot[2]) / 2) * 0.0013;
      L.upper.setAttribute("d", `M${f1(H[0])},${f1(H[1])}L${f1(E[0])},${f1(E[1])}`);
      L.fore.setAttribute("d", `M${f1(E[0])},${f1(E[1])}L${f1(F[0])},${f1(F[1])}`);
      L.upper.setAttribute("stroke-width", f1(17 * depth));
      L.fore.setAttribute("stroke-width", f1(12 * depth));
      L.elbow.setAttribute("cx", f1(E[0])); L.elbow.setAttribute("cy", f1(E[1])); L.elbow.setAttribute("r", f1(9.5 * depth));
      L.wrist.setAttribute("cx", f1(F[0])); L.wrist.setAttribute("cy", f1(F[1])); L.wrist.setAttribute("r", f1(6.5 * depth));

      // three fingers: knuckles on the floor splayed outward; spread up when waving
      const fa = Math.atan2(foot[2], foot[0] - bx * 0.5);
      L.fingers.forEach((fe, j) => {
        const a = fa + (j - 1) * (0.62 + L.wave * 0.3);
        const lift = L.wave * 16;
        const mid = [foot[0] + Math.cos(a) * 9, foot[1] + 5 + lift * 0.5, foot[2] + Math.sin(a) * 9];
        const tip = [foot[0] + Math.cos(a) * 17, foot[1] + lift, foot[2] + Math.sin(a) * 17];
        const M = proj(mid), T = proj(tip);
        fe.setAttribute("d", `M${f1(F[0])},${f1(F[1])}L${f1(M[0])},${f1(M[1])}L${f1(T[0])},${f1(T[1])}`);
        fe.setAttribute("stroke-width", f1(5.5 * depth));
      });

      // legs whose hip is behind the body's centre go behind the shell
      const front = hip[2] > -10;
      if (front !== L.front) { L.front = front; (front ? this.frontLegs : this.backLegs).appendChild(L.g); }
    }

    // shadow shrinks as he crouches
    const sc = proj([bx * 0.5, 0, 0]);
    this.shadow.setAttribute("cx", f1(sc[0])); this.shadow.setAttribute("cy", f1(sc[1] + 4));
    this.shadow.setAttribute("rx", f1(200 + c.height * 0.1)); this.shadow.setAttribute("ry", f1(84));
    this.zzz.setAttribute("opacity", this.mood === "sleepy" ? (0.4 + 0.4 * Math.sin(t)).toFixed(2) : 0);
    this.zzz.setAttribute("y", f1(110 + Math.sin(t * 0.8) * 6));

    requestAnimationFrame(this._loop);
  }
}
