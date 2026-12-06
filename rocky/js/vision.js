// Rocky sees you: the Android app finds faces with the phone's front camera
// and sends only their positions here (pictures never leave the phone, and
// never even reach this page).
//
// From those positions Rocky:
//  - follows you with his eyes,
//  - greets you when you sit down after being away for a while,
//  - wakes from the screensaver when you look at him,
//  - notices when you've left.

import { native, onNative } from "./native.js";

export class Vision {
  /**
   * cb: { onFace(x, y, face), onArrive({ firstToday, goneMinutes }), onGaze(), onLeave(), onStatus(text) }
   * x, y are -1..1 across the screen (left/top negative), as the person sees it.
   */
  constructor(settings, cb) {
    this.s = settings;
    this.cb = cb;
    this.on = false;
    this.offReason = "not started";
    this.present = false;
    this.seenSince = 0;       // start of the current run of sightings
    this.lastSeen = 0;        // last frame with a face
    this.lastPresentEnd = Date.now(); // don't greet right after Rocky starts
    this.gazeFired = false;
    this.stats = { mode: "", fps: 0, light: null, faces: 0, face: null, error: "", started: null, updates: 0, arrivals: 0 };
    this.denied = false;
    onNative("faces", (ev) => this._faces(ev));
    onNative("camera", (ev) => this._camera(ev));
    setInterval(() => this._tick(), 1000);
  }

  get available() { return !!(native && native.startCamera); }
  get greetAfterMs() { return (this.s.cameraGreetAfterMinutes ?? 10) * 60000; }
  get goneAfterMs() { return (this.s.cameraGoneSeconds ?? 90) * 1000; }

  // ms since a face was last seen (Infinity if never while the camera was on)
  absentMs() { return this.lastSeen ? Date.now() - this.lastSeen : Infinity; }

  /** Turn the camera on or off; `reason` explains "off" in the diagnostics. */
  want(on, reason = "") {
    if (!this.available) return;
    if (on && this.denied) { on = false; reason = "no camera permission"; }
    this.offReason = on ? "" : reason;
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.stats.error = "";
      native.startCamera(this.s.cameraFinder || "auto");
    } else {
      native.stopCamera();
      this._reset();
    }
  }

  restart() {
    if (!this.on) return;
    native.stopCamera();
    this._reset();
    native.startCamera(this.s.cameraFinder || "auto");
  }

  _reset() {
    if (this.present) this.lastPresentEnd = this.lastSeen || Date.now();
    this.present = false;
    this.seenSince = 0;
    this.lastSeen = 0;
    this.stats.faces = 0;
    this.stats.face = null;
    this.stats.started = null;
  }

  _camera(ev) {
    if (ev.type === "started") { this.stats.started = ev; this.stats.mode = ev.mode; this.stats.error = ""; }
    else if (ev.type === "error" || ev.type === "busy") this.stats.error = ev.text || ev.type;
    else if (ev.type === "denied") {
      this.denied = true;
      this.on = false;
      this.offReason = "no camera permission";
      this.cb.onDenied?.();
    }
  }

  _faces(ev) {
    if (!this.on) return;
    const now = Date.now();
    const flip = this.s.cameraFlip || "none";
    this.stats.updates++;
    this.stats.mode = ev.mode || this.stats.mode;
    this.stats.fps = ev.fps || 0;
    this.stats.light = ev.light ?? null;
    const raw = ev.faces || [];
    const minScore = this.s.cameraMinScore ?? 0.2;
    this.stats.raw = raw.length;
    if (raw.length) this.stats.scores = raw.map((f) => Math.round(f.score * 100)).join(",");
    // seen = updates with a face, for "how often does he see you"
    this.stats.recent = (this.stats.recent || []).concat(raw.some((f) => f.score >= minScore) ? 1 : 0).slice(-50);
    const faces = raw.filter((f) => f.score >= minScore).map((f) => ({
      ...f,
      x: flip === "x" || flip === "both" ? 1 - f.x : f.x,
      y: flip === "y" || flip === "both" ? 1 - f.y : f.y,
    }));
    this.stats.faces = faces.length;
    // the biggest face is the closest person
    const f = faces.sort((a, b) => b.size - a.size)[0] || null;
    this.stats.face = f;

    if (!f) {
      if (this.seenSince && now - this.lastSeen > 1200) { this.seenSince = 0; this.gazeFired = false; }
      return;
    }
    this.lastSeen = now;
    if (!this.seenSince) this.seenSince = now;
    this.cb.onFace?.(f.x * 2 - 1, f.y * 2 - 1, f);

    const steady = now - this.seenSince;
    if (!this.present && steady >= 800) {
      this.present = true;
      const gone = now - this.lastPresentEnd;
      if (gone >= this.greetAfterMs) {
        const day = new Date().toDateString();
        let firstToday = false;
        try {
          firstToday = localStorage.getItem("rocky.seenDay") !== day && new Date().getHours() >= 4;
          localStorage.setItem("rocky.seenDay", day);
        } catch {}
        this.stats.arrivals++;
        this.cb.onArrive?.({ firstToday, goneMinutes: Math.round(gone / 60000) });
      }
    }
    if (!this.gazeFired && steady >= 2500) { this.gazeFired = true; this.cb.onGaze?.(); }
  }

  _tick() {
    if (!this.on || !this.present) return;
    if (Date.now() - this.lastSeen > this.goneAfterMs) {
      this.present = false;
      this.lastPresentEnd = this.lastSeen;
      this.cb.onLeave?.();
    }
  }

  describe() {
    if (!this.available) return "Camera: only in the Android app.";
    if (!this.on) return `Camera: off (${this.offReason || "turned off"}).`;
    const st = this.stats;
    if (!st.started) return "Camera: starting…" + (st.error ? ` Last error: ${st.error}` : "");
    const finder = st.mode === "chip" ? "camera chip" : "software";
    const light = st.light == null ? "" : st.light < 0.08 ? " · light: too dark to see" : st.light < 0.18 ? " · light: dim" : " · light: ok";
    const ago = (ms) => ms < 2000 ? "now" : ms < 60000 ? `${Math.round(ms / 1000)} s ago` : `${Math.round(ms / 60000)} min ago`;
    let who;
    if (st.face) {
      const side = st.face.x < 0.4 ? "on the left" : st.face.x > 0.6 ? "on the right" : "in the middle";
      who = `sees you ${side} (face ${Math.round(st.face.size * 100)}% of the picture)` + (st.faces > 1 ? ` · ${st.faces} faces` : "");
    } else who = this.lastSeen ? `nobody in view · last saw someone ${ago(this.absentMs())}` : "nobody seen yet";
    const rate = st.recent?.length ? ` · sees a face in ${Math.round(st.recent.reduce((a, b) => a + b, 0) * 100 / st.recent.length)}% of the last ${st.recent.length} checks` : "";
    return `Camera: on · face finder: ${finder} · ${st.fps} fps${light}${rate}\n` +
      `${who} · ${this.present ? "you're here" : "you're away"}` +
      (st.error ? `\nLast error: ${st.error}` : "");
  }
}
