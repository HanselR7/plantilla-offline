package com.plantilla.offline.application.outbox;

import java.util.List;
import java.util.UUID;

public class OutboxAdminService implements OutboxAdminUseCase {

    private final OutboxAdminRepository repository;

    public OutboxAdminService(OutboxAdminRepository repository) {
        this.repository = repository;
    }

    @Override
    public List<OutboxItem> list() {
        return repository.listUnsent(200);
    }

    @Override
    public boolean retry(UUID id) {
        return repository.retry(id);
    }

    @Override
    public int retryAll() {
        return repository.retryAll();
    }

    @Override
    public boolean discard(UUID id) {
        return repository.discard(id);
    }
}