package com.horizonsphilippines.kiosk;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.HapticFeedbackConstants;
import android.util.Log;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import java.util.Arrays;

/**
 * Splash, then the POS full screen and locked. Five quick taps on the top-left corner, or holding it for
 * 3 seconds, ask for the owner PIN.
 */
public class MainActivity extends Activity {
    static boolean reload; // set by Settings > Reload POS

    private static boolean askedToPin; // without device owner Android asks before pinning; ask once per start

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable retry = this::load;
    private final Runnable relock = this::lockIfWanted;
    private WebView web;
    private View splash, loading, offline;
    private TextView status;
    private String loadedUrl;
    private boolean failed;
    private final Runnable slow = this::showOffline; // Android can take long to report an error, or never do
    private final Runnable longPress = () -> askPin(0);
    private int taps;
    private long lastTap;
    private PinDialog pin;
    private PermissionRequest cameraAsk; // the page waiting for Android's camera question

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Kiosk.apply(this);
        setContentView(R.layout.activity_main);
        web = findViewById(R.id.web);
        splash = findViewById(R.id.splash);
        status = findViewById(R.id.status);
        loading = findViewById(R.id.loading);
        offline = findViewById(R.id.offline);
        findViewById(R.id.offlineWifi).setOnClickListener(v -> askPin(SettingsActivity.WIFI));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false); // the camera picture may start without a tap
        CookieManager.getInstance().setAcceptCookie(true); // keeps the cashier signed in
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !isPos(r.getUrl()); // links to other sites do nothing, so the cashier can't browse away
            }

            // Attendance (#att) is used upright, so people look straight into the camera. Every other screen turns as before.
            @Override
            public void doUpdateVisitedHistory(WebView v, String url, boolean isReload) {
                setRequestedOrientation("att".equals(Uri.parse(url).getFragment())
                        ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                handler.removeCallbacks(slow);
                if (!failed) splash.animate().alpha(0f).setDuration(250).withEndAction(() -> {
                    splash.setVisibility(View.GONE);
                    showLoading();
                });
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) offline();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // the page crashed: start fresh instead of closing the app
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                // The camera only (never the microphone), and only for the POS address
                boolean camera = Arrays.equals(r.getResources(), new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                Log.i("Kiosk", "Camera asked by " + r.getOrigin() + ": " + (camera && isPos(r.getOrigin())));
                if (!camera || !isPos(r.getOrigin())) {
                    r.deny();
                } else if (Kiosk.hasCamera(MainActivity.this)) {
                    r.grant(r.getResources());
                } else {
                    cameraAsk = r;
                    requestPermissions(new String[] {Manifest.permission.CAMERA}, 1);
                }
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest r) {
                if (r == cameraAsk) cameraAsk = null;
            }
        });

        findViewById(R.id.corner).setOnTouchListener(this::cornerTouch);
    }

    @Override
    protected void onResume() {
        super.onResume();
        Kiosk.fullScreen(getWindow());
        if (Prefs.flag(this, Prefs.KEEP_ON)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (reload || !Prefs.url(this).equals(loadedUrl)) {
            reload = false;
            load();
        }
        lockIfWanted();
        if (!Prefs.hasPin(this)) startActivity(new Intent(this, SettingsActivity.class)); // first run: set the PIN
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) Kiosk.fullScreen(getWindow());
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (cameraAsk == null) return;
        if (Kiosk.hasCamera(this)) cameraAsk.grant(cameraAsk.getResources());
        else cameraAsk.deny();
        cameraAsk = null;
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(relock); // onResume looks again
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); // never leaves the app
    }

    private void lockIfWanted() {
        handler.removeCallbacks(relock);
        if (!Prefs.flag(this, Prefs.LOCK)) {
            Kiosk.unlock(this);
            return;
        }
        boolean owner = Kiosk.isOwner(this);
        if (owner) {
            Kiosk.apply(this); // device owner may have been set after the app started
            if (Kiosk.pinnedOnly(this)) {
                // Swap the weak pin for the strong lock. Unpinning finishes asynchronously, so lock again a moment later.
                Kiosk.unlock(this);
                handler.postDelayed(relock, 1000);
                return;
            }
        }
        // Android can tell the app it is an admin a moment before it is device owner, so keep looking until it is.
        if (!owner) handler.postDelayed(relock, 3000);
        if (Kiosk.locked(this)) return;
        if (owner || !askedToPin) {
            askedToPin = true;
            try {
                startLockTask();
            } catch (RuntimeException ignored) {
                // Android refused; the POS still runs, just not pinned
            }
        }
    }

    private void load() {
        handler.removeCallbacks(retry);
        failed = false;
        loadedUrl = Prefs.url(this);
        status.setText(Uri.parse(loadedUrl).getHost());
        splash.setAlpha(1f);
        splash.setVisibility(View.VISIBLE);
        handler.removeCallbacks(slow);
        handler.postDelayed(slow, connected() ? 15_000 : 3_000); // Wi-Fi needs a moment after the tablet starts
        web.loadUrl(loadedUrl);
    }

    private void offline() {
        failed = true;
        splash.animate().cancel();
        splash.setAlpha(1f);
        splash.setVisibility(View.VISIBLE);
        showOffline();
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, 5000);
    }

    /** Stays up while it keeps retrying, until the POS opens. */
    private void showOffline() {
        handler.removeCallbacks(slow);
        TextView title = findViewById(R.id.offlineTitle);
        title.setText(connected() ? R.string.offline_no_internet : R.string.offline_no_wifi);
        loading.setVisibility(View.GONE);
        offline.setVisibility(View.VISIBLE);
    }

    private boolean connected() {
        return getSystemService(ConnectivityManager.class).getActiveNetwork() != null;
    }

    private void showLoading() {
        offline.setVisibility(View.GONE);
        loading.setVisibility(View.VISIBLE);
    }

    private boolean isPos(Uri u) {
        String host = Uri.parse(Prefs.url(this)).getHost();
        return "https".equals(u.getScheme()) && host != null && host.equalsIgnoreCase(u.getHost());
    }

    // Counts touch-downs, not clicks, so fast taps all count. Taps may be up to 1.5 s apart.
    private boolean cornerTouch(View v, MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
            long now = SystemClock.uptimeMillis();
            if (now - lastTap > 1500) taps = 0;
            lastTap = now;
            v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            handler.postDelayed(longPress, 3000);
            if (++taps >= 5) askPin(0);
        } else if (e.getActionMasked() == MotionEvent.ACTION_UP || e.getActionMasked() == MotionEvent.ACTION_CANCEL) {
            handler.removeCallbacks(longPress);
        }
        return true;
    }

    /** The right PIN opens the settings on this tab. */
    private void askPin(int tab) {
        taps = 0;
        handler.removeCallbacks(longPress);
        if (pin != null && pin.isShowing()) return;
        pin = new PinDialog(this, () -> startActivity(new Intent(this, SettingsActivity.class).putExtra(SettingsActivity.TAB, tab)));
        pin.show();
    }
}
