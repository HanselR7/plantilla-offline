package com.plantilla.offline.adapter.in.rest;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Limita intentos fallidos de login por usuario + IP. Estado en memoria. */
final class LoginThrottle {

    private static final int MAX_FAILURES = 5;
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private static final int MAX_ENTRIES = 10_000;

    private record Entry(int failures, Instant windowStart) {
    }

    private static final Map<String, Entry> ENTRIES = new ConcurrentHashMap<>();

    private LoginThrottle() {
    }

    private static String key(String username, String ip) {
        return (username == null ? "" : username.trim().toLowerCase()) + "|" + ip;
    }

    /** Segundos que faltan para poder reintentar, o 0 si no está bloqueado. */
    static long retryAfterSeconds(String username, String ip) {
        Entry e = ENTRIES.get(key(username, ip));
        if (e == null) {
            return 0;
        }
        Instant end = e.windowStart().plus(WINDOW);
        if (Instant.now().isAfter(end)) {
            ENTRIES.remove(key(username, ip));
            return 0;
        }
        return e.failures() >= MAX_FAILURES ? Duration.between(Instant.now(), end).toSeconds() + 1 : 0;
    }

    static void recordFailure(String username, String ip) {
        if (ENTRIES.size() > MAX_ENTRIES) {
            Instant limit = Instant.now().minus(WINDOW);
            ENTRIES.entrySet().removeIf(en -> en.getValue().windowStart().isBefore(limit));
        }
        ENTRIES.merge(key(username, ip), new Entry(1, Instant.now()), (old, ignored) ->
                Instant.now().isAfter(old.windowStart().plus(WINDOW))
                        ? new Entry(1, Instant.now())
                        : new Entry(old.failures() + 1, old.windowStart()));
    }

    static void clear(String username, String ip) {
        ENTRIES.remove(key(username, ip));
    }
}