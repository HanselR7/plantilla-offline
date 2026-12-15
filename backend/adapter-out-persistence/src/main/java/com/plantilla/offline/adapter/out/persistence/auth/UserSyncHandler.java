package com.plantilla.offline.adapter.out.persistence.auth;

import com.plantilla.offline.application.sync.SyncChange;
import com.plantilla.offline.application.sync.SyncHandler;
import com.plantilla.offline.application.sync.SyncOperation;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Logger;

/** Usuarios: solo bajan de la nube al local. Las sesiones nunca se sincronizan. */
@ApplicationScoped
public class UserSyncHandler implements SyncHandler {

    private static final Logger LOG = Logger.getLogger(UserSyncHandler.class.getName());

    @PersistenceContext(unitName = "plantillaPU")
    private EntityManager em;

    @Override
    public String aggregateType() {
        return "user";
    }

    /** Subida: no se aceptan usuarios enviados por un servidor local. */
    @Override
    public void apply(SyncOperation op) {
        throw new UnsupportedOperationException("Los usuarios no se aceptan por la subida");
    }

    @Override
    public List<SyncChange> changesSince(long version, int limit) {
        List<?> rows = em.createNativeQuery(
                        "select id, username, password_hash, role, disabled_at is not null, sync_version "
                                + "from app_user where sync_version > :v order by sync_version limit :l")
                .setParameter("v", version)
                .setParameter("l", limit)
                .getResultList();
        return rows.stream().map(r -> {
            Object[] o = (Object[]) r;
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("username", o[1]);
            data.put("passwordHash", o[2]);
            data.put("role", o[3]);
            data.put("disabled", o[4]);
            return new SyncChange("user", (UUID) o[0], ((Number) o[5]).longValue(), false, data);
        }).toList();
    }

    /** Bajada (lado local). Si el nombre choca con otro usuario local, se omite (no se bloquea el cursor). */
    @Override
    public void applyChange(SyncChange change) {
        UUID id = change.aggregateId();
        String username = (String) change.data().get("username");
        String hash = (String) change.data().get("passwordHash");
        String role = (String) change.data().get("role");
        boolean disabled = Boolean.TRUE.equals(change.data().get("disabled"));

        long clash = ((Number) em.createNativeQuery(
                        "select count(*) from app_user where lower(username) = lower(:u) and id <> :id")
                .setParameter("u", username).setParameter("id", id).getSingleResult()).longValue();
        if (clash > 0) {
            LOG.warning("Usuario omitido por nombre duplicado: " + username);
            return;
        }

        List<?> rows = em.createNativeQuery(
                        "select password_hash, role, disabled_at is not null from app_user where id = :id")
                .setParameter("id", id).getResultList();

        if (rows.isEmpty()) {
            em.createNativeQuery("insert into app_user (id, username, password_hash, role, disabled_at) "
                            + "values (:id, :u, :p, :r, case when cast(:d as boolean) then now() else null end)")
                    .setParameter("id", id).setParameter("u", username).setParameter("p", hash)
                    .setParameter("r", role).setParameter("d", disabled).executeUpdate();
            return;
        }

        Object[] cur = (Object[]) rows.get(0);
        boolean sensitiveChange = !hash.equals(cur[0]) || !role.equals(cur[1])
                || disabled != Boolean.TRUE.equals(cur[2]);

        em.createNativeQuery("update app_user set username = :u, password_hash = :p, role = :r, "
                        + "disabled_at = case when cast(:d as boolean) then coalesce(disabled_at, now()) else null end "
                        + "where id = :id")
                .setParameter("id", id).setParameter("u", username).setParameter("p", hash)
                .setParameter("r", role).setParameter("d", disabled).executeUpdate();

        if (sensitiveChange) { // cambio de clave, rol o deshabilitado: se cierran sus sesiones locales
            em.createNativeQuery("update auth_session set revoked_at = now() where user_id = :id and revoked_at is null")
                    .setParameter("id", id).executeUpdate();
        }
    }
}