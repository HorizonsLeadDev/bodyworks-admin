# Shared by screens.sh and camera.sh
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
