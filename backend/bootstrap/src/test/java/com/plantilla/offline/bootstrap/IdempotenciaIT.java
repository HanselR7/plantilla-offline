package com.plantilla.offline.bootstrap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class IdempotenciaIT extends PostgresIT {

    private int markProcessed(Connection c, UUID key) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "insert into processed_operation (idempotency_key) values (?) on conflict do nothing")) {
            ps.setObject(1, key);
            return ps.executeUpdate();
        }
    }

    private int consumeCode(Connection c, String hash, Instant now) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "update pairing_code set used_at = ? where code_hash = ? and used_at is null and expires_at > ?")) {
            ps.setTimestamp(1, Timestamp.from(now));
            ps.setString(2, hash);
            ps.setTimestamp(3, Timestamp.from(now));
            return ps.executeUpdate();
        }
    }

    @Test
    void unaOperacionSoloSeRegistraUnaVez() throws SQLException {
        UUID key = UUID.randomUUID();
        try (Connection c = connect()) {
            assertEquals(1, markProcessed(c, key));
            assertEquals(0, markProcessed(c, key), "la segunda vez debe reconocerse como repetida");
        }
    }

    @Test
    void unCodigoDeEmparejamientoSoloSeCanjeaUnaVez() throws SQLException {
        try (Connection c = connect(); PreparedStatement ps = c.prepareStatement(
                "insert into pairing_code (code_hash, expires_at) values ('h1', now() + interval '10 minutes')")) {
            ps.executeUpdate();
            assertEquals(1, consumeCode(c, "h1", Instant.now()));
            assertEquals(0, consumeCode(c, "h1", Instant.now()));
        }
    }

    @Test
    void unCodigoVencidoNoSeCanjea() throws SQLException {
        try (Connection c = connect(); PreparedStatement ps = c.prepareStatement(
                "insert into pairing_code (code_hash, expires_at) values ('h2', now() - interval '1 minute')")) {
            ps.executeUpdate();
            assertEquals(0, consumeCode(c, "h2", Instant.now()));
        }
    }

    @Test
    void unTokenDeRefreshSoloRotaUnaVez() throws SQLException {
        UUID user = UUID.randomUUID();
        try (Connection c = connect()) {
            try (PreparedStatement ps = c.prepareStatement(
                    "insert into app_user (id, username, password_hash, role) values (?, 'ana', 'x', 'USER')")) {
                ps.setObject(1, user);
                ps.executeUpdate();
            }
            try (PreparedStatement ps = c.prepareStatement(
                    "insert into auth_session (id, user_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at) "
                            + "values (?, ?, 'a1', now() + interval '15 minutes', 'r1', now() + interval '30 days')")) {
                ps.setObject(1, UUID.randomUUID());
                ps.setObject(2, user);
                ps.executeUpdate();
            }
            String rotate = "update auth_session set refresh_hash = ?, access_hash = ? "
                    + "where refresh_hash = 'r1' and revoked_at is null and refresh_expires_at > now()";
            try (PreparedStatement ps = c.prepareStatement(rotate)) {
                ps.setString(1, "r2");
                ps.setString(2, "a2");
                assertEquals(1, ps.executeUpdate());
            }
            try (PreparedStatement ps = c.prepareStatement(rotate)) {
                ps.setString(1, "r3");
                ps.setString(2, "a3");
                assertEquals(0, ps.executeUpdate(), "el refresh viejo ya no debe servir");
            }
        }
    }

    @Test
    void elUsuarioEsUnicoSinImportarMayusculas() throws SQLException {
        try (Connection c = connect(); PreparedStatement ps = c.prepareStatement(
                "insert into app_user (id, username, password_hash, role) values (?, ?, 'x', 'USER')")) {
            ps.setObject(1, UUID.randomUUID());
            ps.setString(2, "Ana");
            ps.executeUpdate();
            ps.setObject(1, UUID.randomUUID());
            ps.setString(2, "ana");
            assertThrows(SQLException.class, ps::executeUpdate);
        }
    }
}