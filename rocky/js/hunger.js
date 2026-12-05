// Rocky's tummy.
//
// Feeding happens in Home Assistant: a button helper (input_button.feed_rocky
// by default) that you press in the HA app. An input_button's state is the
// time it was last pressed, so HA remembers the last meal for us.
// Hunger only builds up while Rocky is awake (night mode pauses it).

const STATUS_ORDER = ["full", "peckish", "hungry", "starving"];

export class Hunger {
  /**
   * opts: { ha, settings, isNightAt(date) -> bool, onChange(status, prev), onFed(wasStatus) }
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.lastFed = null;      // ms timestamp
    this.status = "full";
    this.entity = this.settings.feedEntity || "input_button.feed_rocky";
    try { this.lastFed = Number(localStorage.getItem("rocky.lastFed")) || null; } catch {}
  }

  get enabled() { return this.settings.hunger !== false; }

  // Call when connected to HA: find (or create) the feed button.
  async connect() {
    if (!this.enabled) return;
    let st;
    try { st = (await this.ha.getStates()).find((s) => s.entity_id === this.entity); } catch {}
    if (!st && this.settings.createFeedButton !== false && this.entity === "input_button.feed_rocky") {
      try {
        await this.ha.send({ type: "input_button/create", name: "Feed Rocky", icon: "mdi:food-apple" });
        this.created = true;
      } catch (e) {
        this.error = "Couldn't create the Feed Rocky button: " + e.message;
      }
    }
    if (st) this._fromState(st.state, false);
    if (!this.lastFed) this._setFed(Date.now()); // brand new: start with a full tummy
    this.tick();
  }

  // state_changed event for any entity
  onStateChanged(ev) {
    const d = ev.data || {};
    if (d.entity_id !== this.entity || !d.new_state) return false;
    if (d.old_state && d.old_state.state === d.new_state.state) return false;
    this._fromState(d.new_state.state, true);
    return true;
  }

  _fromState(state, isPress) {
    const t = Date.parse(state);
    if (!isFinite(t)) return;
    if (this.lastFed && t <= this.lastFed) return; // already know about this meal
    const was = this.status;
    this._setFed(t);
    if (isPress) { this.onFed?.(was); this.tick(true); }
  }

  _setFed(t) {
    this.lastFed = t;
    try { localStorage.setItem("rocky.lastFed", String(t)); } catch {}
  }

  // Hours awake since the last meal (night-mode time doesn't count).
  awakeHoursSinceFed(now = Date.now()) {
    if (!this.lastFed) return 0;
    const step = 5 * 60000;
    let awake = 0;
    const from = Math.max(this.lastFed, now - 14 * 86400000); // two weeks is plenty
    for (let t = from; t < now; t += step) {
      if (!this.isNightAt(new Date(t))) awake += Math.min(step, now - t);
    }
    return awake / 3600000;
  }

  percent() {
    const starving = this.settings.starvingAfterHours || 14;
    return Math.max(0, Math.min(100, Math.round((this.awakeHoursSinceFed() / starving) * 100)));
  }

  // Re-evaluate; fires onChange when the status moves.
  tick(silent) {
    if (!this.enabled || !this.lastFed) return this.status;
    const h = this.awakeHoursSinceFed();
    const s = this.settings;
    const status = h >= (s.starvingAfterHours || 14) ? "starving"
      : h >= (s.hungryAfterHours || 10) ? "hungry"
      : h >= (s.peckishAfterHours || 6) ? "peckish" : "full";
    const prev = this.status;
    this.status = status;
    if (status !== prev && !silent) this.onChange?.(status, prev);
    this._report();
    return status;
  }

  isHungry() { return STATUS_ORDER.indexOf(this.status) >= 2; }

  describe() {
    if (!this.enabled) return "Hunger is turned off.";
    if (!this.lastFed) return "Waiting for Home Assistant…";
    const ago = (Date.now() - this.lastFed) / 3600000;
    const agoTxt = ago < 1 ? `${Math.round(ago * 60)} min` : `${ago.toFixed(1)} h`;
    return `${this.status} (${this.percent()}% hungry) · last fed ${agoTxt} ago · feed button: ${this.entity}` +
      (this.error ? ` · ${this.error}` : "");
  }

  // Tell HA (for a hunger sensor / automations) at most every 5 min or on change.
  _report() {
    if (!this.ha.connected) return;
    const key = this.status + "|" + this.percent();
    const now = Date.now();
    if (key === this._lastKey && now - (this._lastAt || 0) < 5 * 60000) return;
    this._lastKey = key; this._lastAt = now;
    this.ha.fireEvent("rocky_hunger", {
      status: this.status, percent: this.percent(),
      last_fed: new Date(this.lastFed).toISOString(),
      hours_awake_since_fed: Math.round(this.awakeHoursSinceFed() * 10) / 10,
    }).catch(() => {});
  }

  // Press the HA button from Rocky's own settings (same as pressing it in the HA app).
  feedFromApp() {
    return this.ha.callService("input_button", "press", { entity_id: this.entity });
  }
}
