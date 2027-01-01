package com.plantilla.offline.application.outbox;

import java.util.List;
import java.util.UUID;

public interface OutboxAdminRepository {
    List<OutboxItem> listUnsent(int limit);

    boolean retry(UUID id);

    int retryAll();

    boolean discard(UUID id);
}