#!/usr/bin/env bash
# Runs on a tablet emulator in GitHub Actions: installs the APK as device owner, walks through
# first run, the POS, the PIN keypad and each settings tab, takes screenshots, then reboots to
# check the tablet comes back straight into the POS.
set -x
PKG=com.horizonsphilippines.kiosk
mkdir -p shots
shot() { sleep "$2"; adb exec-out screencap -p > "shots/$1.png"; }
tap_id() {
  adb shell uiautomator dump /sdcard/u.xml > /dev/null
  adb pull /sdcard/u.xml /tmp/u.xml > /dev/null
  read -r x y < <(python3 - "$1" <<'PY'
import re, sys
s = open('/tmp/u.xml').read()
m = re.search(r'resource-id="com.horizonsphilippines.kiosk:id/%s"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"' % sys.argv[1], s)
print((int(m[1]) + int(m[3])) // 2, (int(m[2]) + int(m[4])) // 2) if m else print(0, 0)
PY
)
  echo "tap $1 at $x $y"
  adb shell input tap "$x" "$y"
}

tap_text() {
  adb shell uiautomator dump /sdcard/u.xml > /dev/null
  adb pull /sdcard/u.xml /tmp/u.xml > /dev/null
  read -r x y < <(python3 - "$1" <<'PY'
import re, sys
s = open('/tmp/u.xml').read()
m = re.search(r'(?i)text="%s"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"' % re.escape(sys.argv[1]), s)
print((int(m[1]) + int(m[3])) // 2, (int(m[2]) + int(m[4])) // 2) if m else print(0, 0)
PY
)
  echo "tap '$1' at $x $y"
  [ "$x" != 0 ] && adb shell input tap "$x" "$y"
}

adb install -r horizons-kiosk.apk
# Skip Android's one-time "Viewing full screen" tip, which blocks the screen reader used by tap_id
adb shell settings put secure immersive_mode_confirmations confirmed

# First run without device owner: set the PIN; Android only pins the app (the weak lock)
adb shell am start -n $PKG/.MainActivity
sleep 8
shot 0-opened 0
# The "App is pinned" dialog is a system window the screen reader misses, so tap its GOT IT button by position (pixel_tablet)
adb shell input tap 1510 1526; sleep 1
shot 1-first-run 1
tap_id newPin; sleep 1; adb shell input text 1234
tap_id changePin
shot 2-pin-set 2
tap_id save
sleep 3
echo "BEFORE OWNER:"; adb shell dumpsys activity activities | grep mLockTaskModeState
# Device owner set while the POS is open and pinned: it must switch to the strong lock without a restart
adb shell dpm set-device-owner $PKG/.KioskAdmin
sleep 5
shot 2b-after-owner 0; echo "AFTER OWNER:"; adb shell dumpsys activity activities | grep mLockTaskModeState
adb logcat -d -t 3000 | grep -E "DevicePolicyManager|LockTask|START u0.*horizons|BAL_BLOCK|FATAL" | tail -20

# Splash, then the POS
shot 3-pos 12
adb shell dumpsys activity activities | grep -i locktask

# Hidden corner: 5 quick taps, then the PIN keypad
for i in 1 2 3 4 5; do adb shell input tap 60 60; done
shot 4-pin-keypad 2
tap_id k9; tap_id k9; tap_id k9; tap_id k9; tap_id kOk
shot 5-wrong-pin 1
tap_id k1; tap_id k2; tap_id k3; tap_id k4; tap_id kOk
shot 6-settings 3
tap_id navSecurity; shot 7-security 2
tap_id navWifi; shot 8-wifi 2
tap_id navAbout; shot 9-about 2

# Exit kiosk: the tablet must be unlocked and Home must go to the normal launcher
tap_id navKiosk; sleep 1; tap_id exit
sleep 3
adb shell input keyevent KEYCODE_HOME
shot 10-after-exit 2
echo "AFTER EXIT:"; adb shell dumpsys activity activities | grep mLockTaskModeState; adb shell dumpsys window | grep mCurrentFocus

# Opening the app again locks it again
adb shell am start -n $PKG/.MainActivity
sleep 8
echo "REOPENED:"; adb shell dumpsys activity activities | grep mLockTaskModeState

# Holding the logo for 3 seconds also asks for the PIN
adb shell input swipe 100 60 100 60 3500
shot 10b-long-press 2
tap_id kCancel

# Home key must not leave the POS
adb shell input keyevent KEYCODE_BACK
sleep 2
adb shell input keyevent KEYCODE_HOME
shot 11-after-home 2
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp"

# Reboot: should open straight into the POS
adb reboot
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 3; done
shot 12-after-reboot 25
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp"

# Camera: allowed by device owner without a question, and works for the POS address only.
# A public camera demo stands in for the POS address, because the real page needs a sign-in.
echo "CAMERA PERMISSION:"; adb shell dumpsys package $PKG | grep "permission.CAMERA: granted"
for i in 1 2 3 4 5; do adb shell input tap 60 60; done
sleep 2; tap_id k1; tap_id k2; tap_id k3; tap_id k4; tap_id kOk
sleep 3; tap_id url; adb shell input keyevent KEYCODE_MOVE_END
adb shell input keyevent $(printf 'KEYCODE_DEL %.0s' $(seq 60))
adb shell input text "https://webrtc.github.io/samples/src/content/getusermedia/canvas/"
sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 1 # hides the keyboard, which covers Save
shot 13-camera-address 1
adb logcat -c
tap_id save # this demo opens the camera by itself
shot 14-camera-on 15
shot 15-camera-later 30
echo "CAMERA IN USE:"; adb shell dumpsys media.camera | grep -iE "Number of camera devices|Active Camera Clients|Client Package Name|horizons|CONNECT" | head -12
echo "CAMERA LOG:"; adb logcat -d | grep -E " $(adb shell pidof $PKG | tr -d '\r') |[Cc]amera" | cut -c1-300 | tail -150

adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime|$PKG" | tail -60
exit 0
