// Procedural SVG body: a rocky carapace on five jointed legs.
// No face — mood is shown through posture, leg motion and the glow of the
// voice vent on top of the shell.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

const FLOOR = 300;
const CX = 200;
const HIPS = [-72, -38, 0, 38, 72]; // x offsets on the underside of the shell
const FEET = [-158, -88, 6, 88, 158];
const UPPER = 78, LOWER = 74;

const MOODS = {
  idle:      { height: 0,   bounce: 3,  speed: 1.2, tap: 0,    tilt: 0,  shake: 0, glow: "#f2b25c" },
  happy:     { height: -8,  bounce: 7,  speed: 3.2, tap: 0.18, tilt: 0,  shake: 0, glow: "#ffd45c" },
  excited:   { height: -14, bounce: 12, speed: 5.5, tap: 0.35, tilt: 4,  shake: 0, glow: "#ffe86b" },
  curious:   { height: -6,  bounce: 2,  speed: 1.5, tap: 0,    tilt: 9,  shake: 0, glow: "#7fd6ff", lift: 1 },
  sad:       { height: 26,  bounce: 2,  speed: 0.7, tap: 0,    tilt: -3, shake: 0, glow: "#7f8fb5" },
  alarm:     { height: -10, bounce: 4,  speed: 8,   tap: 0.25, tilt: 0,  shake: 3, glow: "#ff5640" },
  sleepy:    { height: 40,  bounce: 2,  speed: 0.45,tap: 0,    tilt: -2, shake: 0, glow: "#4a5470" },
  listening: { height: -10, bounce: 1.5,speed: 1.5, tap: 0,    tilt: -6, shake: 0, glow: "#5ff0d0" },
};

