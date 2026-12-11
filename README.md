# Rocky desk bot

An animated desk companion for an old phone (built for a **Galaxy S8+** on a stand), with Rocky's
personality from *Project Hail Mary*. There are two looks, which you switch in Settings → *Look*:

- **Eyes & mouth** (default): a black screen with two big glowing eyes and a mouth. He blinks,
  glances around, looks toward where you touch, and his mouth moves when he talks. Each mood
  changes the eyelids and the eye colour.
- **Rocky**: a 3D five-sided rock shell on five jointed legs with three-fingered hands. He has no
  eyes, so he shows mood through posture and the glow of the voice vent on his shell. He "talks" in musical chords,
with a translator subtitle and optional TTS voice, and he's wired into Home Assistant.

| Gesture | What happens |
|---|---|
| Tap | Poke him (chirp, wiggle, sometimes a comment). Fires `rocky_poked` in HA |
| Double-tap | Time + weather report |
| Hold | Talk to him. Speech goes to HA Assist, the reply comes back in Rocky-speak |
| ⚙ (top right) | Settings |

He reacts to HA by himself (people arriving or leaving, doors, smoke, leaks, laundry), sleeps
during quiet hours, fidgets and mutters when idle, and any automation can make him speak.

```
rocky/                      the web app (copy this to Home Assistant)
  index.html, style.css
  js/config.js              ← your reactions, quiet hours, weather entity, etc.
  js/app.js  body.js  voice.js  brain.js  ha.js
homeassistant/
  rocky_automations.yaml    example automations (morning brief, laundry, 3-poke lamp…)
  rocky_prompt.md           personality prompt for an LLM Assist agent
esphome/rocky-base.yaml     optional servo turntable so he can physically wiggle
stand/                      3D-printable Rocky stand for the S8+ (STL + OpenSCAD)
```

## Phones without Google (Fully Kiosk + Wyoming satellite)

If the phone runs Fully Kiosk Browser and a Wyoming voice satellite with no Google apps, let
the satellite do the voice work:

- **Rocky follows the satellite.** He auto-detects the `assist_satellite.*` entity (or set it in
  Settings). When you say the wake word his face goes to *listening*, then *thinking*, and
  his mouth moves while the satellite speaks HA's answer.
- **His own lines are spoken through the satellite.** Reactions, greetings and `rocky_say`
  are sent with `assist_satellite.announce`, so you hear HA's voice (for example Piper) and
  the phone doesn't need a TTS engine.
- **Holding the screen** starts a conversation on the satellite with
  `assist_satellite.start_conversation`, so you can talk without the wake word.
- The phone's microphone stays with the satellite. Rocky never opens it in this mode.
- **Wake word "Hey Rocky":** the Android app listens on the phone's microphone and HA's
  openWakeWord add-on detects the word. No separate satellite app is needed. See
  [`homeassistant/wake_word.md`](homeassistant/wake_word.md).

**Fully Kiosk setup (no APK needed)**
1. Copy `rocky/` to `/config/www/rocky/` on HA (see step 1 below).
2. Fully → Settings → **Start URL**: `http://<ha>:8123/local/rocky/index.html?autowake=1`
3. **Web Content Settings:** turn on *Autoplay videos* (this also allows Web Audio).
4. **Device Management:** turn on *Keep screen on* and *Launch on boot*. Set the orientation to
   landscape.
5. Open the page, tap ⚙ and paste a long-lived token.
6. Recommended: use **Aurora Store** to update **Android System WebView**, the browser engine
   Fully uses.

To use the APK instead, install it with a file manager from F-Droid (for example *Material
Files*) or `adb install`. Then turn off *Launch on boot* in Fully so the two kiosks don't
fight over the screen.

Announcements and `start_conversation` need a recent Home Assistant and a satellite that
supports them. If an announce fails, Rocky falls back to the phone's TTS. Without Google,
the phone may not have a TTS engine; install *RHVoice* from F-Droid or untick *Translator
voice*.

## Rocky's voice and personality

**Voice.** Rocky "speaks" a short phrase of musical chords (his own language), then the
translation. The translation comes from Home Assistant's text-to-speech (Wyoming Android TTS,
Piper…, auto-detected) and plays through his voice effects:
- a lower pitch
- an alien ring-modulator buzz
- a doubled chorus
- a soft chord pad underneath that swells with his words

