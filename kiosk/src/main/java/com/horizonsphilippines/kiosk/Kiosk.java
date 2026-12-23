package com.horizonsphilippines.kiosk;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;

/** Device-owner policies and lock task mode. */
final class Kiosk {
    private Kiosk() {}

    static DevicePolicyManager dpm(Context c) {
        return c.getSystemService(DevicePolicyManager.class);
    }

    static ComponentName admin(Context c) {
        return new ComponentName(c, KioskAdmin.class);
    }

    static boolean isOwner(Context c) {
        return dpm(c).isDeviceOwnerApp(c.getPackageName());
    }

    static boolean locked(Context c) {
        return c.getSystemService(ActivityManager.class).getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    /** Pinned by the user (the weak lock), not locked by device owner. */
    static boolean pinnedOnly(Context c) {
        return c.getSystemService(ActivityManager.class).getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_PINNED;
    }

    /** As device owner: allow lock task for this app only, hide Home/Recents/notifications, skip the lock screen. */
    static void apply(Context c) {
        setHome(c, Prefs.flag(c, Prefs.BOOT));
        if (!isOwner(c)) return;
        DevicePolicyManager d = dpm(c);
        ComponentName a = admin(c);
        d.setLockTaskPackages(a, new String[] {c.getPackageName()});
        // Only the power menu stays, so staff can still restart the tablet.
        d.setLockTaskFeatures(a, DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS);
        d.setKeyguardDisabled(a, true);
        // Android's own "Allow camera?" question may not show while locked, so answer it here.
        if (!hasCamera(c)) d.setPermissionGrantState(a, c.getPackageName(), Manifest.permission.CAMERA, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED);
    }

    static boolean hasCamera(Context c) {
        return c.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Start on boot = this app is the Home app, so the tablet opens it when it turns on.
     * Off (or after Exit kiosk) the Home entry is switched off, so Home goes back to the Samsung launcher.
     */
    static void setHome(Context c, boolean on) {
        ComponentName home = new ComponentName(c, c.getPackageName() + ".Home");
        c.getPackageManager().setComponentEnabledSetting(home,
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP);
        if (!isOwner(c)) return;
        DevicePolicyManager d = dpm(c);
        d.clearPackagePersistentPreferredActivities(admin(c), c.getPackageName());
        if (on) {
            IntentFilter f = new IntentFilter(Intent.ACTION_MAIN);
            f.addCategory(Intent.CATEGORY_HOME);
            f.addCategory(Intent.CATEGORY_DEFAULT);
            d.addPersistentPreferredActivity(admin(c), f, home);
        }
    }

    static void unlock(Activity a) {
        if (locked(a)) {
            try {
                a.stopLockTask();
            } catch (RuntimeException ignored) {
                // not in lock task after all
            }
        }
    }

    /** Owner leaves kiosk mode: normal tablet until the app is opened again. */
    static void exit(Activity a) {
        setHome(a, false);
        unlock(a);
        a.startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        a.finishAffinity();
    }

    /** Before resetting or selling the tablet. */
    @SuppressWarnings("deprecation")
    static void removeOwner(Activity a) {
        if (!isOwner(a)) return;
        setHome(a, false);
        unlock(a);
        DevicePolicyManager d = dpm(a);
        d.setKeyguardDisabled(admin(a), false);
        d.setLockTaskPackages(admin(a), new String[0]);
        d.clearDeviceOwnerApp(a.getPackageName());
    }

    static void fullScreen(Window w) {
        WindowInsetsController c = w.getInsetsController();
        if (c == null) return;
        c.hide(WindowInsets.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
