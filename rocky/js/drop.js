// Notices when Rocky's phone gets knocked off its stand, from accelerometer
// readings (m/s², gravity included; t in ms).
//
//   fall      the phone is in free fall (or was just knocked over)
//   land      it hit something / came to rest: { hard, flat }
//   stillDown still lying flat a while after landing
//   up        back upright for a moment (someone picked him up)
//
// Lying flat = screen facing up or down (gravity along the z axis). On his
// stand he's upright, so gravity is mostly along x or y.

const G = 9.81;

export class DropWatch {
  constructor(cb = {}, opts = {}) {
    this.cb = cb;
    this.o = { freeFall: 3.5, freeFallMs: 60, impact: 20, tipPeak: 14, stillDownMs: 20000, uprightMs: 1500, ...opts };
    this.state = "up";       // up | falling | down
    this.ffStart = null;     // free fall started
    this.fallAt = 0;
    this.peakAt = -1e9;      // last strong jolt
    this.uprightSince = null;
    this.flatSince = null;
    this.wasUprightAt = null;
    this.downAt = 0;
    this.nagged = false;
    this.quietUntil = 0;
  }

  feed(t, x, y, z) {
    const mag = Math.hypot(x, y, z);
    const flat = Math.abs(z) > 0.82 * G && mag > 6 && mag < 14;
    const upright = Math.abs(z) < 0.6 * G && mag > 6 && mag < 14;
    if (mag > this.o.tipPeak) this.peakAt = t;

    if (upright) this.uprightSince ??= t; else this.uprightSince = null;
    if (!flat) this.flatSince = null; else this.flatSince ??= t;

    if (this.state === "up") {
      if (t < this.quietUntil) return;
      // free fall: almost no gravity felt for a moment
      if (mag < this.o.freeFall) {
        this.ffStart ??= t;
        if (t - this.ffStart >= this.o.freeFallMs) this._fall(t);
        return;
      }
      this.ffStart = null;
      // knocked over: was upright, now flat, with a jolt just before
      if (flat && this.flatSince === t && this.wasUprightAt != null && t - this.wasUprightAt < 900 && t - this.peakAt < 900) {
        this._fall(t);
        this._land(t, true, true);
        return;
      }
      if (upright) this.wasUprightAt = t;
      return;
    }

    if (this.state === "falling") {
      if (mag > this.o.impact) return this._land(t, true, flat);
      // came to rest (caught, or a soft landing)
      if (t - this.fallAt > 1200 && mag > 6 && mag < 14) return this._land(t, t - this.peakAt < 1200, flat);
      return;
    }

    // down
    if (this.uprightSince != null && t - this.uprightSince >= this.o.uprightMs) {
      this.state = "up";
      this.quietUntil = t + 2000;
      this.wasUprightAt = t;
      this.cb.up?.();
      return;
    }
    if (!this.nagged && this.flatSince != null && t - this.downAt >= this.o.stillDownMs) {
      this.nagged = true;
      this.cb.stillDown?.();
    }
  }

  _fall(t) {
    this.state = "falling";
    this.fallAt = t;
    this.ffStart = null;
    this.cb.fall?.();
  }

  _land(t, hard, flat) {
    this.state = "down";
    this.downAt = t;
    this.nagged = false;
    this.uprightSince = null;
    this.cb.land?.({ hard, flat });
  }
}
