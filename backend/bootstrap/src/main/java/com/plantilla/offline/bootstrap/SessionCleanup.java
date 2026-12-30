package com.plantilla.offline.bootstrap;

import jakarta.annotation.Resource;
import jakarta.ejb.Schedule;
import jakarta.ejb.Singleton;
import jakarta.ejb.TransactionManagement;
import jakarta.ejb.TransactionManagementType;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.sql.DataSource;

/** Borra a diario las sesiones revocadas o vencidas hace más de 7 días. */
@Singleton
@TransactionManagement(TransactionManagementType.BEAN)
public class SessionCleanup {

    private static final Logger LOG = Logger.getLogger(SessionCleanup.class.getName());

    @Resource(lookup = "java:jboss/datasources/PlantillaDS")
    private DataSource dataSource;

    @Schedule(hour = "3", minute = "30", persistent = false)
    public void clean() {
        String sql = "delete from auth_session where "
                + "(revoked_at is not null and revoked_at < now() - interval '7 days') "
                + "or refresh_expires_at < now() - interval '7 days'";
        try (Connection c = dataSource.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            int n = ps.executeUpdate();
            if (n > 0) {
                LOG.info("Sesiones antiguas eliminadas: " + n);
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Limpieza de sesiones: " + e.getMessage());
        }
    }
}