Rocky, a Home Assistant desk companion for an old Android phone, with a personality inspired by Rocky from *Project Hail Mary*.

## Downloads

| File | What it is |
|---|---|
| `rocky-deskbot.apk` | The Android app (Android 7+; built for a Galaxy S8+). Open it on the phone to install. |
| `hey_rocky.tflite` | "Hey Rocky" wake word for HA's openWakeWord add-on. **Start with this one.** |
| `hey_rocky_v2.tflite` | Larger alternative wake word model. Use it with the openWakeWord threshold at about 0.9. |

## Install

1. Download `rocky-deskbot.apk` on the phone and open it. Allow "Install unknown apps" when asked.
2. Open Rocky, press **Back** for Settings, and enter your HA address (`http://<ip>:8123`) and a long-lived access token. Press **Test connection**, then **Save**.
3. Wake word:
   1. Copy `hey_rocky.tflite` to `/share/openwakeword/` on HA and restart the openWakeWord add-on.
   2. In Settings → Voice assistants → your assistant → ⋮ → wake word, choose **hey_rocky**.
4. To feed him, add the **Feed Rocky** button (`input_button.feed_rocky`, created automatically) to a dashboard.

Full guides: `README.md` and `homeassistant/wake_word.md`.

## Features

- **Look:** eyes and mouth (default) or a 3D five-legged rock body, with moods and blinking.
- **Voice:** musical chords, a translator voice with Rocky effects, and Rocky-speak replies.
- **Wake word:** "Hey Rocky" through HA's Assist pipeline (no Google services needed).
- **Reactions:** responds to HA events such as people arriving, doors, smoke and leaks. Automations can make him talk with `rocky_say`.
- **Screensaver:** a drifting clock, date and weather.
- **Night mode:** from 8:30 PM to 8:00 AM.
- **Hunger:** he gets hungry; feed him with a button in the HA app.

**Upgrading:** this APK is signed by GitHub's build with a development key. If Android refuses to install it over a copy from somewhere else, uninstall the old one first. Your settings are kept on the phone until you uninstall.
