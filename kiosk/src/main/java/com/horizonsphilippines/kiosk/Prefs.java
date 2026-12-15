package com.horizonsphilippines.kiosk;

import android.content.Context;
import android.content.SharedPreferences;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Everything the app remembers, in the app's private storage. */
final class Prefs {
    static final String DEFAULT_URL = "https://admin.bodyworkscebu.com";
    static final String KEEP_ON = "keepOn", BOOT = "boot", LOCK = "lock";

    private Prefs() {}

    static SharedPreferences p(Context c) {
        return c.getSharedPreferences("kiosk", Context.MODE_PRIVATE);
    }

    static String url(Context c) {
        return p(c).getString("url", DEFAULT_URL);
    }

    /** Keep screen on, start on boot and lock are all on unless the owner turns them off. */
    static boolean flag(Context c, String key) {
        return p(c).getBoolean(key, true);
    }

    static boolean hasPin(Context c) {
        return p(c).contains("pin");
    }

    static boolean checkPin(Context c, String pin) {
        String saved = p(c).getString("pin", null);
        return saved != null && saved.equals(Pin.hash(pin, p(c).getString("salt", "")));
    }

    static void setPin(Context c, String pin) {
        String salt = Pin.newSalt();
        p(c).edit().putString("salt", salt).putString("pin", Pin.hash(pin, salt)).apply();
    }

    static Guard guard(Context c) {
        return new Guard(p(c).getInt("fails", 0), p(c).getLong("until", 0));
    }

    static void save(Context c, Guard g) {
        p(c).edit().putInt("fails", g.fails).putLong("until", g.until).apply();
    }

    /** Keeps the last 20 PIN attempts, newest first. */
    static void log(Context c, String what) {
        String line = new SimpleDateFormat("MMM d, h:mm a", Locale.US).format(new Date()) + "   " + what;
        String[] old = p(c).getString("log", "").split("\n");
        StringBuilder s = new StringBuilder(line);
        for (int i = 0; i < Math.min(19, old.length); i++) if (!old[i].isEmpty()) s.append('\n').append(old[i]);
        p(c).edit().putString("log", s.toString()).apply();
    }

    static String log(Context c) {
        return p(c).getString("log", "");
    }
}