export class Body {
  constructor(container) {
    this.svg = el("svg", { viewBox: "0 0 400 330", class: "rocky-svg" }, container);
    const defs = el("defs", {}, this.svg);
    defs.innerHTML = `
      <radialGradient id="shellGrad" cx="45%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#9a8a78"/>
        <stop offset="55%" stop-color="#6d5f52"/>
        <stop offset="100%" stop-color="#3e352e"/>
      </radialGradient>
      <linearGradient id="legGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6d5f52"/>
        <stop offset="100%" stop-color="#40372f"/>
      </linearGradient>
      <filter id="glowBlur" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="6"/>
      </filter>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/>
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0"/>
        <feComposite in2="SourceGraphic" operator="in"/>
      </filter>`;

    this.shadow = el("ellipse", { cx: CX, cy: FLOOR + 6, rx: 170, ry: 12, class: "shadow" }, this.svg);
    this.legsBack = el("g", {}, this.svg);
    this.shell = el("g", {}, this.svg);
    this.legsFront = el("g", {}, this.svg);
    this.fx = el("g", {}, this.svg);

    // Shell: irregular boulder with facets
    const outline = "M-94,12 L-80,-30 L-48,-54 L-6,-64 L40,-58 L78,-36 L96,4 L84,38 L44,54 L-10,58 L-62,50 Z";
    el("path", { d: outline, fill: "url(#shellGrad)", stroke: "#2c2520", "stroke-width": 4, "stroke-linejoin": "round" }, this.shell);
    el("path", { d: outline, filter: "url(#grain)", fill: "#000" }, this.shell);
    const facets = [
      ["M-80,-30 L-48,-54 L-40,-20 L-70,-4 Z", 0.12, "#fff"],
      ["M-6,-64 L40,-58 L30,-30 L-10,-34 Z", 0.1, "#fff"],
      ["M78,-36 L96,4 L60,10 L52,-18 Z", 0.18, "#000"],
      ["M-62,50 L-10,58 L-20,30 L-58,24 Z", 0.22, "#000"],
      ["M44,54 L84,38 L62,20 L30,30 Z", 0.2, "#000"],
      ["M-40,-20 L-10,-34 L30,-30 L52,-18 L60,10 L30,30 L-20,30 L-58,24 L-70,-4 Z", 0.05, "#fff"],
    ];
    facets.forEach(([d, o, f]) => el("path", { d, fill: f, opacity: o }, this.shell));
    // little mineral flecks
    [[-30, -40, 3], [22, -46, 2.2], [60, -6, 2.5], [-62, 14, 2], [8, 40, 2.4], [-14, 4, 1.8]].forEach(([x, y, r]) =>
      el("circle", { cx: x, cy: y, r, fill: "#c9b79f", opacity: 0.5 }, this.shell));

    // Voice vent on top of the carapace
    this.ventGlow = el("ellipse", { cx: 0, cy: -60, rx: 30, ry: 12, filter: "url(#glowBlur)", opacity: 0.2 }, this.shell);
    el("ellipse", { cx: 0, cy: -60, rx: 22, ry: 7, fill: "#1d1815", stroke: "#2c2520", "stroke-width": 2 }, this.shell);
    this.ventCore = el("ellipse", { cx: 0, cy: -60, rx: 14, ry: 3.5, opacity: 0.3 }, this.shell);

    this.legs = HIPS.map((hx, i) => {
      const g = el("g", {}, i === 2 ? this.legsBack : this.legsFront);
      const upper = el("path", { class: "leg upper" }, g);
      const lower = el("path", { class: "leg lower" }, g);
      const knee = el("circle", { r: 8, class: "joint" }, g);
      const hip = el("circle", { r: 9, class: "joint" }, g);
      const fingers = [0, 1, 2].map(() => el("path", { class: "finger" }, g));
      return { i, hx, g, upper, lower, knee, hip, fingers, lift: 0, wave: 0 };
    });

    this.zzz = el("text", { x: CX + 60, y: 120, class: "zzz", opacity: 0 }, this.fx);
    this.zzz.textContent = "z z z";

    this.mood = "idle";
    this.cur = { ...MOODS.idle };
    this.level = 0; // speaking intensity 0..1
    this.waveUntil = 0;
    this.pokeAt = -10;
    this.t0 = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  setMood(m) {
    if (!MOODS[m]) m = "idle";
    this.mood = m;
    document.documentElement.dataset.mood = m;
  }

  note(midi, dur) {
    this.level = 1;
    const g = el("g", { transform: `translate(${this.ventX},${this.ventY})` }, this.fx);
    const ring = el("ellipse", { cx: 0, cy: 0, rx: 20, ry: 6, class: "ring", stroke: MOODS[this.mood].glow }, g);
    ring.style.setProperty("--s", 2 + ((midi % 12) / 12) * 2.5);
    setTimeout(() => g.remove(), 1100);
  }

  wave(seconds = 2.5) { this.waveUntil = performance.now() + seconds * 1000; }
  poke() { this.pokeAt = performance.now(); }

  _loop(now) {
    const t = (now - this.t0) / 1000;
    const target = MOODS[this.mood];
    // ease numeric mood params so transitions are smooth
    for (const k of ["height", "bounce", "speed", "tap", "tilt", "shake"]) {
      this.cur[k] += (target[k] - this.cur[k]) * 0.06;
    }
    const c = this.cur;
    this.level *= 0.9;

    const sincePoke = (now - this.pokeAt) / 1000;
    const pokeSquash = sincePoke < 0.5 ? Math.sin(sincePoke * Math.PI * 4) * (1 - sincePoke * 2) * 10 : 0;

    const bodyY = 150 + c.height + Math.sin(t * c.speed * 2) * c.bounce * 0.5 - this.level * 3 + pokeSquash;
    const bodyX = CX + Math.sin(t * 0.37) * 4 + (c.shake ? Math.sin(t * 60) * c.shake : 0);
    const tilt = c.tilt + Math.sin(t * 0.5) * 1.5 + (c.shake ? Math.sin(t * 47) * 1.5 : 0);
    const squash = 1 + this.level * 0.03;
    const rad = (tilt * Math.PI) / 180;
    this.shell.setAttribute("transform", `translate(${bodyX},${bodyY}) rotate(${tilt}) scale(${1 / squash},${squash})`);
    this.ventX = bodyX + 60 * Math.sin(rad);
    this.ventY = bodyY - 60 * Math.cos(rad);

    const glow = target.glow;
    this.ventGlow.setAttribute("fill", glow);
    this.ventCore.setAttribute("fill", glow);
    const listenPulse = this.mood === "listening" ? 0.35 + 0.35 * Math.sin(t * 6) : 0;
    this.ventGlow.setAttribute("opacity", (0.25 + this.level * 0.75 + listenPulse).toFixed(2));
    this.ventCore.setAttribute("opacity", (0.35 + this.level * 0.65).toFixed(2));

    const waving = now < this.waveUntil;
    for (const L of this.legs) {
      // hip position on the rotated shell
      const ox = L.hx, oy = 40;
      const hx = bodyX + ox * Math.cos(rad) - oy * Math.sin(rad);
      const hy = bodyY + ox * Math.sin(rad) + oy * Math.cos(rad);

      let fx = CX + FEET[L.i] + Math.sin(t * 0.37) * 2;
      let fy = FLOOR;
      // tap dance: alternating legs lift
      const phase = t * c.speed * 2 + L.i * 1.9;
      const tap = Math.max(0, Math.sin(phase)) * c.tap * 60;
      fy -= tap;

      let wantWave = (waving && L.i === 4) || (target.lift && L.i === 3);
      L.wave += ((wantWave ? 1 : 0) - L.wave) * 0.08;
      if (L.wave > 0.01) {
        const wx = waving ? CX + 150 + Math.sin(t * 9) * 18 : CX + 40;
        const wy = waving ? 95 + Math.cos(t * 9) * 8 : bodyY - 6;
        fx += (wx - fx) * L.wave;
        fy += (wy - fy) * L.wave;
      }

      const dir = L.i < 2 ? -1 : L.i > 2 ? 1 : (L.wave > 0.5 ? 1 : -1);
      const [kx, ky] = ik(hx, hy, fx, fy, UPPER, LOWER, dir);
      L.upper.setAttribute("d", `M${hx},${hy} L${kx},${ky}`);
      L.lower.setAttribute("d", `M${kx},${ky} L${fx},${fy}`);
      L.knee.setAttribute("cx", kx); L.knee.setAttribute("cy", ky);
      L.hip.setAttribute("cx", hx); L.hip.setAttribute("cy", hy);

      // three-fingered hand at the end of each leg
      const a = Math.atan2(fy - ky, fx - kx);
      const spread = 0.45 + L.wave * 0.5 + (tap > 4 ? 0.25 : 0);
      L.fingers.forEach((f, j) => {
        const fa = a + (j - 1) * spread;
        const len = 13;
        f.setAttribute("d", `M${fx},${fy} L${fx + Math.cos(fa) * len},${fy + Math.sin(fa) * len}`);
      });
    }

    this.shadow.setAttribute("rx", 165 - c.height * 0.4);
    this.shadow.setAttribute("opacity", 0.35 - c.height * -0.003);
    this.zzz.setAttribute("opacity", this.mood === "sleepy" ? (0.4 + 0.4 * Math.sin(t)).toFixed(2) : 0);
    this.zzz.setAttribute("y", 120 + Math.sin(t * 0.8) * 6);

    requestAnimationFrame(this._loop);
  }
}

// two-bone inverse kinematics; knee bends outward (dir -1 left, +1 right)
function ik(hx, hy, fx, fy, a, b, dir) {
  const dx = fx - hx, dy = fy - hy;
  let d = Math.hypot(dx, dy);
  d = Math.min(Math.max(d, Math.abs(a - b) + 1), a + b - 0.5);
  const base = Math.atan2(dy, dx);
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const alpha = Math.acos(Math.min(1, Math.max(-1, cosA)));
  // pick the solution whose knee sits higher/outward
  const ang = dir > 0 ? base - alpha : base + alpha;
  return [hx + Math.cos(ang) * a, hy + Math.sin(ang) * a];
}
