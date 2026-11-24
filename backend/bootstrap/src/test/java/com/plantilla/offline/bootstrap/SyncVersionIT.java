package com.plantilla.offline.bootstrap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SyncVersionIT extends PostgresIT {

    private long version(Connection c, UUID id) throws SQLException {
        try (Statement st = c.createStatement();
             ResultSet rs = st.executeQuery("select sync_version from nota where id = '" + id + "'")) {
            rs.next();
            return rs.getLong(1);
        }
    }

    @Test
    void cadaEscrituraAsignaUnaVersionMayor() throws SQLException {
        UUID id = UUID.randomUUID();
        try (Connection c = connect(); Statement st = c.createStatement()) {
            st.executeUpdate("insert into nota (id, titulo) values ('" + id + "', 'a')");
            long v1 = version(c, id);
            assertTrue(v1 > 0);

            st.executeUpdate("update nota set titulo = 'b' where id = '" + id + "'");
            long v2 = version(c, id);
            assertTrue(v2 > v1, "el UPDATE debe subir la versión");

            // Borrado lógico: también es un UPDATE y debe viajar a la nube.
            st.executeUpdate("update nota set deleted_at = now() where id = '" + id + "'");
            long v3 = version(c, id);
            assertTrue(v3 > v2, "el borrado lógico debe subir la versión");
        }
    }

    @Test
    void elTriggerFijaUpdatedAt() throws SQLException {
        UUID id = UUID.randomUUID();
        try (Connection c = connect(); Statement st = c.createStatement()) {
            st.executeUpdate("insert into nota (id, titulo) values ('" + id + "', 'a')");
            try (ResultSet rs = st.executeQuery("select updated_at from nota where id = '" + id + "'")) {
                rs.next();
                assertNotNull(rs.getTimestamp(1));
            }
        }
    }

    @Test
    void dosNotasNuncaComparteVersion() throws SQLException {
        try (Connection c = connect(); Statement st = c.createStatement()) {
            st.executeUpdate("insert into nota (id, titulo) values ('" + UUID.randomUUID() + "', 'a')");
            st.executeUpdate("insert into nota (id, titulo) values ('" + UUID.randomUUID() + "', 'b')");
            try (ResultSet rs = st.executeQuery("select count(distinct sync_version) from nota")) {
                rs.next();
                assertEquals(2, rs.getInt(1));
            }
        }
    }
}