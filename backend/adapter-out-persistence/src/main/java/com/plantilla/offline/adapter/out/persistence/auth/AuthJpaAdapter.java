package com.plantilla.offline.adapter.out.persistence.auth;

import com.plantilla.offline.adapter.out.persistence.base.OutboxWriter;
import com.plantilla.offline.application.auth.AuthRepository;
import com.plantilla.offline.application.auth.AuthUser;
import com.plantilla.offline.application.auth.StoredUser;
import com.plantilla.offline.application.auth.UserSummary;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.*;

@ApplicationScoped
@Transactional
public class AuthJpaAdapter implements AuthRepository {

    @PersistenceContext(unitName = "plantillaPU")
    private EntityManager em;

    @Inject
    OutboxWriter outbox;

    @Override
    public long countUsers() {
        return ((Number) em.createNativeQuery("select count(*) from app_user").getSingleResult()).longValue();
    }

    @Override
    public Optional<StoredUser> findUser(String username) {
        List<?> rows = em.createNativeQuery(
                        "select id, username, password_hash, role, disabled_at from app_user "
                                + "where lower(username) = lower(:u)")
                .setParameter("u", username)
                .getResultList();
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        Object[] r = (Object[]) rows.get(0);
        return Optional.of(new StoredUser((UUID) r[0], (String) r[1], (String) r[2], (String) r[3], r[4] != null));
    }

    @Override
    public void createUser(UUID id, String username, String passwordHash, String role) {
        em.createNativeQuery("insert into app_user (id, username, password_hash, role) values (:id, :u, :p, :r)")
                .setParameter("id", id)
                .setParameter("u", username)
                .setParameter("p", passwordHash)
                .setParameter("r", role)
                .executeUpdate();
        enqueueUser(id);
    }

    @Override
    public void createSession(UUID id, UUID userId, String accessHash, Instant accessExpiresAt,
                              String refreshHash, Instant refreshExpiresAt) {
        em.createNativeQuery(
                        "insert into auth_session (id, user_id, access_hash, access_expires_at, "
                                + "refresh_hash, refresh_expires_at) values (:id, :uid, :ah, :ae, :rh, :re)")
                .setParameter("id", id)
                .setParameter("uid", userId)
                .setParameter("ah", accessHash)
                .setParameter("ae", accessExpiresAt)
                .setParameter("rh", refreshHash)
                .setParameter("re", refreshExpiresAt)
                .executeUpdate();
    }

    @Override
    public Optional<AuthUser> findUserByAccessHash(String accessHash, Instant now) {
        List<?> rows = em.createNativeQuery(
                        "select u.id, u.username, u.role from auth_session s join app_user u on u.id = s.user_id "
                                + "where s.access_hash = :h and s.revoked_at is null "
                                + "and s.access_expires_at > :now and u.disabled_at is null")
                .setParameter("h", accessHash)
                .setParameter("now", now)
                .getResultList();
        return rows.isEmpty() ? Optional.empty() : Optional.of(toUser((Object[]) rows.get(0)));
    }

    @Override
    public Optional<AuthUser> rotateSession(String oldRefreshHash, Instant now, String newAccessHash,
                                            Instant newAccessExpiresAt, String newRefreshHash,
                                            Instant newRefreshExpiresAt) {
        // Un solo UPDATE condicional: un refresh token solo se puede canjear una vez.
        int rows = em.createNativeQuery(
                        "update auth_session set access_hash = :na, access_expires_at = :nae, "
                                + "refresh_hash = :nr, refresh_expires_at = :nre "
                                + "where refresh_hash = :old and revoked_at is null and refresh_expires_at > :now")
                .setParameter("na", newAccessHash)
                .setParameter("nae", newAccessExpiresAt)
                .setParameter("nr", newRefreshHash)
                .setParameter("nre", newRefreshExpiresAt)
                .setParameter("old", oldRefreshHash)
                .setParameter("now", now)
                .executeUpdate();
        if (rows != 1) {
            return Optional.empty();
        }
        List<?> users = em.createNativeQuery(
                        "select u.id, u.username, u.role from auth_session s join app_user u on u.id = s.user_id "
                                + "where s.refresh_hash = :nr and u.disabled_at is null")
                .setParameter("nr", newRefreshHash)
                .getResultList();
        return users.isEmpty() ? Optional.empty() : Optional.of(toUser((Object[]) users.get(0)));
    }

    @Override
    public void revokeByAccessHash(String accessHash) {
        em.createNativeQuery("update auth_session set revoked_at = now() where access_hash = :h and revoked_at is null")
                .setParameter("h", accessHash)
                .executeUpdate();
    }

    private AuthUser toUser(Object[] r) {
        return new AuthUser((UUID) r[0], (String) r[1], (String) r[2]);
    }

