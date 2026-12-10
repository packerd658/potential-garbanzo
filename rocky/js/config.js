// Default configuration. Anything set in the on-screen Settings panel
// (stored in this device's localStorage) overrides these values.
export default {
  name: "Rocky",
  style: "eyes", // "eyes" = big screen eyes + mouth, "rocky" = five-legged rock body

  // Home Assistant base URL. Leave blank when this page is served by HA
  // itself (http://<ha>:8123/local/rocky/index.html) — same origin is used.
  haUrl: "",
  language: "en",

  // Assist conversation agent used when you hold-to-talk.
  // Blank = HA default agent. Use e.g. "conversation.claude" if you set up
  // an LLM agent with the Rocky prompt from homeassistant/rocky_prompt.md.
  conversationAgent: "",

  // Wyoming / Assist satellite running on the same phone. Blank = auto-detect
  // (used if there is exactly one assist_satellite.* entity, or one whose id
  // contains "s8", "rocky" or "desk"). Rocky's face follows the satellite
  // (listening / thinking / talking) and hold-to-talk starts a conversation on it.
  satelliteEntity: "",
  // Speak Rocky's own lines through the satellite (HA's TTS, e.g. Piper)
  // instead of the phone's TTS engine.
  speakViaSatellite: true,

  // Android app only: Rocky streams the phone mic to Home Assistant and HA's
  // openWakeWord add-on listens for the wake word set in your voice pipeline
  // (e.g. a custom "hey_rocky"). See homeassistant/wake_word.md.
  wakeWord: true,
  wakePipeline: "", // pipeline id; blank = your preferred pipeline
  // Rewrite plain HA replies into Rocky-speak (turn off if your agent already talks like Rocky).
  rockifyReplies: true,

  translatorVoice: true, // speak the "translation" after the chords
  // Voice for the translation:
  //   rocky | deep | squeaky | clean  -> Home Assistant TTS played through Rocky's voice effects
  //   phone                           -> the phone's own TTS engine, no effects
  voice: "rocky",
  ttsEngine: "", // HA TTS entity, e.g. "tts.piper"; blank = auto-detect
  chordVolume: 0.5,
  ttsPitch: 0.7,
  ttsRate: 1.05,

  // Quiet hours: Rocky sleeps (dim, no idle chatter). 24h clock.
  // Night mode (dim screen, Rocky sleeps, closed-eye screensaver).
  // "HH:MM" 24-hour times, or whole hours as numbers.
  sleep: { start: "20:30", end: "08:00" },
  idleChatter: true,

  // Screensaver: after this many quiet minutes show a dim, drifting clock with
  // date, weather and small blinking eyes (protects the OLED screen). 0 = off.
  screensaverMinutes: 5,

  // Hunger: Rocky gets hungry and you feed him with a button in Home Assistant.
  // The button helper is created automatically if it doesn't exist.
  hunger: true,
  feedEntity: "input_button.feed_rocky",
  createFeedButton: true,
  peckishAfterHours: 6,   // awake hours since the last meal (night mode doesn't count)
  hungryAfterHours: 10,
  starvingAfterHours: 14,

  // Boredom: Rocky gets bored and you play with him with a button in HA
  // (input_button.play_with_rocky, created automatically).
  boredom: true,
  playEntity: "input_button.play_with_rocky",
  createPlayButton: true,
  restlessAfterHours: 2,  // awake hours since the last play
  boredAfterHours: 4,
  veryBoredAfterHours: 6,
  // Keep input_number.rocky_hunger / input_number.rocky_boredom (0-100 %) up
  // to date for dashboard meters (created automatically).
  createMeters: true,

  // Neglect: if he stays starving or very bored for too long (awake hours
  // only), Rocky packs up and leaves. Leave food AND a toy out (press Feed
  // and Play in HA) to get him back. input_boolean.rocky_is_home shows it.
  canLeave: true,
  leaveAfterStarvingHours: 6,   // awake hours spent starving before he leaves
  leaveAfterVeryBoredHours: 10, // awake hours spent very bored before he leaves
  returnDelaySeconds: 20,       // after food and a toy are out

  // Phone battery watch (Android app gives temperature too). Rocky warns
  // when the phone gets hot and reports level/temperature to HA:
  // input_number.rocky_phone_battery / input_number.rocky_phone_temperature.
  batteryMonitor: true,
  batteryWarmC: 40,
  batteryHotC: 45,
  batteryCriticalC: 50,
  batteryLowPercent: 15,

  // Android app only: Rocky looks for faces with the phone's front camera.
  // Only face positions are used, on the phone; no pictures are saved or sent.
  // His eyes follow you, he greets you when you sit down and wakes from the
  // screensaver when you look at him. Off at night and when the phone is hot.
  camera: true,
  // Ignore the wake word when the camera hasn't seen anyone for 30 s
  // (stops background noise waking him). Only applies while the camera is on.
  wakeNeedsSomeone: true,

  // React when the phone gets knocked off its stand (accelerometer).
  dropReactions: true,
  cameraFinder: "auto",        // auto (= software) | software | chip (camera's own face detection; misses faces on the S8+)
  cameraFlip: "none",          // none | x | y | both, if his eyes look the wrong way
  cameraGreetAfterMinutes: 10, // say hello if you were gone at least this long
  cameraGoneSeconds: 90,       // no face for this long = you left
  cameraSaverMinutes: 1,       // screensaver this soon after you leave
  cameraHoldSeconds: 8,        // keep looking at your last spot when the camera briefly loses you
  cameraMinScore: 0.2,         // ignore face guesses less sure than this (0..1)

  weatherEntity: "weather.home", // used for the double-tap report

  // Optional HA scripts run when a mood starts (e.g. the ESPHome wiggle base).
  moodScripts: {
    // excited: "script.rocky_base_wiggle",
  },

  // Reactions to Home Assistant state changes.
  //   entity: exact id or glob ("person.*", "binary_sensor.*_door")
  //   to / from: optional state match
  //   say: list of lines; {name} = friendly name, {state} = new state
  //   mood: idle | happy | excited | curious | sad | alarm | sleepy
  //   cooldown: seconds before this rule may fire again for the same entity
  reactions: [
    { entity: "person.*", to: "home", say: ["{name} home! Good good good!", "{name} back! I am happy, very."], mood: "excited", cooldown: 300 },
    { entity: "person.*", from: "home", say: ["{name} leave. Come back soon, question?"], mood: "sad", cooldown: 300 },
    { entity: "binary_sensor.*door*", to: "on", say: ["Door open. Who is there, question?"], mood: "curious", cooldown: 60 },
    { entity: "binary_sensor.*smoke*", to: "on", say: ["Smoke! Danger! Go go go!"], mood: "alarm", cooldown: 30 },
    { entity: "binary_sensor.*leak*", to: "on", say: ["Water where water not belong! Bad!"], mood: "alarm", cooldown: 60 },
    { entity: "sensor.*washer*", to: "idle", say: ["Washing machine finish. Clothes clean, yes."], mood: "happy", cooldown: 600 },
  ],
};
