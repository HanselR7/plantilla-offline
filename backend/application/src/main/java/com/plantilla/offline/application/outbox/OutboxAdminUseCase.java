package com.plantilla.offline.application.outbox;

import java.util.List;
import java.util.UUID;

public interface OutboxAdminUseCase {
    List<OutboxItem> list();

    boolean retry(UUID id);

    int retryAll();

    boolean discard(UUID id);
}