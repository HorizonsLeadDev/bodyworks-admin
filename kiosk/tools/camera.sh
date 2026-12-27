#!/usr/bin/env bash
# Runs on a tablet emulator in GitHub Actions: the kiosk app must be able to open the tablet's camera.
# A public camera demo stands in for the POS address, because the real page needs a sign-in.
# The address ends in #att, like the POS Attendance tab, so the app must also turn the tablet upright.
# Fails if the app is not holding the camera at the end, or the screen is not upright.
set -x
. "$(dirname "$0")/lib.sh"
DEMO=https://webrtc.github.io/samples/src/content/getusermedia/canvas/#att

adb shell dumpsys package com.google.android.webview com.android.webview | grep -m2 versionName
adb install -r horizons-kiosk.apk
adb shell settings put secure immersive_mode_confirmations confirmed
# As on the real tablet. If this image refuses a device owner, give the camera permission by hand.
adb shell dpm set-device-owner $PKG/.KioskAdmin || adb shell pm grant $PKG android.permission.CAMERA

adb shell am start -n $PKG/.MainActivity # first run opens the settings
sleep 10
# Without a device owner Android shows an "App is pinned" pop-up that swallows the first taps, so close it and set the PIN twice
adb shell input tap 1510 1526; sleep 2
for i in 1 2; do
  tap_id newPin; sleep 1; adb shell input text 1234; sleep 1
  adb shell input keyevent KEYCODE_BACK; sleep 1 # hides the keyboard
  tap_id changePin; sleep 3
done
shot 13a-pin-set 0
tap_id url; adb shell input keyevent KEYCODE_MOVE_END
adb shell input keyevent $(printf 'KEYCODE_DEL %.0s' $(seq 60))
adb shell "input text '$DEMO'"
sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 1
shot 13-camera-address 1
adb logcat -c
tap_id save # the demo opens the camera by itself
shot 14-camera-on 30

echo "CAMERA PERMISSION:"; adb shell dumpsys package $PKG | grep "permission.CAMERA: granted"
echo "CAMERA LOG:"; adb logcat -d | grep -E " $(adb shell pidof $PKG | tr -d '\r') |[Cc]amera" | cut -c1-300 | tail -150
echo "CAMERA IN USE:"; adb shell dumpsys media.camera | tee shots/camera.txt | grep -iE "Number of camera devices|Client Package Name|CONNECT" | head -12
grep -q "Client Package Name: $PKG" shots/camera.txt || exit 1
size() { python3 -c "import struct,sys; print(*struct.unpack('>II', open(sys.argv[1],'rb').read()[16:24]))" "shots/$1.png"; }
read -r w0 h0 < <(size 13-camera-address); read -r w1 h1 < <(size 14-camera-on)
echo "SCREEN: settings ${w0}x$h0, attendance ${w1}x$h1"
[ "$w0" -gt "$h0" ] && [ "$h1" -gt "$w1" ]
