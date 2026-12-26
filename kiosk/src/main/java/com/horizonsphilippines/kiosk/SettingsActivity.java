package com.horizonsphilippines.kiosk;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.Consumer;

/** Owner-only settings: Kiosk settings, Security, Wi-Fi, About. Closes itself after 2 minutes untouched. */
public class SettingsActivity extends Activity {
    static final String TAB = "tab"; // which tab to open on
    static final int WIFI = 2;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> {
        if (Prefs.hasPin(this)) finish();
    };
    private View[] panels;
    private TextView[] navs;
    private EditText url, curPin, newPin;
    private Switch keepOn, boot, lock;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.activity_settings);
        panels = new View[] {find(R.id.panelKiosk), find(R.id.panelSecurity), find(R.id.panelWifi), find(R.id.panelAbout)};
        navs = new TextView[] {find(R.id.navKiosk), find(R.id.navSecurity), find(R.id.navWifi), find(R.id.navAbout)};
        for (int i = 0; i < navs.length; i++) {
            int n = i;
            navs[i].setOnClickListener(v -> show(n));
        }

        url = find(R.id.url);
        curPin = find(R.id.curPin);
        newPin = find(R.id.newPin);
        keepOn = find(R.id.keepOn);
        boot = find(R.id.boot);
        lock = find(R.id.lock);
        url.setText(Prefs.url(this));
        keepOn.setChecked(Prefs.flag(this, Prefs.KEEP_ON));
        boot.setChecked(Prefs.flag(this, Prefs.BOOT));
        lock.setChecked(Prefs.flag(this, Prefs.LOCK));

        find(R.id.test).setOnClickListener(v -> reachable(url.getText().toString().trim(),
                ok -> toast(ok ? R.string.test_ok : R.string.test_bad)));
        find(R.id.changePin).setOnClickListener(v -> changePin());
        find(R.id.save).setOnClickListener(v -> save());
        find(R.id.reload).setOnClickListener(v -> {
            MainActivity.reload = true;
            finish();
        });
        find(R.id.exit).setOnClickListener(v -> {
            if (Prefs.hasPin(this)) Kiosk.exit(this);
            else toast(R.string.set_pin_first);
        });
        find(R.id.removeOwner).setOnClickListener(v -> new AlertDialog.Builder(this)
                .setTitle(R.string.remove_owner_title)
                .setMessage(R.string.remove_owner_text)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.remove, (d, w) -> {
                    Kiosk.removeOwner(this);
                    refresh();
                })
                .show());
        find(R.id.chooseWifi).setOnClickListener(v -> chooseWifi());

        TextView about = find(R.id.aboutText);
        about.setText(getString(R.string.about_text, version(), Build.MANUFACTURER + " " + Build.MODEL, Build.VERSION.RELEASE));
        TextView side = find(R.id.version);
        side.setText(getString(R.string.side_version, version()));
        show(getIntent().getIntExtra(TAB, 0));
    }

    @Override
    protected void onResume() {
        super.onResume();
        Kiosk.fullScreen(getWindow());
        refresh();
        onUserInteraction();
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(timeout);
    }

    @Override
    public void onUserInteraction() {
        handler.removeCallbacks(timeout);
        handler.postDelayed(timeout, 120_000);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (Prefs.hasPin(this)) super.onBackPressed(); // first run: a PIN must be set before the POS opens
    }

    private void show(int n) {
        for (int i = 0; i < panels.length; i++) {
            panels[i].setVisibility(i == n ? View.VISIBLE : View.GONE);
            navs[i].setActivated(i == n);
        }
    }

    private void refresh() {
        boolean setup = !Prefs.hasPin(this);
        find(R.id.setupBanner).setVisibility(setup ? View.VISIBLE : View.GONE);
        find(R.id.curPinLabel).setVisibility(setup ? View.GONE : View.VISIBLE);
        curPin.setVisibility(setup ? View.GONE : View.VISIBLE);

        boolean owner = Kiosk.isOwner(this);
        pill(find(R.id.ownerPill), owner, R.string.active, R.string.not_set);
        pill(find(R.id.ownerPill2), owner, R.string.active, R.string.not_set);
        find(R.id.removeOwner).setVisibility(owner ? View.VISIBLE : View.GONE);
        TextView log = find(R.id.pinLog);
        log.setText(Prefs.log(this).isEmpty() ? getString(R.string.no_attempts) : Prefs.log(this));

        TextView reach = find(R.id.reachPill);
        reach.setText(R.string.checking);
        reachable(Prefs.url(this), ok -> pill(reach, ok, R.string.online, R.string.offline_short));
        refreshWifi();
    }

    private void changePin() {
        String now = newPin.getText().toString();
        if (Prefs.hasPin(this) && !Prefs.checkPin(this, curPin.getText().toString())) {
            toast(R.string.current_pin_wrong);
        } else if (!Pin.valid(now)) {
            toast(R.string.pin_rule);
        } else {
            Prefs.setPin(this, now);
            Prefs.log(this, "PIN changed");
            curPin.setText("");
            newPin.setText("");
            hideKeyboard();
            toast(R.string.pin_changed);
            refresh();
        }
    }

    private void save() {
        String u = url.getText().toString().trim();
        if (!u.startsWith("https://") || Uri.parse(u).getHost() == null) {
            toast(R.string.url_rule);
            return;
        }
        if (!Prefs.hasPin(this)) {
            toast(R.string.set_pin_first);
            return;
        }
        Prefs.p(this).edit()
                .putString("url", u)
                .putBoolean(Prefs.KEEP_ON, keepOn.isChecked())
                .putBoolean(Prefs.BOOT, boot.isChecked())
                .putBoolean(Prefs.LOCK, lock.isChecked())
                .apply();
        Kiosk.apply(this);
        toast(R.string.saved);
        finish();
    }

    /** Kiosk mode blocks Android's Wi-Fi screen, so unlock while the owner picks a network. The POS locks again on return. */
    private void chooseWifi() {
        Kiosk.unlock(this);
        try {
            startActivity(new Intent(Settings.Panel.ACTION_WIFI));
        } catch (RuntimeException e) {
            startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
        }
    }

    @SuppressWarnings("deprecation")
    private void refreshWifi() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
        TextView t = find(R.id.wifiText);
        if (nc == null) {
            t.setText(R.string.wifi_none);
            return;
        }
        if (!nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            t.setText(R.string.wifi_other);
            return;
        }
        WifiManager wm = getApplicationContext().getSystemService(WifiManager.class);
        WifiInfo info = wm.getConnectionInfo();
        String ssid = info.getSSID();
        // Android hides the network name from apps without location access
        String name = ssid == null || ssid.contains("unknown ssid") ? getString(R.string.wifi_this) : ssid.replace("\"", "");
        int level = wm.calculateSignalLevel(info.getRssi()), max = wm.getMaxSignalLevel();
        int signal = level * 3 >= max * 2 ? R.string.signal_strong : level * 3 >= max ? R.string.signal_ok : R.string.signal_weak;
        t.setText(getString(R.string.wifi_on, name, getString(signal)));
    }

    private void reachable(String address, Consumer<Boolean> done) {
        new Thread(() -> {
            boolean ok;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
                c.setConnectTimeout(5000);
                c.setReadTimeout(5000);
                ok = c.getResponseCode() < 500;
                c.disconnect();
            } catch (Exception e) {
                ok = false;
            }
            boolean result = ok;
            runOnUiThread(() -> {
                if (!isDestroyed()) done.accept(result);
            });
        }).start();
    }

    private void pill(TextView t, boolean good, int yes, int no) {
        t.setText(good ? yes : no);
        t.setActivated(good);
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    private void hideKeyboard() {
        View f = getCurrentFocus();
        if (f == null) return;
        f.clearFocus();
        getSystemService(InputMethodManager.class).hideSoftInputFromWindow(f.getWindowToken(), 0);
    }

    private void toast(int text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    @SuppressWarnings("unchecked")
    private <T extends View> T find(int id) {
        return (T) findViewById(id);
    }
}