His mouth (or shell vent) moves with the real loudness of the audio. Pick a style under
Settings → *Voice*: **Rocky**, **Rocky deep**, **Rocky squeaky**, **HA voice without effects**,
or the **phone's TTS engine**. If HA's TTS can't be reached, he falls back to the phone.

**Personality.** With *Rewrite replies in Rocky-speak* on, every Home Assistant answer
(voice commands, wake word, `rocky_say`) is rewritten in his style:
- short sentences with no articles
- questions end in "…, question?"
- emphasis by repeating words ("good good", "very very good")
- "very" moved to the end ("nice, very")
- "Sad." instead of "Sorry", "Yes yes." instead of "Sure"
- proud engineer remarks after actions
- calls you "friend"

Example: *"Sure, I have turned on the kitchen light."* becomes *"Yes yes. I have turned on kitchen
light. I am good engineer."*

**Kind words.** Short phrases like "I like you", "love you", "you're the best",
"good job Rocky", "I missed you" or "hug" are answered by Rocky himself (with floating hearts),
not by the house brain. Mean words make him sad. Requests ("I'd like you to turn on the light")
still go to Home Assistant as usual.

**Knocked off his stand.** The Android app reads the phone's motion sensor. If he falls he
yelps, complains if he's left lying on the floor, and thanks you when you stand him back up.
Home Assistant gets `rocky_dropped` (`{hard, flat}`) and `rocky_picked_up` events. Turn it off
in Settings → "React when he gets knocked off his stand".

**Waking up by mistake.** Room noise can sound like his wake word. While the camera is on, he
ignores the wake word if he hasn't seen anyone for 30 seconds (Settings → "Only answer the wake
word when he can see someone"). If he still wakes too easily, raise **Trigger level** in the
openWakeWord add-on's configuration (e.g. 2, so the word has to match twice in a row).

For real conversation (jokes, opinions, follow-up questions), use an LLM conversation agent
with [`homeassistant/rocky_prompt.md`](homeassistant/rocky_prompt.md) and untick the
rewrite option.

## Feeding Rocky

Rocky gets hungry, and you feed him with a **Feed Rocky** button in the Home Assistant app.

- **The button:** the first time he connects, Rocky creates the button helper
  `input_button.feed_rocky` himself. Add it to a dashboard (it's also under Settings → Devices &
  services → Helpers). HA remembers when it was last pressed, so his hunger survives restarts.
- **How hunger builds:** only while he's awake (night mode pauses it).
  - about 6 h after a meal: **peckish**, an occasional mention
  - about 10 h: **hungry**, with droopy eyes, an orange glow, tummy rumbles, and a request for
    food every 35 min
  - about 14 h: **starving**, asking every 20 min
- **Feeding:** press the button and he chomps, celebrates and goes back to normal. If he's already
  full, he says thanks anyway.
- **In Rocky's Settings:** a status line ("hungry (79%) · last fed 11 h ago") and a **Feed now**
  button.
- **Extras in [`homeassistant/rocky_hunger.yaml`](homeassistant/rocky_hunger.yaml):**
  - a `sensor.rocky_hunger` gauge (from the `rocky_hunger` event)
  - a dashboard card
- **Phone reminders:** [`homeassistant/rocky_feed_reminder.yaml`](homeassistant/rocky_feed_reminder.yaml)
  is a paste-in automation that notifies you when he's hungry (every 2 h, or every hour when
  starving, daytime only), with a **Feed Rocky** button in the notification

The times can be changed in `rocky/js/config.js`, or set `hunger: false` to turn it off.

## Playing with Rocky

Rocky gets bored too. You play with him with a **Play with Rocky** button in the HA app
(`input_button.play_with_rocky`, also created automatically).

- **How boredom builds:** faster than hunger, and only while he's awake.
  - about 2 h: **restless**
  - about 4 h: **bored**, with half-closed eyes glancing to the side, sighs, a lavender glow, and
    asking you to play every 45 min
  - about 6 h: **very bored**, asking every 25 min
