// Minimal Home Assistant WebSocket client with auto-reconnect.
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

  connect(baseUrl, token) {
    this.baseUrl = (baseUrl || location.origin).replace(/\/+$/, "");
    this.token = token;
    this._open();
  }

  _open() {
    const url = this.baseUrl.replace(/^http/, "ws") + "/api/websocket";
    let ws;
    try { ws = new WebSocket(url); } catch (e) { return this._retry(); }
    this.ws = ws;
    ws.onmessage = (m) => this._handle(JSON.parse(m.data));
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false;
      this.pending.forEach(({ reject }) => reject(new Error("disconnected")));
      this.pending.clear();
      this.subs.clear();
      if (was) this.emit("status", "disconnected");
      this._retry();
    };
    ws.onerror = () => {};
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
    return this.send({ type: "subscribe_events", ...(r.event_type ? { event_type: r.event_type } : {}) })
      .catch((e) => { this.subs.delete(id); console.warn("subscribe failed", r.event_type, e); });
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
