#!/usr/bin/env bash
# Runs on a tablet emulator in GitHub Actions: installs the APK as device owner, walks through
# first run, the POS, the PIN keypad and each settings tab, takes screenshots, then reboots to
# check the tablet comes back straight into the POS.
set -x
. "$(dirname "$0")/lib.sh"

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

# No Wi-Fi: the POS can't load, so the app must say so and lead the owner to Android's Wi-Fi list,
# then open the POS by itself once the internet is back. These steps fail the run.
bad=0
check() { if grep -q "$2" /tmp/u.xml; then echo "OK: $1"; else echo "FAILED: $1"; bad=1; fi; }
dump() { rm -f /tmp/u.xml; adb shell uiautomator dump /sdcard/u.xml > /dev/null; adb pull /sdcard/u.xml /tmp/u.xml > /dev/null; }
adb shell svc wifi disable; adb shell svc data disable; sleep 3
for i in 1 2 3 4 5; do adb shell input tap 60 60; done
sleep 2; tap_id k1; tap_id k2; tap_id k3; tap_id k4; tap_id kOk
sleep 2; tap_id reload
shot 13-no-wifi 5; dump; check "says there is no Wi-Fi" "not connected to Wi-Fi"
sleep 12; dump; check "still says so after a retry" "not connected to Wi-Fi"
tap_id offlineWifi; sleep 1; tap_id k1; tap_id k2; tap_id k3; tap_id k4; tap_id kOk
shot 14-wifi-tab 2; dump; check "the PIN opens the Wi-Fi tab" "id/chooseWifi"
adb logcat -c; tap_id chooseWifi
shot 15-wifi-list 4; dump; check "Android's Wi-Fi list opens" 'package="com.android.settings'
adb logcat -d | grep "START u0"
adb shell svc wifi enable; adb shell svc data enable; sleep 12
adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell input keyevent KEYCODE_BACK
shot 16-back-online 15
# The screen reader can't read the POS page while its cursor blinks, so look at the app's own view list: G = splash gone
adb shell dumpsys activity $PKG/.MainActivity > /tmp/u.xml; grep "app:id/splash" /tmp/u.xml
check "the POS comes back by itself" "{[0-9a-f]* G.*app:id/splash}"
if adb shell dumpsys activity activities | grep mLockTaskModeState=LOCKED; then echo "OK: locked again"; else echo "FAILED: locked again"; bad=1; fi

adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime|$PKG" | tail -60
exit $bad