- **Hunger comes first:** if he's hungry and bored at the same time, he shows hunger.
- **Pressing Play** starts a random mini-game: he sings a chord song, dances, counts to five in
  Eridian, or plays a "guess my number" game he always lets you win.
- **In Rocky's Settings:** a boredom status line and a **Play now** button.
- **In HA:**
  - a ready-made **meter card** with hunger and boredom gauges plus Feed and Play buttons:
    [`homeassistant/rocky_card.yaml`](homeassistant/rocky_card.yaml). Rocky creates and updates
    the `input_number.rocky_hunger` and `input_number.rocky_boredom` helpers it uses, so you
    don't have to edit any YAML config.
  - a paste-in phone reminder with a **Play with Rocky** button in
    [`homeassistant/rocky_play_reminder.yaml`](homeassistant/rocky_play_reminder.yaml)

Change the times with `restlessAfterHours`, `boredAfterHours` and `veryBoredAfterHours` in
`rocky/js/config.js`, or set `boredom: false` to turn it off.

## Rocky sees you (front camera)

In the Android app, Rocky uses the phone's front camera to find faces:

- **His eyes follow you** as you move around the desk.
- **He greets you** when you sit down after being away for 10 minutes or more. The first time
  he sees you each day it's a "good morning". If he's hungry or bored, he asks for food or a game
  instead.
- **Looking at him wakes him** from the screensaver. Hold your face in view for a couple of
  seconds.
- **He notices when you leave**: after about 90 seconds without seeing you, he looks around
  for you. The screensaver then comes on after 1 minute instead of the usual timeout, and he
  stops muttering to an empty room.

**Privacy.** Faces are found on the phone. Only each face's position and size are passed on,
and nothing goes to Home Assistant. No pictures are saved or sent. The one exception is the
"Show what Rocky sees" preview, which is shown on the phone's screen only while you have it open.

**Heat.** The camera runs at a low frame rate. It switches off at night and while the phone is
hot (`batteryHotC`), and turns back on when the phone cools down.

**Settings** (Back button):
- **Look for faces with the front camera:** turns the feature on or off.
- **Face finder:**
  - *Software* uses Android's built-in face finder. On the S8+ it found a face in about 70% of
    checks, so *Automatic* uses it.
  - *Camera chip* uses the camera's own face detection. It runs cooler, but on the S8+ it found
    a face in only about 10% of checks.
- **If his eyes look the wrong way:** a left/right or up/down flip, if the phone reports the
  camera turned differently.
- **Diagnostics:** a small box with a dot where he sees your face, the frame rate and the light
  level ("too dark to see" means the room is too dim for the camera).
- **Show what Rocky sees:** a small, live black-and-white picture for aiming the phone or the
  stand so your face is in view. It's shown on the phone only, while Settings is open, and
  switches off after 2 minutes.

The first time, Android asks for camera permission. If you said no, allow it in Android
Settings → Apps → Rocky → Permissions → Camera, then restart Rocky. The timings are in
`rocky/js/config.js` (`cameraGreetAfterMinutes`, `cameraGoneSeconds`, `cameraSaverMinutes`).
In Fully Kiosk (no APK) there's no camera feature.

## Talk to Rocky from your phone (Rocky Chat)

**Rocky Chat** is a separate Android app for your own phone (`android/chat`, built as
`chat-release.apk`). It shows his face, and you can type or tap the microphone and talk.

- **Where he answers:** Rocky answers in the chat, playing his chords on your phone, and says
  the answer out loud at his desk too. He uses the same Home Assistant conversation agent as
  when you talk to him at the desk, so he can also control your house.
- **Under the chat:** a status line shows how he's doing (from `input_text.rocky_status`).
- **When he's away or asleep:** if he has run away you get his note instead, and at night he
  answers sleepily without waking up the desk.
- **Poke him:** tap his face in the app. He wiggles and squeaks on your phone, and Rocky at
  the desk reacts too (`rocky_chat_poke` / `rocky_chat_poke_reply`). Whatever he says back
  appears in a bubble under his face.
- **Setup:** the first time, enter your Home Assistant address and a long-lived access token.
  To get a token in HA, open your profile → **Security** → **Long-lived access tokens**.
