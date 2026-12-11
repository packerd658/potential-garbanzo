// Always-on wake word via Home Assistant's Assist pipeline.
//
// The Android app streams the phone's microphone (16 kHz PCM) here; we pass
// it to HA with `assist_pipeline/run` starting at the wake_word stage. HA's
// openWakeWord add-on listens for the wake word (e.g. a custom "hey_rocky"),
// then HA does speech-to-text, the conversation agent and text-to-speech.
// We get the transcript, the reply text and a URL to the reply audio.

import { native } from "./native.js";

const b64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export class WakeWord {
  /**
   * cb: { onWake() (return false to ignore this wake-up), onQuiet() (woke but nothing came of it), onHeard(text), onReply({text, audioUrl, error}), onError(code, message), onState(state) }
   */
  constructor(ha, settings, cb) {
    this.ha = ha;
    this.s = settings;
    this.cb = cb;
    this.running = false;
    this.paused = false;   // don't feed audio while Rocky himself is talking
    this.runId = null;
    this.handler = null;   // binary handler id for the current run
    this.streaming = false;
    this.failures = 0;
    this.conversationId = undefined;
    // live diagnostics shown in Settings
    this.stats = { runs: 0, chunks: 0, level: 0, last: "", error: "", wakes: 0, ignored: 0, phase: "not started", log: [] };
    window.__rockyMic = (b64) => this._audio(b64);
  }

  get available() { return !!(native && native.startMic); }

  start() {
    if (!this.available || this.running) return;
    this.running = true;
    native.startMic();
    this._next();
  }

  stop() {
    this.running = false;
    native?.stopMic?.();
    this._finishRun();
  }

  pause(on) {
    this.paused = on;
    if (!on && this.running && this.runId === null) this._next();
  }

  // Skip the wake word and listen right away (hold-to-talk).
  talkNow() {
    if (!this.running) return false;
    this._finishRun(true);
    this.pendingStage = "stt";
    this._next();
    return true;
  }

  _audio(b64) {
    const bytes = b64ToBytes(b64);
    // microphone loudness 0..1 for the level meter
    const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    let s = 0;
    for (let i = 0; i < pcm.length; i += 4) s += pcm[i] * pcm[i];
    this.stats.level = Math.min(1, Math.sqrt(s / (pcm.length / 4 || 1)) / 6000);
    if (!this.streaming || this.paused || this.handler === null) return;
    this.stats.chunks++;
    this.ha.sendAudio(this.handler, bytes);
  }

  _finishRun(sendEnd) {
    if (sendEnd && this.handler !== null) this.ha.sendAudio(this.handler, null);
    if (this.runId !== null) this.ha.endRun(this.runId);
    this.runId = null;
    this.handler = null;
    this.streaming = false;
  }

  async _next() {
    clearTimeout(this._retry);
    if (!this.running || this.paused || this.runId !== null) return;
    if (!this.ha.connected) { this._phase("waiting for Home Assistant connection"); this._retry = setTimeout(() => this._next(), 3000); return; }
    const startStage = this.pendingStage || "wake_word";
    this.pendingStage = null;

    let reply = { text: "", audioUrl: null, error: null };
    let woke = startStage !== "wake_word";
    const payload = {
      start_stage: startStage,
      // when Rocky rewrites replies in his own words he synthesises them himself
      end_stage: this.s.rockifyReplies ? "intent" : "tts",
      // HA cancels a whole run after `timeout` seconds (default 300), so ask
      // for slightly longer than the wake word wait; then just start again.
      timeout: startStage === "wake_word" ? 1260 : 120,
      input: { sample_rate: 16000, ...(startStage === "wake_word" ? { timeout: 1200, noise_suppression_level: 2 } : {}) },
      ...(this.s.wakePipeline ? { pipeline: this.s.wakePipeline } : {}),
      ...(this.conversationId ? { conversation_id: this.conversationId } : {}),
    };
    this.cb.onState?.(startStage === "wake_word" ? "waiting" : "listening");

    this.stats.runs++;
    this._phase("asking Home Assistant to start listening…");
    const onEvent = (ev) => {
      const d = ev.data || {};
      this.stats.last = ev.type;
      this._log(ev.type + (ev.type === "error" ? ` (${d.code})` : ""));
      switch (ev.type) {
        case "run-start":
          this.handler = d.runner_data?.stt_binary_handler_id ?? null;
          this.streaming = this.handler !== null;
          if (this.streaming) this.failures = 0;
          this._phase(this.streaming ? (startStage === "wake_word" ? "listening for the wake word" : "listening to you") : "HA gave no audio channel");
          break;
        case "wake_word-end":
          if (d.wake_word_output && Object.keys(d.wake_word_output).length) {
            this.failures = 0;
            if (this.cb.onWake?.() === false) {
              // e.g. nobody at the desk: probably the TV. Drop this round and keep listening.
              this.stats.ignored++;
              this._log("wake word ignored");
              this._finishRun(true);
              this._phase("listening for the wake word");
              this._retry = setTimeout(() => this._next(), 300);
              return;
            }
            this.stats.wakes++;
            woke = true;
          }
          break;
        case "stt-vad-end":
        case "stt-end":
          this.streaming = false; // HA has the utterance; stop sending audio
          if (ev.type === "stt-end") this.cb.onHeard?.(d.stt_output?.text || "");
          break;
        case "intent-end": {
          const out = d.intent_output || {};
          reply.text = out.response?.speech?.plain?.speech || "";
          if (out.conversation_id) this.conversationId = out.conversation_id;
          if (out.response?.response_type === "error") reply.error = "intent";
          break;
        }
        case "tts-end":
          if (d.tts_output?.url) reply.audioUrl = this.ha.url(d.tts_output.url);
          break;
        case "error":
          this._onError(d.code, d.message);
          break;
        case "run-end":
          this._finishRun();
          this._phase("finished one round; starting the next");
          if (reply.text || reply.audioUrl) {
            this.cb.onReply?.(reply); // app calls pause(false) when done speaking
            return;
          }
          if (woke) this.cb.onQuiet?.();
          if (this.running) {
            this._retry = setTimeout(() => this._next(), this.failures ? Math.min(30000, 1000 * 2 ** this.failures) : 200);
          }
          break;
      }
    };

    try {
      this.runId = await this.ha.runPipeline(payload, onEvent);
      this._log("HA accepted the request");
    } catch (e) {
      this.runId = null;
      this._log("HA refused: " + e.message);
      this._onError("start-failed", e.message);
      const wait = Math.min(30000, 2000 * 2 ** this.failures);
      this._phase(`HA refused to start (${e.message}); retrying in ${Math.round(wait / 1000)} s`);
      this._retry = setTimeout(() => this._next(), wait);
    }
  }

  _phase(p) { this.stats.phase = p; }
  _log(t) {
    const d = new Date();
    this.stats.log.push(`${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} ${t}`);
    if (this.stats.log.length > 6) this.stats.log.shift();
  }

  _onError(code, message) {
    this.stats.error = `${code}${message ? ": " + message : ""}`;
    // timeouts and "no speech" are normal; anything else is worth reporting once
    if (["timeout", "wake-word-timeout", "stt-no-text-recognized", "stt-stream-failed", "stt-no-audio"].includes(code)) return;
    this.failures++;
    // a fresh conversation avoids being stuck on a broken/foreign one
    if (/^intent-/.test(code)) this.conversationId = undefined;
    if (this.failures === 1 || this.failures % 10 === 0) this.cb.onError?.(code, message);
  }
}
