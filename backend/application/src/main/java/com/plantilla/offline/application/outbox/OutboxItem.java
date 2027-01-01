package com.plantilla.offline.application.outbox;

import java.time.Instant;
import java.util.UUID;

public record OutboxItem(UUID id, String aggregateType, UUID aggregateId, String operation,
                         int attempts, String lastError, Instant failedAt,
                         Instant nextAttemptAt, Instant createdAt) {
}