package com.plantilla.offline.adapter.out.persistence.syncauth;

import com.plantilla.offline.application.syncauth.SyncClientInfo;
import com.plantilla.offline.application.syncauth.SyncClientRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class SyncClientJpaAdapter implements SyncClientRepository {

    @PersistenceContext(unitName = "plantillaPU")
    private EntityManager em;

    @Override
    public void upsertClient(UUID id, String name, String tokenHash) {
        em.createNativeQuery(
                        "insert into sync_client (id, name, token_hash) values (:id, :n, :t) "
                                + "on conflict (id) do update set name = excluded.name, "
                                + "token_hash = excluded.token_hash, revoked_at = null")
                .setParameter("id", id)
                .setParameter("n", name)
                .setParameter("t", tokenHash)
                .executeUpdate();
    }

    @Override
    public boolean validate(UUID id, String tokenHash) {
        int rows = em.createNativeQuery(
                        "update sync_client set last_seen_at = now() "
                                + "where id = :id and token_hash = :t and revoked_at is null")
                .setParameter("id", id)
                .setParameter("t", tokenHash)
                .executeUpdate();
        return rows == 1;
    }

    @Override
    public boolean revoke(UUID id) {
        return em.createNativeQuery(
                        "update sync_client set revoked_at = now() where id = :id and revoked_at is null")
                .setParameter("id", id)
                .executeUpdate() == 1;
    }

    @Override
    public List<SyncClientInfo> listClients() {
        List<?> rows = em.createNativeQuery(
                        "select id, name, created_at, last_seen_at, revoked_at from sync_client "
                                + "order by revoked_at is not null, coalesce(last_seen_at, created_at) desc")
                .getResultList();
        return rows.stream().map(r -> {
            Object[] o = (Object[]) r;
            return new SyncClientInfo((UUID) o[0], (String) o[1],
                    toInstant(o[2]), toInstant(o[3]), toInstant(o[4]));
        }).toList();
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