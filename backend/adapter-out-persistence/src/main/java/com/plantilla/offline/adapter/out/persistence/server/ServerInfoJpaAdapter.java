package com.plantilla.offline.adapter.out.persistence.server;

import com.plantilla.offline.application.health.ServerIdentity;
import com.plantilla.offline.application.health.ServerInfoPort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;

import java.util.UUID;

@ApplicationScoped
public class ServerInfoJpaAdapter implements ServerInfoPort {

    @PersistenceContext(unitName = "plantillaPU")
    private EntityManager em;

    @Override
    public ServerIdentity identity() {
        Object[] row = (Object[]) em
                .createNativeQuery("select id, name, mode, cloud_url from installation limit 1")
                .getSingleResult();
        String cloudUrl = (String) row[3];
        return new ServerIdentity((UUID) row[0], (String) row[1], (String) row[2],
                cloudUrl == null || cloudUrl.isBlank() ? null : cloudUrl);
    }

    @Override
    public boolean databaseAvailable() {
        try {
            em.createNativeQuery("select 1").getSingleResult();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    @Transactional
    public void linkCloud(String cloudUrl, String syncToken) {
        em.createNativeQuery("update installation set cloud_url = :u, sync_token = :t")
                .setParameter("u", cloudUrl)
                .setParameter("t", syncToken)
                .executeUpdate();
    }
}