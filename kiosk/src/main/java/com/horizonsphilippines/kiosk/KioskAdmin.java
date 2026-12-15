package com.horizonsphilippines.kiosk;

import android.app.admin.DeviceAdminReceiver;

/** Lets the app become device owner (set once over USB, see README), which gives the strong lock. */
public class KioskAdmin extends DeviceAdminReceiver {}
