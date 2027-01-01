package com.plantilla.offline.adapter.out.persistence.outbox;

import com.plantilla.offline.application.outbox.OutboxAdminRepository;
import com.plantilla.offline.application.outbox.OutboxItem;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class OutboxAdminJpaAdapter implements OutboxAdminRepository {

    @PersistenceContext(unitName = "plantillaPU")
    private EntityManager em;

    @Override
    public List<OutboxItem> listUnsent(int limit) {
        List<?> rows = em.createNativeQuery(
                        "select id, aggregate_type, aggregate_id, operation, attempts, last_error, "
                                + "failed_at, next_attempt_at, created_at from outbox "
                                + "where sent_at is null order by (failed_at is null), created_at limit :l")
                .setParameter("l", limit)
                .getResultList();
        return rows.stream().map(r -> {
            Object[] o = (Object[]) r;
            return new OutboxItem((UUID) o[0], (String) o[1], (UUID) o[2], (String) o[3],
                    ((Number) o[4]).intValue(), (String) o[5],
                    toInstant(o[6]), toInstant(o[7]), toInstant(o[8]));
        }).toList();
    }

    @Override
    public boolean retry(UUID id) {
        return em.createNativeQuery(
                        "update outbox set failed_at = null, attempts = 0, next_attempt_at = now() "
                                + "where id = :id and sent_at is null")
                .setParameter("id", id).executeUpdate() == 1;
    }

    @Override
    public int retryAll() {
        return em.createNativeQuery(
                        "update outbox set failed_at = null, attempts = 0, next_attempt_at = now() "
                                + "where sent_at is null")
                .executeUpdate();
    }

    @Override
    public boolean discard(UUID id) {
        return em.createNativeQuery("delete from outbox where id = :id and sent_at is null")
                .setParameter("id", id).executeUpdate() == 1;
    }

    private static Instant toInstant(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof Instant i) {
            return i;
        }
        if (v instanceof java.time.OffsetDateTime o) {
            return o.toInstant();
        }
        if (v instanceof java.util.Date d) {
            return d.toInstant();
        }
        throw new IllegalStateException("Tipo de fecha no esperado: " + v.getClass());
    }
}