    @Override
    public void updatePassword(UUID userId, String passwordHash) {
        em.createNativeQuery("update app_user set password_hash = :h where id = :id")
                .setParameter("h", passwordHash)
                .setParameter("id", userId)
                .executeUpdate();
        enqueueUser(userId);
    }

    @Override
    public Optional<UUID> findSessionIdByAccessHash(String accessHash) {
        List<?> rows = em.createNativeQuery("select id from auth_session where access_hash = :h")
                .setParameter("h", accessHash).getResultList();
        return rows.isEmpty() ? Optional.empty() : Optional.of((UUID) rows.get(0));
    }

    @Override
    public void revokeSessionsOfUser(UUID userId, UUID exceptSessionId) {
        if (exceptSessionId == null) {
            em.createNativeQuery("update auth_session set revoked_at = now() "
                            + "where user_id = :u and revoked_at is null")
                    .setParameter("u", userId).executeUpdate();
        } else {
            em.createNativeQuery("update auth_session set revoked_at = now() "
                            + "where user_id = :u and revoked_at is null and id <> :s")
                    .setParameter("u", userId).setParameter("s", exceptSessionId).executeUpdate();
        }
    }

    @Override
    public List<AuthUser> listUsers() {
        List<?> rows = em.createNativeQuery(
                        "select id, username, role from app_user where disabled_at is null order by lower(username)")
                .getResultList();
        return rows.stream().map(r -> toUser((Object[]) r)).toList();
    }

    @Override
    public List<UserSummary> listAllUsers() {
        List<?> rows = em.createNativeQuery(
                        "select id, username, role, disabled_at from app_user order by lower(username)")
                .getResultList();
        return rows.stream().map(r -> {
            Object[] o = (Object[]) r;
            return new UserSummary((UUID) o[0], (String) o[1], (String) o[2], o[3] != null);
        }).toList();
    }

    @Override
    public Optional<StoredUser> findUserById(UUID id) {
        List<?> rows = em.createNativeQuery(
                        "select id, username, password_hash, role, disabled_at from app_user where id = :id")
                .setParameter("id", id).getResultList();
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        Object[] r = (Object[]) rows.get(0);
        return Optional.of(new StoredUser((UUID) r[0], (String) r[1], (String) r[2], (String) r[3], r[4] != null));
    }

    @Override
    public void setDisabled(UUID userId, boolean disabled) {
        em.createNativeQuery("update app_user set disabled_at = "
                        + (disabled ? "now()" : "null") + " where id = :id")
                .setParameter("id", userId).executeUpdate();
        enqueueUser(userId);
    }

    @Override
    public void setRole(UUID userId, String role) {
        em.createNativeQuery("update app_user set role = :r where id = :id")
                .setParameter("r", role).setParameter("id", userId).executeUpdate();
        enqueueUser(userId);
    }

    @Override
    public long countActiveAdmins() {
        return ((Number) em.createNativeQuery(
                        "select count(*) from app_user where role = 'ADMIN' and disabled_at is null")
                .getSingleResult()).longValue();
    }

    @Override
    public boolean createFirstAdmin(UUID id, String username, String passwordHash) {
        // El candado evita que dos peticiones simultáneas pasen la comprobación a la vez.
        em.createNativeQuery("select count(*) from (select pg_advisory_xact_lock(727001)) t").getSingleResult();
        int rows = em.createNativeQuery(
                        "insert into app_user (id, username, password_hash, role) "
                                + "select cast(:id as uuid), cast(:u as varchar), cast(:p as varchar), 'ADMIN' "
                                + "where not exists (select 1 from app_user)")
                .setParameter("id", id)
                .setParameter("u", username)
                .setParameter("p", passwordHash)
                .executeUpdate();
        if (rows == 1) {
            enqueueUser(id);
        }
        return rows == 1;
    }

    @Override
    public void deleteAllUsers() {
        em.createNativeQuery("delete from outbox where aggregate_type = 'user'").executeUpdate();
        em.createNativeQuery("delete from auth_session").executeUpdate();
        em.createNativeQuery("delete from app_user").executeUpdate();
        em.createNativeQuery("delete from sync_state where entity_type = 'user'").executeUpdate();
    }

    /** Encola el estado actual del usuario para subirlo a la nube (solo actúa en modo LOCAL). */
    private void enqueueUser(UUID id) {
        List<?> rows = em.createNativeQuery(
                        "select username, password_hash, role, disabled_at is not null "
                                + "from app_user where id = :id")
                .setParameter("id", id).getResultList();
        if (rows.isEmpty()) {
            return;
        }
        Object[] r = (Object[]) rows.get(0);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("username", r[0]);
        payload.put("passwordHash", r[1]);
        payload.put("role", r[2]);
        payload.put("disabled", r[3]);
        outbox.record("user", id, "UPSERT", payload);
    }
}