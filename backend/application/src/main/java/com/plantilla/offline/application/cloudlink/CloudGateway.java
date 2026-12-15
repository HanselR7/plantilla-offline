package com.plantilla.offline.application.cloudlink;

import java.util.UUID;

/** Puerto de salida: habla con la API de la nube. */
public interface CloudGateway {
    /** Devuelve el accessToken de un usuario de la nube. */
    String login(String cloudUrl, String username, String password);

    /** Registra esta instalación en la nube y devuelve el syncToken. */
    String registerInstallation(String cloudUrl, String accessToken, UUID installationId, String name);
}