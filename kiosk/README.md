# Horizons Kiosk (tablet app)

A small Android app that turns the shop's Samsung tablet into a POS-only device. It shows the POS (admin.bodyworkscebu.com) full screen and locks the tablet to it. It replaces Fully Kiosk. It is installed from an APK, not from Google Play.

- **Splash** in Horizons Blue while the POS loads, and a "not connected" screen when Wi-Fi or the internet is down. It retries every 5 seconds and has a **Choose Wi-Fi** button (owner PIN).
- **POS, locked**: no status bar, Home, Back or notifications. Links to other websites do nothing. The camera works for the POS address only (face attendance); the microphone never does.
- **Owner PIN**: tap the BodyWorks logo in the top-left corner 5 times quickly, or hold it for 3 seconds. The tablet buzzes on each tap. 5 wrong PINs lock the keypad for 1 minute.
- **Settings**: POS address, change PIN, keep screen on, start on boot, lock to this app, lock status, Exit kiosk, Reload POS. The **Security** tab shows recent PIN attempts and can remove device owner. **Wi-Fi** shows the connection and opens Android's Wi-Fi list. **About** shows the version, the tablet and the USB steps. Settings close by themselves after 2 minutes untouched.

## Getting the APK
Every push that changes `kiosk/` builds the APK on GitHub: **Actions > Kiosk APK > the latest run > Artifacts > horizons-kiosk-apk** (a zip with `horizons-kiosk.apk` inside). You can also start a build with **Run workflow**.

Each build also tries the APK on a tablet emulator (first run, PIN, every settings tab, Home key, reboot) and saves screenshots under **Artifacts > kiosk-screens**. The script is `tools/screens.sh`.

### Signing key (do this once, before setting up the shop tablet)
Android only installs an update when it's signed with the same key as the first install. Without a key, each build uses a throwaway key, so an update would mean resetting the tablet. Add the two repository secrets under **Settings > Secrets and variables > Actions**:
- `KIOSK_KEYSTORE_B64`: the keystore file in base64
- `KIOSK_KEYSTORE_PASSWORD`: its password (the key alias is `kiosk`)

Keep a copy of the keystore and password somewhere safe, outside GitHub. Never commit the keystore.

## Setting up the tablet (one time, about 15 minutes)
Device owner gives the strong lock: staff can't leave the POS, and the tablet boots straight into it. Android only allows it on a tablet with **no accounts**.

1. Reset the tablet (Settings > General management > Reset > Factory data reset). During setup, connect to the shop Wi-Fi and **skip** Google and Samsung account sign-in.
2. Turn on Developer options: Settings > About tablet > Software information > tap **Build number** 7 times. Then Settings > Developer options > turn on **USB debugging**.
3. On the PC, download [Android SDK Platform-Tools for Windows](https://developer.android.com/tools/releases/platform-tools) and unzip it. Put `horizons-kiosk.apk` in the same folder.
4. Plug the tablet into the PC and tap **Allow** on the "Allow USB debugging?" prompt.
5. In that folder, open a terminal (in File Explorer, type `cmd` in the address bar) and run:
   ```
   adb install horizons-kiosk.apk
   adb shell dpm set-device-owner com.horizonsphilippines.kiosk/.KioskAdmin
   ```
   The second line should say `Success: Device owner set`. If it complains about accounts, remove all accounts from the tablet (or reset it) and try again.
6. Open **Horizons Kiosk** on the tablet, set the owner PIN and tap **Save**.
7. Turn off USB debugging. You can add a Google account now if you want one.

**Updating**: plug the tablet in and run `adb install -r horizons-kiosk.apk` with the new APK (same signing key). Without a computer (not tried on the shop tablet yet): Settings > Exit kiosk, open the APK from a link or a chat on the tablet, allow the install, then open Horizons Kiosk again.

**Without device owner** (quick try only): install the APK and open it. Android asks to pin the app. To open it on boot, make it the Home app (Settings > Apps > Choose default apps > Home app). Anyone who knows the Android unpin gesture can get out, so use device owner for the shop.

**Before resetting or selling the tablet**: Settings > Security > Remove device owner.

## Code
Plain Java, no libraries. Build locally with Android Studio (open `kiosk/`) or `gradlew assembleRelease`.
- `MainActivity`: splash, WebView, lock task, hidden corner
- `PinDialog`, `Pin`, `Guard`: PIN keypad, hashing (salted SHA-256), lockout (tested in `PinTest`)
- `SettingsActivity`: the four tabs
- `Kiosk`: device-owner policies (lock task for this app only, Home app on boot, no lock screen)

Brand: Horizons Blue colours, the Horizons symbol and Manrope (OFL, see `Manrope-OFL.txt`), from the horizons-website repo.
