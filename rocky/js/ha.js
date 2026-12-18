// Minimal Home Assistant WebSocket client with auto-reconnect.

// "192.168.1.5:8123/lovelace/0" -> "http://192.168.1.5:8123"
export function normalizeUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = "http://" + u;
  u = u.replace(/^ws(s?):/i, "http$1:");
  try { return new URL(u).origin; } catch { return u.replace(/\/+$/, ""); }
}

// Long-lived tokens are ~180 characters with two dots (a JWT). Pasting often
// adds spaces, line breaks or quotes, which HA then rejects.
export function cleanToken(t) {
  return (t || "").replace(/^\s*(bearer\s+)/i, "").replace(/["'\s\u200B-\u200D\uFEFF]/g, "");
}
export function tokenProblem(t) {
  if (!t) return "No token entered.";
  if (t.split(".").length !== 3 || t.length < 100)
    return `That doesn't look like a long-lived access token (it should be one long line of about 180 characters with two dots; this one is ${t.length} characters). Create one in HA under your Profile → Security → Long-lived access tokens, copy it straight away, and paste it here.`;
  return null;
}

// Try one connection + login and explain the result in plain words.
export function testConnection(baseUrl, token, timeoutMs = 8000) {
  token = cleanToken(token);
  return new Promise((resolve) => {
    const base = normalizeUrl(baseUrl);
    if (!base) return resolve({ ok: false, msg: "Enter your Home Assistant address, e.g. http://192.168.1.50:8123" });
    let ws, done = false;
    const finish = (ok, msg) => { if (done) return; done = true; clearTimeout(t); try { ws.close(); } catch {} resolve({ ok, msg }); };
    const t = setTimeout(() => finish(false, `No answer from ${base}. Check the IP address and port (usually 8123), and that the phone is on the same Wi-Fi.` +
      (/\.local\b/i.test(base) ? " Android can't look up .local names: use the IP address instead." : "")), timeoutMs);
    try { ws = new WebSocket(base.replace(/^http/, "ws") + "/api/websocket"); }
    catch (e) { return finish(false, "That address doesn't look right: " + base); }
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.type === "auth_required") {
        const bad = tokenProblem(token);
        if (bad) return finish(false, `Found Home Assistant at ${base}. ` + bad);
        ws.send(JSON.stringify({ type: "auth", access_token: token }));
      } else if (msg.type === "auth_ok") finish(true, `Connected to Home Assistant ${msg.ha_version || ""} at ${base}.`);
      else if (msg.type === "auth_invalid") finish(false, `Found Home Assistant at ${base}, but it rejected the token. It may be incomplete, deleted, or from a different Home Assistant. Create a new long-lived token (Profile → Security), copy it straight away and paste it again.`);
    };
    ws.onerror = () => setTimeout(() => finish(false, `Can't reach ${base}.` +
      (/\.local\b/i.test(base) ? " Android can't look up .local names: use the IP address instead (e.g. http://192.168.1.50:8123)." :
       /^https:/.test(base) ? " If HA uses a self-signed certificate, try the plain http:// address on your Wi-Fi." :
       " Check the IP address and port (usually 8123) and that the phone is on the same Wi-Fi.")), 300);
  });
}
export class HomeAssistant {
  constructor() {
    this.ws = null;
    this.id = 1;
    this.pending = new Map();
    this.subs = new Map(); // id -> callback
    this.subRequests = []; // [{event_type, cb}] re-subscribed after reconnect
    this.listeners = {};
    this.connected = false;
    this.backoff = 1000;
  }

  on(evt, cb) { (this.listeners[evt] = this.listeners[evt] || []).push(cb); }
  emit(evt, ...a) { (this.listeners[evt] || []).forEach((cb) => cb(...a)); }

  // baseUrl may be one address or a list (e.g. [home, away]). Each failed
  // attempt moves on to the next address; after losing a working connection
  // it starts again from the first one.
  connect(baseUrl, token) {
    const list = (Array.isArray(baseUrl) ? baseUrl : [baseUrl]).map(normalizeUrl).filter(Boolean);
    this.urls = [...new Set(list)];
    if (!this.urls.length) this.urls = [location.origin];
    this.urlIndex = 0;
    this.baseUrl = this.urls[0];
    this.token = cleanToken(token);
    this._open();
  }

  _open() {
    this.baseUrl = this.urls[this.urlIndex];
    const url = this.baseUrl.replace(/^http/, "ws") + "/api/websocket";
    let ws;
    try { ws = new WebSocket(url); } catch (e) { return this._failed(); }
    this.ws = ws;
    // An address that can't be reached can hang for a long time; give up after
    // a while so the other address gets a turn.
    clearTimeout(this._ct);
    if (this.urls.length > 1) this._ct = setTimeout(() => { if (!this.connected && this.ws === ws) ws.close(); }, this.connectTimeoutMs || 7000);
    ws.onmessage = (m) => this._handle(JSON.parse(m.data));
    ws.onclose = () => {
      clearTimeout(this._ct);
      if (this.ws !== ws) return;
      const was = this.connected;
      this.connected = false;
      this.pending.forEach(({ reject }) => reject(new Error("disconnected")));
      this.pending.clear();
      this.subs.clear();
      if (was) { this.emit("status", "disconnected"); this.urlIndex = 0; this._retry(); }
      else this._failed();
    };
    ws.onerror = () => {};
  }

