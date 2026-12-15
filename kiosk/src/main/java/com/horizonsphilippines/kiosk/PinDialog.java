package com.horizonsphilippines.kiosk;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

/** Owner PIN keypad. Closes itself after 20 seconds without a tap. */
final class PinDialog extends Dialog {
    private static final int[] DIGITS = {
        R.id.k0, R.id.k1, R.id.k2, R.id.k3, R.id.k4, R.id.k5, R.id.k6, R.id.k7, R.id.k8, R.id.k9
    };

    private final Runnable onRight;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable close = this::dismiss;
    private final StringBuilder entry = new StringBuilder();
    private TextView dots, message;

    PinDialog(Activity a, Runnable onRight) {
        super(a);
        this.onRight = onRight;
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.dialog_pin);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        Kiosk.fullScreen(getWindow());
        dots = findViewById(R.id.dots);
        message = findViewById(R.id.message);
        for (int i = 0; i < DIGITS.length; i++) {
            String d = String.valueOf(i);
            findViewById(DIGITS[i]).setOnClickListener(v -> {
                if (entry.length() < 6) entry.append(d);
                render();
            });
        }
        findViewById(R.id.kCancel).setOnClickListener(v -> dismiss());
        findViewById(R.id.kOk).setOnClickListener(v -> check());
        setOnDismissListener(d -> handler.removeCallbacks(close));
        render();
    }

    private void render() {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < Math.max(4, entry.length()); i++) s.append(i < entry.length() ? "●" : "○").append(' ');
        dots.setText(s.toString().trim());
        handler.removeCallbacks(close);
        handler.postDelayed(close, 20_000);
    }

    private void check() {
        Guard g = Prefs.guard(getContext());
        long now = System.currentTimeMillis();
        if (g.locked(now)) {
            message.setText(getContext().getString(R.string.pin_locked, g.secondsLeft(now)));
        } else if (Prefs.checkPin(getContext(), entry.toString())) {
            g.right();
            Prefs.save(getContext(), g);
            Prefs.log(getContext(), "Correct PIN");
            dismiss();
            onRight.run();
            return;
        } else {
            g.wrong(now);
            Prefs.save(getContext(), g);
            Prefs.log(getContext(), "Wrong PIN");
            message.setText(g.locked(now) ? getContext().getString(R.string.pin_locked, g.secondsLeft(now)) : getContext().getString(R.string.pin_wrong));
        }
        entry.setLength(0);
        render();
    }
}
