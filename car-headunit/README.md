# Car Head Unit for a Galaxy A15 5G

Turns the phone into a dashboard screen for a car that doesn't have Android Auto.
It uses a big-button landscape layout: a live map that follows the car, with the clock and
GPS speed on top of it. The other side has now playing with album art, and tiles for Maps,
Music, Phone, Messages, Go home and the Assistant.

## The map

- It follows your car. Drag it to look around, and tap the blue target button to jump back.
- Hold a spot on the map to get turn-by-turn directions there in Google Maps.
- It's dark by default, for night driving. Turn off *Dark map* in Settings for the normal colors.
- It uses OpenStreetMap data (dark style by CARTO), so it needs no account or API key.
  It loads over mobile data. Areas you've already seen stay cached on the phone.

## Install the app

1. On the phone, open this repository's branch on GitHub and download `CarHeadUnit.apk`.
2. Open the file. Samsung asks you to allow installs from your browser or My Files.
   Turn that on, then tap **Install**.
3. Open **Car Head Unit**, then allow location (for speed) and Nearby devices (for Bluetooth).
4. Tap the sliders button next to the date and work through Settings:
   - **Allow notification access**: shows the song, album art and play state.
   - **Allow "Display over other apps"**: lets the app open itself when you get in the car.
   - **Choose car Bluetooth devices**: pick your car stereo, if it has Bluetooth.
   - **Home address**: used by the *Go home* tile.

Hold any tile to change which app it opens, for example Waze or Spotify.
Tap the speed to switch between MPH and KM/H.

## Android Auto from your Pixel (or any Android phone)

The A15 can show **Android Auto** from your everyday phone. That gives you Google Maps,
Spotify, calls and messages from your Pixel on the A15's screen. This works through
**Open Headunit**, a free, open-source app that makes an Android phone act like an Android Auto
car screen. The *Android Auto* tile on the dashboard opens it, or takes you to the Play Store if
it isn't installed.

**Set up (on the A15):**
1. Tap the **Android Auto** tile and install **Open Headunit** from the Play Store.
2. Open it and pick one of the ways to connect below.
3. Optional: in this app's Settings, turn on **Open Android Auto instead of this dashboard**.
   Then the A15 goes straight to Android Auto when the car connects.

**Ways to connect the Pixel 9 to the A15:**

| Way | What to do | Notes |
|---|---|---|
| **Wireless (Native mode)** | In Open Headunit settings: *Wireless Mode → Native*, transport *WiFi Direct*. Turn Bluetooth on on both phones and pair them. | The recommended way. No cable needed. |
| **Wireless (Headunit Server)** | On the Pixel: open Android Auto settings, tap *Version* 10 times, then *⋮ → Start headunit server*. Put both phones on the same Wi-Fi or hotspot, then tap the WiFi button in Open Headunit. | Backup if Native mode doesn't connect. |
| **USB cable** | Connect the phones with a USB-C to USB-C data cable. Tap the USB button in Open Headunit and pick the Pixel. | Most reliable, but the A15 can't charge while its port is in use. |
| **Carsifi adapter** | Plug the Carsifi into a powered USB-C OTG hub, and the hub into the A15. In Open Headunit: *Settings → Connection mode → USB*, and turn on *Detect plugged-in phones/AA dongles*. When Android asks which app should open the Carsifi, pick **Headunit Revived** and tick *Always*. Then pair the Pixel with the Carsifi as you would in a car. | Works on the Pixel 4 XL in [ats-headunit](https://github.com/packerd658/ats-headunit), so it should work the same on the A15. If it won't connect, try the Carsifi app's other USB modes and turn off *Intercept AA protocol*. |

**Your own copy, ats-headunit:** [ats-headunit](https://github.com/packerd658/ats-headunit) (made for the
Pixel 4 XL truck-sim rig) uses the same Android package name as Open Headunit, so the *Android Auto*
tile opens it too. You can only have one of the two installed at a time. For the car, the regular
Open Headunit is the better choice. The fork makes itself the phone's home app and adds an
American Truck Simulator start screen, which you don't need in a real car.

Note: Android Auto 17.4 and newer broke some of the *older* wireless methods (Self mode,
Wireless Helper). Use Native mode, Headunit Server, USB or a dongle instead.
More help: https://github.com/andreknieriem/open-headunit

## Hardware

| Need | Good option |
|---|---|
| **Mount** | A dashboard or vent mount that holds the phone sideways (landscape). Put it where you can see it without looking away from the road. |
| **Power** | A USB-C PD car charger (25 W, since the A15 charges at up to 25 W) and a short cable. |
| **Sound** | Pick the first one your car can do: **1)** Car Bluetooth audio. **2)** An AUX cable, since the A15 5G has a 3.5 mm headphone jack. **3)** A Bluetooth-to-AUX receiver. **4)** A Bluetooth FM transmitter that plugs into the 12 V socket (this also charges the phone). **5)** A cassette adapter, for old tape decks. |
| **Microphone** | Calls and "Hey Google" use the phone's own mic. Many FM transmitters have a better mic and a call button. |

## Phone settings worth changing

- **Protect battery**: *Settings → Battery → More battery settings → Protect battery* (stops
  charging at 80%). A phone left charging in a hot car wears its battery out faster, so turn this on.
- **Keep the screen on**: the app keeps the screen on while it is open.
- **Heat**: on hot days, keep the phone out of direct sun on the dash. A vent mount helps cool it.

## Opening the app automatically

The app opens by itself when the phone connects to a Bluetooth device you marked as the car.
It also opens for any device whose name contains a word from the Settings list. That list
starts with "carsifi". This needs "Display over other apps" turned on.

If your car has no Bluetooth, use **Modes and Routines** on the Samsung phone instead:
*Routines → + → If: Charging status is "Charging"* (or *Wi-Fi/Bluetooth device connected*),
*Then: Open app → Car Head Unit*.

## About Carsifi adapters

A Carsifi is a *wireless Android Auto* adapter. It plugs into the USB port of a car that **already
has wired Android Auto**, and removes the need for the cable. It cannot add Android Auto to a car
that never had it, because the car's own screen has to run Android Auto.

- **In a car that has Android Auto:** use the Carsifi as normal. You don't need this app there.
- **In a car without Android Auto:** the Carsifi has nothing to talk to, so it won't help there.
  This app is the replacement for that car.
- **With this setup, the Carsifi can be useful:** plug it into the A15 through a powered USB-C hub
  (see *Android Auto from your Pixel* above). The A15 becomes the "car" that the Carsifi connects your
  Pixel to. That's the same setup that works on the Pixel 4 XL in ats-headunit.
- **If the phone connects to the Carsifi over Bluetooth**, this app treats that as "in the car"
  and opens itself. That is because "carsifi" is in the device-name list. You can remove the word
  in Settings if you don't want that.

## Building it yourself

Requires JDK 17+ and the Android SDK (platform 35).

```
./gradlew assembleRelease
# APK: app/build/outputs/apk/release/app-release.apk
```

The APK is signed with a debug key. If a new build won't install over an old one,
uninstall the old one first. Your settings will reset when you do that.
