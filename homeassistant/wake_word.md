# "Hey Rocky" wake word

Rocky doesn't listen for a wake word himself. The Wyoming voice satellite on the phone owns the
microphone, and Rocky's face just follows the satellite's state (listening → thinking →
talking). So the wake word is added to the **satellite / Home Assistant**, not to Rocky.

There is no ready-made "Hey Rocky" model, so you train one. That's free and takes about an
hour, mostly waiting.

## Which route?

Check where your satellite detects the wake word:

| Your satellite | Wake word runs… | Use |
|---|---|---|
| Wyoming satellite that streams audio to HA (e.g. the Termux `wyoming-satellite` setup, HassMic) | in HA's **openWakeWord** add-on | Route A |
| App with on-device detection (e.g. Ava, which uses microWakeWord) | on the phone | Route B, or pick one of its built-in words |

To try it right away, use a built-in word such as **"Hey Jarvis"** or **"Okay Nabu"**. Rocky
reacts the same way to any wake word.

## Route A: openWakeWord (custom model, easiest)

1. Open Home Assistant's guide [Create your own wake word](https://www.home-assistant.io/voice_control/create_wake_word/)
   and its Google Colab notebook. It's free and needs no install.
2. Enter the phrase as it sounds: `hey rocky`. Use the notebook's play button to check the
   pronunciation. If it sounds off, try spellings like `hey rocki` or `hay rocky`.
3. Run the notebook (about 30–60 min). Download the resulting `hey_rocky.tflite` (and
   `.onnx` if offered).
4. In HA, install the **Samba share** or **File editor / Studio Code Server** add-on. Copy the
   model to `/share/openwakeword/`.
5. Restart the **openWakeWord** add-on.
6. **Settings → Voice assistants →** your pipeline **→ ⋮ → Wake word**. Pick openWakeWord and
   `hey_rocky`. If the satellite has its own wake word setting in its device page, choose
   it there too.
7. Say "Hey Rocky". The satellite starts listening and Rocky's eyes switch to *listening*.

**Tuning:** if it triggers by accident, raise the threshold or trigger level in the
openWakeWord add-on options. If it misses you, lower it a little.

## Route B: on-device microWakeWord (apps like Ava)

microWakeWord models (`.tflite` plus a matching `.json` manifest) must be trained with the
[microWakeWord](https://github.com/kahrendt/microWakeWord) training notebook. That's more
involved than Route A and works best with a GPU. Put the two files in the app's custom wake
word folder and restart the app/service so the new word shows up in Home Assistant.

## Make the pipeline sound like Rocky

In the same pipeline, set the **Conversation agent** to the LLM agent that uses
[`rocky_prompt.md`](rocky_prompt.md). Every answer after "Hey Rocky" then comes back in Rocky's
style.
