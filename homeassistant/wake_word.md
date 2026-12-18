# Wake word ("Hey Rocky")

The **Rocky Android app** listens for the wake word itself. It streams the phone's microphone
to Home Assistant, where the **openWakeWord** add-on listens for the word. Then HA turns your
speech into text, answers, and turns the answer into speech. Rocky plays the answer on the
phone's speaker and moves his mouth.

```
phone mic ─► Rocky app ─► HA Assist pipeline: openWakeWord ─► speech-to-text ─► agent ─► TTS
                 ▲                                                                       │
                 └──────────── reply text + audio (mouth moves, subtitles) ◄─────────────┘
```

No Google services and no separate satellite app are needed. *Wyoming Android TTS* can be the
pipeline's text-to-speech, so answers use the phone's own voice engine.

> This needs the **APK**. A browser page in Fully Kiosk can't use the microphone over plain
> `http://`. Don't run another wake word app on the phone at the same time, because only one
> app can use the microphone.

## 1. Home Assistant add-ons

Settings → Add-ons → Add-on store:

- **openWakeWord** (wake word)
- **Whisper** or **Speech-to-Phrase** (speech-to-text). Skip this if you use Home Assistant Cloud.

Each add-on is discovered under Settings → Devices & services → **Wyoming Protocol**. Click
**Add** on each, and on *Wyoming Android TTS* if you haven't already.

## 2. Voice pipeline

Settings → **Voice assistants** → open your assistant (or **Add assistant**):

- **Conversation agent:** Home Assistant, or your LLM agent with [`rocky_prompt.md`](rocky_prompt.md)
- **Speech-to-text:** Whisper / Speech-to-Phrase
- **Text-to-speech:** Wyoming Android TTS (or Piper)
- Use the **⋮** menu (top right) → **Add streaming wake word** → openWakeWord and pick a word.

Make it the **preferred** assistant (star), or put its pipeline id in `wakePipeline` in
`rocky/js/config.js`.

## 3. Try it with a built-in word first

Pick **"hey jarvis"** or **"okay nabu"** in step 2, open Rocky, and allow the microphone when
asked. A small teal dot next to the clock means he's listening for the wake word. Say the
word, and his eyes switch to *listening*. Then say "turn on the kitchen light".

Tap ⚙ to turn *Listen for wake word* on or off.

## 4. Use the ready-made "Hey Rocky" model

[`wakeword/hey_rocky.tflite`](wakeword/hey_rocky.tflite) is an openWakeWord model already
trained for "hey rocky":
- 5,000 synthetic speakers, plus sound-alikes like "hey ricky" and "hey becky" as negatives
- about 2,000 hours of ordinary audio as negatives

1. Copy `hey_rocky.tflite` into `/share/openwakeword/` on HA. Use the Samba share or File
   editor add-on, and create the folder if needed.
2. Restart the **openWakeWord** add-on.
3. In your assistant's **⋮ → wake word** setting, choose **hey_rocky**.

Test results (fresh voices it never trained on):
- "hey rocky" at the start of a sentence: 20/20 detected.
- Mid-sentence ("okay so hey rocky…"): usually not detected, so start with it.
- "hey rocket" sounds almost identical and can wake him.
- About 0.4 false wakes per hour at threshold 0.5 on 11 hours of mixed speech and music;
  about 0.2 at 0.8.

[`wakeword/hey_rocky_v2.tflite`](wakeword/hey_rocky_v2.tflite) is a larger alternative. It catches
slightly more (59% vs 54% on hard noisy test clips) but has more false wakes at the same
setting (0.8/hour at threshold 0.5). Use it with the threshold raised to about 0.9, where it
matches v1. It also ignores "the rocket launch was rocky…". Start with v1. Try v2 if he
misses you too often.

## 5. Train your own (optional)

To train your own version (or a different phrase), use Home Assistant's free online
notebook:

1. Open [Create your own wake word](https://www.home-assistant.io/voice_control/create_wake_word/)
   and its Google Colab notebook.
2. Type `hey rocky`, press play to hear the pronunciation, and adjust the spelling if
   needed (`hey rocki`, `hay rocky`).
3. **Run all** and wait 30–60 min. Download `hey_rocky.tflite`.
4. Copy it into `/share/openwakeword/` on HA (Samba share or File editor / Studio Code
   Server add-on). Restart the **openWakeWord** add-on.
5. Back in your assistant's wake word setting, choose **hey_rocky**.

**Tuning:** in the openWakeWord add-on options, raise the *threshold* or *trigger level* if
he wakes up by accident. Lower it if he misses you.

## Troubleshooting

| Rocky says | Fix |
|---|---|
| "House brain has no wake word engine" | Install and add openWakeWord (step 1), then add a streaming wake word to the pipeline (step 2) |
| "House brain has no ears" | Set a speech-to-text engine in the pipeline |
| "I need microphone permission" | Android Settings → Apps → Rocky → Permissions → Microphone |
| "Microphone busy" | Close any other app that uses the mic (another satellite or a recorder) |