- **Home and away addresses:** you can enter a *home* address (internal) and an optional *away*
  address (external, e.g. Tailscale or Nabu Casa). Rocky Chat tries the home one first and
  switches to the away one when it can't be reached; the status line then says
  "via away address".
- **How it works:** messages travel as Home Assistant events. The phone fires `rocky_chat`
  (`{id, text}`) and Rocky replies with `rocky_chat_reply` (`{id, text, mood, state}`), so it
  works anywhere your phone can reach Home Assistant. The same page also runs in a browser at
  `rocky/chat.html`.

## If you neglect him, he leaves

- **When he leaves:** if Rocky stays **starving for about 6 more awake hours**, or **very bored for
  about 10**, he gives up.
  - About 1.5 hours before, he warns you ("If nobody feed me or play, I go find better friend.").
  - Then he says goodbye and walks off the screen.
- **While he's gone:**
  - The screen shows his note and two empty slots, a 🍎 and a 🎮.
  - He doesn't nag or react, but smoke and leak alarms still sound.
  - The wake word and voice commands keep working.
- **Getting him back:** press **Feed Rocky** (leaves food out) **and** **Play with Rocky** (leaves a
  toy out) in HA. About 20 seconds later he walks back in, grumpy at first and then happy.
- **In HA:**
  - `input_boolean.rocky_is_home` (created automatically) shows whether he's home.
  - Turning it on is an instant recall; turning it off sends him away, which is handy for testing.
  - Rocky fires the `rocky_leaving_soon`, `rocky_left` and `rocky_returned` events.
  - [`homeassistant/rocky_away_alert.yaml`](homeassistant/rocky_away_alert.yaml) is a paste-in
    automation that notifies your phone.
  - The meter card shows a "gone away" banner.
- **Settings:** `canLeave`, `leaveAfterStarvingHours`, `leaveAfterVeryBoredHours` and
  `returnDelaySeconds` in `rocky/js/config.js`. Set `canLeave: false` if you'd rather he never
  leaves.

## Android app

`android/` is a small Kotlin app that bundles the web app and adds native features:

- **Hold-to-talk works on plain `http://` Home Assistant.** It uses Android's speech
  recognizer, so you don't need HTTPS or Chrome.
- **Native text-to-speech** for the translator voice.
- **Full-screen kiosk mode:** no status or navigation bars, landscape, screen kept on, wakes
  over the lock screen.
- **Dims the screen at night** while he sleeps.
- **Starts on boot** (tick it in Settings).
- **Back button** opens and closes Settings, so he can't be closed by accident.
- Runs on Android 7 and newer, including the S8+ on Android 9.

**Install on the S8+**
1. Get `app-release.apk` from the repo's **Actions → Build Rocky APK → rocky-apk** artifact,
   or build it yourself (below).
2. Copy it to the phone and open it. Allow "Install unknown apps" for your file manager
   when asked.
3. Open Rocky, press **Back** (or ⚙), and enter your HA URL (`http://192.168.x.x:8123`) and
   a long-lived token. Tick *Start Rocky when the phone boots*.
4. The first time you hold to talk, Android asks for microphone access.

**Build it yourself** (JDK 17+, Android SDK):

```bash
cd android && ./gradlew assembleRelease
```

The APK lands in `android/app/build/outputs/apk/release/`. Without an
`android/keystore.properties` file (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) it
is signed with the debug key. That works, but APKs from different machines can't update each
other, so uninstall the old one first. Changes to `rocky/` get bundled into the APK automatically.

The rest of this README covers running it as a plain web page instead, which needs no
install. Everything from step 3 on applies to the app too.

## 1. Put it on Home Assistant

1. Copy the `rocky/` folder to `/config/www/rocky/` on your HA box (File editor, Samba or
   Studio Code Server add-on). Create `www` if it doesn't exist, then **restart HA once**
   so `/local` starts serving it.
2. In HA go to your **Profile → Security → Long-lived access tokens → Create token**.
   Use an **admin** user, because firing and listening to the custom `rocky_*` events needs admin.
3. Open `http://<your-ha>:8123/local/rocky/index.html` on the phone, tap ⚙, paste the token
   and leave the URL blank. Save. The dot next to the clock turns green when he's connected.

