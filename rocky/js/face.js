// "Eyes" face: a black screen with two big glowing eyes and a mouth.
// Expressions come from eye size, black eyelids that slide/tilt over the
// eyes, a curved mouth that opens while talking, blinking and glancing.
// Same API as body.js so app.js can use either.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const f1 = (n) => n.toFixed(1);
const lerp = (a, b, k) => a + (b - a) * k;

const EYE_Y = 100, EYE_DX = 72, MOUTH_Y = 192;

// Per-mood targets. lidT = top lid cover (0..1), ang = top lid tilt (deg,
// + = inner corner down/angry, - = inner corner up/sad), lidB = bottom
// "smile" lid (0..1). Mouth: w width, c curve (+ smile), o open (0..1).
const MOODS = {
  idle:      { w: 86, h: 98,  rx: 99, lidT: 0,    ang: 0,   lidB: 0,    mw: 46, mc: 6,   mo: 0,   bounce: 2, color: "#ffffff" },
  happy:     { w: 90, h: 100, rx: 99, lidT: 0,    ang: 0,   lidB: 0.42, mw: 70, mc: 22,  mo: 0.1, bounce: 5, color: "#ffffff" },
  excited:   { w: 102,h: 112, rx: 99, lidT: 0,    ang: 0,   lidB: 0.3,  mw: 80, mc: 26,  mo: 0.45,bounce: 9, color: "#ffffff" },
  curious:   { w: 88, h: 102, rx: 99, lidT: 0.12, ang: 0,   lidB: 0,    mw: 22, mc: 0,   mo: 0.35,bounce: 1, color: "#ffffff", squint: 1 },
  sad:       { w: 84, h: 90,  rx: 99, lidT: 0.32, ang: -20, lidB: 0,    mw: 46, mc: -14, mo: 0,   bounce: 1, color: "#cfe0ff" },
  alarm:     { w: 74, h: 112, rx: 99, lidT: 0.2,  ang: 24,  lidB: 0,    mw: 40, mc: -4,  mo: 0.6, bounce: 2, color: "#ff8a78", shake: 3 },
  sleepy:    { w: 88, h: 98,  rx: 99, lidT: 0.86, ang: 0,   lidB: 0,    mw: 28, mc: 0,   mo: 0,   bounce: 1, color: "#9aa6c4" },
  bored:     { w: 88, h: 96,  rx: 99, lidT: 0.48, ang: 0,   lidB: 0,    mw: 40, mc: -2,  mo: 0,   bounce: 0.5, color: "#d6d0ff", lookX: 16, lookY: 4 },
  hungry:    { w: 86, h: 92,  rx: 99, lidT: 0.36, ang: -10, lidB: 0,    mw: 26, mc: -3,  mo: 0.3, bounce: 1, color: "#ffd9a8", lookY: 6 },
  listening: { w: 92, h: 106, rx: 99, lidT: 0,    ang: 0,   lidB: 0,    mw: 18, mc: 0,   mo: 0.5, bounce: 1, color: "#b8fff0", lookY: -8 },
};
const KEYS = ["w", "h", "rx", "lidT", "ang", "lidB", "mw", "mc", "mo", "bounce"];

