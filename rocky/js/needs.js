// Rocky's needs: hunger (fed with a button) and boredom (played with a button).
//
// Each need is satisfied by pressing a button helper in Home Assistant
// (input_button.*) from the HA app. An input_button's state is the time it was
// last pressed, so HA remembers it across restarts. Needs only build up while
// Rocky is awake (night mode pauses them).

export const NEED_TYPES = {
  hunger: {
    statuses: ["full", "peckish", "hungry", "starving"],
    entityKey: "feedEntity", defaultEntity: "input_button.feed_rocky",
    buttonName: "Feed Rocky", icon: "mdi:food-apple",
    meterName: "Rocky hunger", meterEntity: "input_number.rocky_hunger", meterIcon: "mdi:food-drumstick",
    enabledKey: "hunger", createKey: "createFeedButton",
    thresholds: (s) => [s.peckishAfterHours || 6, s.hungryAfterHours || 10, s.starvingAfterHours || 14],
    event: "rocky_hunger", storage: "rocky.lastFed",
    percentWord: "hungry", lastWord: "fed",
  },
  boredom: {
    statuses: ["happy", "restless", "bored", "very bored"],
    entityKey: "playEntity", defaultEntity: "input_button.play_with_rocky",
    buttonName: "Play with Rocky", icon: "mdi:gamepad-variant",
    meterName: "Rocky boredom", meterEntity: "input_number.rocky_boredom", meterIcon: "mdi:emoticon-neutral-outline",
    enabledKey: "boredom", createKey: "createPlayButton",
    thresholds: (s) => [s.restlessAfterHours || 2, s.boredAfterHours || 4, s.veryBoredAfterHours || 6],
    event: "rocky_boredom", storage: "rocky.lastPlayed",
    percentWord: "bored", lastWord: "played with",
  },
};

export class Need {
  /**
   * opts: { type: "hunger"|"boredom", ha, settings, isNightAt(date), onChange(status, prev), onSatisfied(wasStatus) }
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.t = NEED_TYPES[this.type];
    this.entity = this.settings[this.t.entityKey] || this.t.defaultEntity;
    this.status = this.t.statuses[0];
    this.last = null; // ms timestamp of the last button press
    try { this.last = Number(localStorage.getItem(this.t.storage)) || null; } catch {}
  }

  get enabled() { return this.settings[this.t.enabledKey] !== false; }

  // Call when connected to HA: find (or create) the button and the meter.
  async connect() {
    if (!this.enabled) return;
    let st, states = [];
    try { states = await this.ha.getStates(); } catch {}
    st = states.find((s) => s.entity_id === this.entity);
    // 0-100 % meter helper for dashboards (input_number, kept up to date by Rocky)
    this.meterOk = states.some((s) => s.entity_id === this.t.meterEntity);
    if (!this.meterOk && this.settings.createMeters !== false) {
      try {
        await this.ha.send({ type: "input_number/create", name: this.t.meterName, min: 0, max: 100, step: 1,
          mode: "box", unit_of_measurement: "%", icon: this.t.meterIcon });
        this.meterOk = true;
      } catch (e) {
        this.error = `Couldn't create the ${this.t.meterName} meter: ${e.message}`;
      }
    }
    this._lastKey = null; this._lastPercent = null; // push current values after (re)connecting
    if (!st && this.settings[this.t.createKey] !== false && this.entity === this.t.defaultEntity) {
      try {
        await this.ha.send({ type: "input_button/create", name: this.t.buttonName, icon: this.t.icon });
      } catch (e) {
        this.error = `Couldn't create the ${this.t.buttonName} button: ${e.message}`;
      }
    }
    if (st) this._fromState(st.state, false);
    if (!this.last) this._set(Date.now()); // brand new: start satisfied
    this.tick();
  }

  // state_changed event for any entity; returns true if it was our button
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
    if (this.last && t <= this.last) return; // already know about this press
    const was = this.status;
    this._set(t);
    if (isPress) { this.onSatisfied?.(was); this.tick(true); }
  }

  _set(t) {
    this.last = t;
    try { localStorage.setItem(this.t.storage, String(t)); } catch {}
  }

  // Hours awake since the last press (night-mode time doesn't count).
  awakeHoursSince(now = Date.now()) {
    if (!this.last) return 0;
    const step = 5 * 60000;
    let awake = 0;
    const from = Math.max(this.last, now - 14 * 86400000); // two weeks is plenty
    for (let t = from; t < now; t += step) {
      if (!this.isNightAt(new Date(t))) awake += Math.min(step, now - t);
    }
    return awake / 3600000;
  }

  percent() {
    const max = this.t.thresholds(this.settings)[2];
    return Math.max(0, Math.min(100, Math.round((this.awakeHoursSince() / max) * 100)));
  }

  // Re-evaluate; fires onChange when the status moves.
  tick(silent) {
    if (!this.enabled || !this.last) return this.status;
    const h = this.awakeHoursSince();
    const [a, b, c] = this.t.thresholds(this.settings);
    const st = this.t.statuses;
    const status = h >= c ? st[3] : h >= b ? st[2] : h >= a ? st[1] : st[0];
    const prev = this.status;
    this.status = status;
    if (status !== prev && !silent) this.onChange?.(status, prev);
    this._report();
    return status;
  }

  level() { return this.t.statuses.indexOf(this.status); } // 0..3
  isNeedy() { return this.enabled && this.level() >= 2; }

  describe() {
    if (!this.enabled) return "turned off.";
    if (!this.last) return "waiting for Home Assistant…";
    const ago = (Date.now() - this.last) / 3600000;
    const agoTxt = ago < 1 ? `${Math.round(ago * 60)} min` : `${ago.toFixed(1)} h`;
    return `${this.status} (${this.percent()}% ${this.t.percentWord}) · last ${this.t.lastWord} ${agoTxt} ago · button: ${this.entity}` +
      (this.error ? ` · ${this.error}` : "");
  }

  // Tell HA (for sensors / automations) at most every 5 min or on change.
  _report() {
    if (!this.ha.connected) return;
    const key = this.status + "|" + this.percent();
    const now = Date.now();
    if (key === this._lastKey && now - (this._lastAt || 0) < 5 * 60000) return;
    if (this.meterOk && this._lastPercent !== this.percent()) {
      this._lastPercent = this.percent();
      this.ha.callService("input_number", "set_value", { entity_id: this.t.meterEntity, value: this.percent() }).catch(() => {});
    }
    this._lastKey = key; this._lastAt = now;
    const hours = Math.round(this.awakeHoursSince() * 10) / 10;
    this.ha.fireEvent(this.t.event, {
      status: this.status, percent: this.percent(),
      last: new Date(this.last).toISOString(),
      // hunger keeps its original field names
      ...(this.type === "hunger" ? { last_fed: new Date(this.last).toISOString(), hours_awake_since_fed: hours } : { last_played: new Date(this.last).toISOString(), hours_awake_since_played: hours }),
    }).catch(() => {});
  }

  // Press the HA button from Rocky's own settings (same as pressing it in the HA app).
  pressFromApp() {
    return this.ha.callService("input_button", "press", { entity_id: this.entity });
  }
}