No token yet? He runs in **demo mode** with fake house events, so you can try him first.
You can also force demo mode with `?demo=1`.

## 2. Set up the Galaxy S8+

The S8+ tops out at Android 9, so Chrome and WebView stopped updating on it. The app sticks to
features those versions support.

**Option A: Fully Kiosk Browser (best for always-on).** Set the start URL to the page above,
then turn on *Keep screen on*, *Start on boot*, *Autoplay audio* and landscape lock. Voice
input does **not** work in Fully, because its WebView has no speech recognition. Tap, double-tap,
reactions and automations all work.

**Option B: Chrome → ⋮ → Add to Home screen (needed for hold-to-talk).** The browser only
allows microphone access over **HTTPS**, so open it through your Nabu Casa URL or your own
SSL/Tailscale-HTTPS address instead of `http://…:8123`. Launched from the home screen it runs
full-screen and asks the screen to stay awake.

Either way:
- Settings → Display → Screen timeout to max, and turn off Edge screen and Always On Display.
- Volume up. The chords use the media volume.
- **Battery:** a phone kept at 100% on a charger 24/7 wears faster and can swell. Heat is the
  biggest factor, so:
  - Keep it cool and out of a case.
  - Use a slow (5 W) charger and turn off fast charging.
  - Check now and then for bulging.

  Rocky watches the phone's **battery temperature, level and health**. He complains if it gets
  hot (45 °C or more) or reports a problem, and sends the readings to HA:
  - `input_number.rocky_phone_battery`
  - `input_number.rocky_phone_temperature`
  - the `rocky_battery` event
  - phone alerts: [`homeassistant/rocky_battery_alert.yaml`](homeassistant/rocky_battery_alert.yaml)

  A smart plug that keeps the battery between about 30% and 80% is still the gentlest option,
  but it's optional.
- Stand it in landscape. **[`stand/`](stand/)** has a 3D-printable **Rocky stand** made for the
  S8+: a low-poly rock body on five little legs, with the cable, speaker and mic left free and a
  vented back. It includes an STL ready to print and an editable OpenSCAD file.

## 3. Make him smart (optional)

Hold-to-talk sends your words to HA's Assist. With the default agent he can do
"turn on the kitchen light" style commands and the reply gets rewritten into Rocky-speak.
For real conversation, set up an LLM agent (Claude, OpenAI, Ollama…) with the prompt in
[`homeassistant/rocky_prompt.md`](homeassistant/rocky_prompt.md), put its id
(e.g. `conversation.rocky`) in Settings, and untick *Rewrite replies*.

## 4. Make him talk from automations

```yaml
actions:
  - event: rocky_say
    event_data:
      message: "Pizza arrive! Food for human. Go go go!"
      mood: excited        # idle happy excited curious sad alarm sleepy
      wave: true           # wave a leg
      raw: true            # true = say exactly this; false = auto-Rocky-ify plain English
```

`rocky_mood` (`{mood, seconds}`) changes his posture without speaking. When you tap him he
fires `rocky_poked` (`{count}`) for your own automations. See
[`homeassistant/rocky_automations.yaml`](homeassistant/rocky_automations.yaml).

**His status for other screens:** Rocky creates and keeps up to date a text helper,
`input_text.rocky_status`, with a short plain-text summary such as `happy, sees you`,
`hungry, bored, nobody at desk`, `asleep` or `gone away`. Show it on any dashboard, or on an
ESPHome screen with a `homeassistant` text sensor. It only changes when his status changes.

## 5. Customise

Edit `rocky/js/config.js`. The `reactions` list matches entity ids with globs
(`person.*`, `binary_sensor.*door*`) and `to`/`from` states, picks a random line
(`{name}` = friendly name), sets a mood and has a cooldown. You also set quiet hours,
the weather entity, chord volume, TTS pitch/rate, and `moodScripts` there. `moodScripts`
runs an HA script when a mood starts, for example the ESPHome wiggle base in `esphome/`.

## Local preview

```bash
cd rocky && python3 -m http.server 8000
```

Open `http://localhost:8000/?demo=1`.
