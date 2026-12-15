package com.horizonsphilippines.kiosk;

import static org.junit.Assert.*;

import org.junit.Test;

public class PinTest {
    @Test public void pinRules() {
        assertTrue(Pin.valid("1234"));
        assertTrue(Pin.valid("123456"));
        assertFalse(Pin.valid("123"));
        assertFalse(Pin.valid("1234567"));
        assertFalse(Pin.valid("12a4"));
        assertFalse(Pin.valid(null));
    }

    @Test public void hashDependsOnSaltAndPin() {
        String salt = Pin.newSalt();
        assertEquals(Pin.hash("1234", salt), Pin.hash("1234", salt));
        assertNotEquals(Pin.hash("1234", salt), Pin.hash("1235", salt));
        assertNotEquals(Pin.hash("1234", salt), Pin.hash("1234", Pin.newSalt()));
    }

    @Test public void fiveWrongTriesLockForOneMinute() {
        Guard g = new Guard(0, 0);
        for (int i = 0; i < 4; i++) g.wrong(1000);
        assertFalse(g.locked(1000));
        g.wrong(1000);
        assertTrue(g.locked(1000));
        assertEquals(60, g.secondsLeft(1000));
        assertTrue(g.locked(60_999));
        assertFalse(g.locked(61_000));
        g.wrong(61_000);
        assertFalse("counting starts again after the lock", g.locked(61_000));
        g.right();
        assertEquals(0, g.fails);
    }
}
