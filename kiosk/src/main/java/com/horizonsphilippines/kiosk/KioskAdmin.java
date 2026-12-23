package com.horizonsphilippines.kiosk;

import android.app.admin.DeviceAdminReceiver;
import android.content.Context;
import android.content.Intent;

/** Lets the app become device owner (set once over USB, see README), which gives the strong lock. */
public class KioskAdmin extends DeviceAdminReceiver {
    /** Right after set-device-owner: bring the POS forward so it switches to the strong lock without a restart. */
    @Override
    public void onEnabled(Context c, Intent i) {
        c.startActivity(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }
}
