// Watches the phone's battery (level, temperature, charging, health), keeps two
// Home Assistant meters up to date and tells Rocky when to complain.
//
// HA helpers (created automatically):
//   input_number.rocky_phone_battery      0–100 %
//   input_number.rocky_phone_temperature  °C
// Event: rocky_battery { level, temperature, charging, plugged, health, status }

import { native } from "./native.js";

const METERS = [
  { key: "level", entity: "input_number.rocky_phone_battery", name: "Rocky phone battery", min: 0, max: 100, step: 1, unit: "%", icon: "mdi:battery-heart-variant" },
  { key: "temperature", entity: "input_number.rocky_phone_temperature", name: "Rocky phone temperature", min: -20, max: 90, step: 0.1, unit: "°C", icon: "mdi:thermometer" },
];

export class BatteryMonitor {
  /** opts: { ha, settings, onStatus(status, prev, reading) } */
  constructor(opts) {
    Object.assign(this, opts);
    this.reading = null;
    this.status = "ok";
    this.meters = {};
    this.last = {};
  }

  get enabled() { return this.settings.batteryMonitor !== false; }
  get warm() { return this.settings.batteryWarmC ?? 40; }
  get hot() { return this.settings.batteryHotC ?? 45; }
  get critical() { return this.settings.batteryCriticalC ?? 50; }
  get low() { return this.settings.batteryLowPercent ?? 15; }

  async read() {
    if (native && native.battery) {
      try { return JSON.parse(native.battery()); } catch { return null; }
    }
    // browser / Fully Kiosk: level and charging only, no temperature
    if (navigator.getBattery) {
      try {
        const b = await navigator.getBattery();
        return { level: Math.round(b.level * 100), temperature: null, charging: b.charging, full: b.level >= 1 && b.charging, plugged: b.charging ? "charger" : "unplugged", health: "unknown" };
      } catch {}
    }
    return null;
  }

  // ok | warm | hot | critical | low
  classify(r) {
    if (!r) return "ok";
    const t = r.temperature;
    if (["overheat", "over voltage", "failure", "dead"].includes(r.health) || (t != null && t >= this.critical)) return "critical";
    if (t != null && t >= this.hot) return "hot";
    if (r.level != null && r.level <= this.low && r.plugged === "unplugged") return "low";
    if (t != null && t >= this.warm) return "warm";
    return "ok";
  }

  async connect() {
    if (!this.enabled || !this.ha.connected) return;
    let states = [];
    try { states = await this.ha.getStates(); } catch {}
    for (const m of METERS) {
      this.meters[m.key] = states.some((s) => s.entity_id === m.entity);
      if (!this.meters[m.key] && this.settings.createMeters !== false) {
        try {
          await this.ha.send({ type: "input_number/create", name: m.name, min: m.min, max: m.max, step: m.step, mode: "box", unit_of_measurement: m.unit, icon: m.icon });
          this.meters[m.key] = true;
        } catch {}
      }
    }
    this.last = {};
    this.check();
  }

  async check() {
    if (!this.enabled) return;
    const r = await this.read();
    if (!r) return;
    this.reading = r;
    const status = this.classify(r);
    const prev = this.status;
    this.status = status;
    this.onStatus?.(status, prev, r);
    this._report(r, status);
  }

  _report(r, status) {
    if (!this.ha.connected) return;
    for (const m of METERS) {
      const v = r[m.key];
      if (!this.meters[m.key] || v == null) continue;
      // only send real changes (temperature to 0.5 °C) to keep HA's history tidy
      const rounded = m.key === "temperature" ? Math.round(v * 2) / 2 : v;
      if (this.last[m.key] === rounded) continue;
      this.last[m.key] = rounded;
      this.ha.callService("input_number", "set_value", { entity_id: m.entity, value: rounded }).catch(() => {});
    }
    const key = `${status}|${r.level}|${r.temperature}|${r.charging}|${r.health}`;
    const now = Date.now();
    if (key === this._lastKey && now - (this._lastAt || 0) < 5 * 60000) return;
    this._lastKey = key; this._lastAt = now;
    this.ha.fireEvent("rocky_battery", { ...r, status }).catch(() => {});
  }

  describe() {
    if (!this.enabled) return "Battery monitor is off.";
    const r = this.reading;
    if (!r) return "No battery reading yet.";
    const parts = [];
    if (r.level != null) parts.push(`${r.level}%`);
    if (r.temperature != null) parts.push(`${r.temperature.toFixed(1)} °C`);
    parts.push(r.full ? "full" : r.charging ? "charging" : r.plugged === "unplugged" ? "on battery" : "plugged in");
    if (r.health && r.health !== "unknown") parts.push(`health ${r.health}`);
    return parts.join(" · ") + (this.status !== "ok" ? ` · ⚠ ${this.status}` : "");
  }
}