export class Face {
  constructor(container) {
    this.svg = el("svg", { viewBox: "0 0 400 240", class: "face-svg" }, container);
    this.root = el("g", {}, this.svg);
    this.eyes = [-1, 1].map((side) => {
      const g = el("g", {}, this.root);
      const ball = el("rect", { class: "eye" }, g);
      const glint = el("rect", { class: "glint", width: 7, height: 7, rx: 1 }, g);
      const top = el("rect", { class: "lid", width: 220, height: 200 }, g);
      const bottom = el("ellipse", { class: "lid" }, g);
      return { side, g, ball, glint, top, bottom, scale: 1 };
    });
    this.mouth = el("path", { class: "mouth" }, this.root);
    this.zzz = el("text", { x: 300, y: 40, class: "zzz", opacity: 0 }, this.svg);
    this.zzz.textContent = "z z z";

    this.mood = "idle";
    this.cur = { ...MOODS.idle };
    this.color = MOODS.idle.color;
    this.level = 0;
    this.look = { x: 0, y: 0 };
    this.lookTarget = { x: 0, y: 0 };
    this.nextGlance = 0;
    this.blinkAt = performance.now() + 2000;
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

  note() { this.level = 1; }
  wave(seconds = 2.5) { this.waveUntil = performance.now() + seconds * 1000; }
  poke() { this.pokeAt = performance.now(); this.blinkAt = performance.now(); }

  // nx, ny in -1..1 (screen position of a touch)
  // holdMs: how long to keep looking there before idle glancing resumes
  lookAt(nx, ny, holdMs = 2500) {
    this.lookTarget = { x: nx * 22, y: ny * 14 };
    this.nextGlance = performance.now() + holdMs;
  }

  _loop(now) {
    const t = (now - this.t0) / 1000;
    const excitedBurst = now < this.waveUntil;
    const target = MOODS[excitedBurst && this.mood !== "alarm" ? "excited" : this.mood];
    for (const k of KEYS) this.cur[k] += (target[k] - this.cur[k]) * 0.14;
    const c = this.cur;
    this.level *= 0.86;
    this.svg.style.setProperty("--eye", target.color);

    // idle glances
    if (now > this.nextGlance) {
      const calm = this.mood === "sleepy" ? 0.3 : 1;
      this.lookTarget = Math.random() < 0.35 ? { x: 0, y: 0 } : { x: (Math.random() * 2 - 1) * 20 * calm, y: (Math.random() * 2 - 1) * 10 * calm };
      this.nextGlance = now + 1200 + Math.random() * 3200;
    }
    const ly = (target.lookY || 0) + this.lookTarget.y;
    this.look.x = lerp(this.look.x, (target.lookX || 0) + this.lookTarget.x, 0.22);
    this.look.y = lerp(this.look.y, ly, 0.22);

    // blinking (not while asleep)
    let blink = 1;
    const bt = now - this.blinkAt;
    if (bt >= 0 && bt < 180) blink = Math.max(0.08, Math.abs(bt - 90) / 90);
    else if (bt >= 180) this.blinkAt = now + 1800 + Math.random() * 4500 + (Math.random() < 0.15 ? -1500 : 0);
    if (this.mood === "sleepy") blink = 1;

    // poke: happy squeeze
    const sp = (now - this.pokeAt) / 1000;
    const squeeze = sp < 0.7 ? Math.sin((sp / 0.7) * Math.PI) : 0;

    const shake = target.shake ? Math.sin(t * 55) * target.shake : 0;
    const bob = Math.sin(t * (excitedBurst ? 9 : 2)) * c.bounce * (excitedBurst ? 1 : 0.5);
    const tiltDeg = excitedBurst ? Math.sin(t * 9) * 4 : (target.squint ? 5 : 0);
    this.root.setAttribute("transform", `translate(${f1(shake)},${f1(bob)}) rotate(${f1(tiltDeg)} 200 140)`);

    for (const E of this.eyes) {
      // curious: one eye bigger, one squinting
      const sq = target.squint ? (E.side < 0 ? 0.78 : 1.12) : 1;
      const w = c.w * (1 - squeeze * 0.05) * (sq > 1 ? 1.06 : 1);
      const h = c.h * sq * blink * (1 - squeeze * 0.15);
      const cx = 200 + E.side * EYE_DX + this.look.x;
      const cy = EYE_Y + this.look.y * (1 - c.lidT);
      const rx = Math.min(w * 0.46, h / 2);
      E.ball.setAttribute("x", f1(cx - w / 2)); E.ball.setAttribute("y", f1(cy - h / 2));
      E.ball.setAttribute("width", f1(w)); E.ball.setAttribute("height", f1(Math.max(2, h)));
      E.ball.setAttribute("rx", f1(rx));
      E.glint.setAttribute("x", f1(cx - w * 0.22 + this.look.x * 0.3)); E.glint.setAttribute("y", f1(cy - h * 0.3));
      E.glint.setAttribute("opacity", h > 30 ? 1 : 0);

      // top lid: black block whose lower edge covers lidT of the eye, tilted
      const lidT = Math.min(1, c.lidT);
      const edge = cy - h / 2 + lidT * h - 1;
      const ang = c.ang * -E.side; // mirror so the inner corners match
      E.top.setAttribute("x", f1(cx - 110)); E.top.setAttribute("y", f1(edge - 200));
      E.top.setAttribute("transform", `rotate(${f1(ang)} ${f1(cx)} ${f1(edge)})`);

      // bottom "smile" lid: black ellipse rising from below makes ^ eyes
      const lidB = Math.max(c.lidB, squeeze * 0.45);
      const ry = h * 0.75;
      E.bottom.setAttribute("cx", f1(cx)); E.bottom.setAttribute("rx", f1(w * 0.85));
      E.bottom.setAttribute("ry", f1(ry));
      E.bottom.setAttribute("cy", f1(cy + h / 2 - lidB * h + ry + 0.5));
    }

    // mouth: two quadratic curves; the gap between them is the open mouth
    const open = Math.max(c.mo, this.level * 0.85) + squeeze * 0.2;
    const mw = c.mw + this.level * 6 + squeeze * 16;
    const mc = c.mc + squeeze * 10;
    const x0 = 200 - mw / 2 + this.look.x * 0.4, x1 = 200 + mw / 2 + this.look.x * 0.4;
    const my = MOUTH_Y + this.look.y * 0.3;
    const top = mc * 0.6, bot = mc * 0.6 + open * 34;
    this.mouth.setAttribute("d",
      `M${f1(x0)},${f1(my)} Q200,${f1(my + top)} ${f1(x1)},${f1(my)} Q200,${f1(my + bot)} ${f1(x0)},${f1(my)}Z`);

    this.zzz.setAttribute("opacity", this.mood === "sleepy" ? (0.4 + 0.4 * Math.sin(t)).toFixed(2) : 0);
    this.zzz.setAttribute("y", f1(40 + Math.sin(t * 0.8) * 5));
    requestAnimationFrame(this._loop);
  }
}
