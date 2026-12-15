package com.plantilla.offline.application.syncauth;

import java.time.Instant;
import java.util.UUID;

/** Datos públicos de un equipo registrado. Nunca incluye el token. */
public record SyncClientInfo(UUID id, String name, Instant createdAt, Instant lastSeenAt, Instant revokedAt) {
}