  // This address didn't work: try the next one straight away, and only wait
  // (longer each time) once every address has been tried.
  _failed() {
    this.urlIndex = (this.urlIndex + 1) % this.urls.length;
    if (this.urlIndex !== 0) { clearTimeout(this._t); this._t = setTimeout(() => this._open(), 200); return; }
    this._retry();
  }

  // Try again right now (e.g. the phone just switched networks), home address first.
  reconnectNow() {
    if (this.connected || !this.urls) return;
    clearTimeout(this._t);
    if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch {} }
    this.urlIndex = 0; this.backoff = 1000;
    this._open();
  }

  _retry() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this._open(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 30000);
  }

  async _handle(msg) {
    if (msg.type === "auth_required") {
      this.ws.send(JSON.stringify({ type: "auth", access_token: this.token }));
    } else if (msg.type === "auth_ok") {
      clearTimeout(this._ct);
      this.connected = true;
      this.backoff = 1000;
      this.id = 1;
      for (const r of this.subRequests) await this._subscribe(r);
      this.emit("status", "connected");
    } else if (msg.type === "auth_invalid") {
      this.emit("status", "auth_invalid");
      this.ws.onclose = null;
      this.ws.close();
    } else if (msg.type === "event") {
      const cb = this.subs.get(msg.id);
      if (cb) cb(msg.event);
    } else if (msg.type === "result") {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.success ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message || "HA error"));
    }
  }

  send(payload) {
    if (!this.connected) return Promise.reject(new Error("not connected"));
    const id = this.id++;
    this.ws.send(JSON.stringify({ id, ...payload }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error("timeout"));
      }, 30000);
    });
  }

  _subscribe(r) {
    const id = this.id;
    this.subs.set(id, r.cb);
    return this.send(r.msg || { type: "subscribe_events", ...(r.event_type ? { event_type: r.event_type } : {}) })
      .catch((e) => { this.subs.delete(id); console.warn("subscribe failed", r.event_type, e); });
  }

  // Any subscription message (e.g. subscribe_trigger); also renewed after reconnecting.
  subscribeMessage(msg, cb) {
    const r = { msg, cb };
    this.subRequests.push(r);
    if (this.connected) this._subscribe(r);
  }

  subscribe(event_type, cb) {
    const r = { event_type, cb };
    this.subRequests.push(r);
    if (this.connected) this._subscribe(r);
  }

  getStates() { return this.send({ type: "get_states" }); }

  // Start an Assist pipeline run. Events stream to onEvent({type, data}).
  // Returns the run's message id (pass it to endRun when finished).
  async runPipeline(payload, onEvent) {
    const id = this.id;
    this.subs.set(id, onEvent);
    try {
      await this.send({ type: "assist_pipeline/run", ...payload });
    } catch (e) {
      this.subs.delete(id);
      throw e;
    }
    return id;
  }

  endRun(id) { this.subs.delete(id); }

  // Binary audio frame for a pipeline run: [handler id byte][PCM16 bytes].
  // An empty payload tells HA the audio stream has ended.
  sendAudio(handlerId, bytes) {
    if (!this.connected || this.ws.readyState !== 1) return;
    const buf = new Uint8Array(1 + (bytes ? bytes.length : 0));
    buf[0] = handlerId;
    if (bytes) buf.set(bytes, 1);
    this.ws.send(buf);
  }

  // Ask HA's text-to-speech for an audio URL (works over the WebSocket, so no CORS issues).
  // Leave `language` out to use the engine's own default (engines often want
  // "en-US" / "en_US" rather than "en" and refuse anything else).
  async ttsUrl(engine, message, language) {
    let id = `media-source://tts/${engine}?message=${encodeURIComponent(message)}`;
    if (language) id += `&language=${encodeURIComponent(language)}`;
    const res = await this.send({ type: "media_source/resolve_media", media_content_id: id });
    return res.url;
  }

  url(path) { return /^https?:/.test(path) ? path : this.baseUrl + path; }

  callService(domain, service, service_data = {}) {
    return this.send({ type: "call_service", domain, service, service_data });
  }

  fireEvent(event_type, event_data = {}) {
    return this.send({ type: "fire_event", event_type, event_data });
  }

  async converse(text, { language, agent_id, conversation_id } = {}) {
    const res = await this.send({
      type: "conversation/process",
      text,
      ...(language ? { language } : {}),
      ...(agent_id ? { agent_id } : {}),
      ...(conversation_id ? { conversation_id } : {}),
    });
    return {
      speech: res?.response?.speech?.plain?.speech || "",
      conversation_id: res?.conversation_id,
      type: res?.response?.response_type,
    };
  }
}
