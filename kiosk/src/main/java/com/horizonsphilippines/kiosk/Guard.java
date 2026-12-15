package com.horizonsphilippines.kiosk;

/** Wrong-PIN lockout: 5 wrong tries lock the keypad for 1 minute. */
final class Guard {
    static final int MAX_TRIES = 5;
    static final long LOCK_MS = 60_000;

    int fails;
    long until;

    Guard(int fails, long until) {
        this.fails = fails;
        this.until = until;
    }

    boolean locked(long now) {
        return now < until;
    }

    long secondsLeft(long now) {
        return Math.max(0, (until - now + 999) / 1000);
    }

    void wrong(long now) {
        if (++fails >= MAX_TRIES) {
            fails = 0;
            until = now + LOCK_MS;
        }
    }

    void right() {
        fails = 0;
        until = 0;
    }
}
