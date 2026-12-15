package com.plantilla.offline.application.cloudlink;

import com.plantilla.offline.application.health.ServerIdentity;
import com.plantilla.offline.application.health.ServerInfoPort;

public class CloudLinkService implements CloudLinkUseCase {

    private final ServerInfoPort serverInfo;
    private final CloudGateway gateway;

    public CloudLinkService(ServerInfoPort serverInfo, CloudGateway gateway) {
        this.serverInfo = serverInfo;
        this.gateway = gateway;
    }

    @Override
    public void connect(String cloudUrl, String username, String password, boolean replace) {
        if (cloudUrl == null || username == null || username.isBlank() || password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Faltan la URL de la nube, el usuario o la clave");
        }
        String url = cloudUrl.trim().replaceAll("/+$", "");
        if (!url.matches("(?i)^https?://\\S+$")) {
            throw new IllegalArgumentException("La URL debe empezar con http:// o https://");
        }
        ServerIdentity me = serverInfo.identity();
        if (!"LOCAL".equalsIgnoreCase(me.mode())) {
            throw new IllegalStateException("Solo un servidor local puede conectarse a una nube");
        }
        if (me.cloudUrl() != null && !replace) {
            throw new IllegalStateException("Este servidor ya está conectado a una nube");
        }
        String access = gateway.login(url, username.trim(), password);
        String syncToken = gateway.registerInstallation(url, access, me.installationId(), me.name());
        serverInfo.linkCloud(url, syncToken);
    }
}