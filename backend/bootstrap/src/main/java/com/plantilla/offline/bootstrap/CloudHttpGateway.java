package com.plantilla.offline.bootstrap;

import com.plantilla.offline.application.cloudlink.CloudException;
import com.plantilla.offline.application.cloudlink.CloudGateway;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.json.bind.Jsonb;
import jakarta.json.bind.JsonbBuilder;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

@ApplicationScoped
public class CloudHttpGateway implements CloudGateway {

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final Jsonb jsonb = JsonbBuilder.create();

    @Override
    public String login(String cloudUrl, String username, String password) {
        Map<?, ?> res = post(cloudUrl + "/auth/login", null,
                Map.of("username", username, "password", password));
        Object token = res.get("accessToken");
        if (token == null) {
            throw new CloudException("La nube no devolvió una sesión válida");
        }
        return token.toString();
    }

    @Override
    public String registerInstallation(String cloudUrl, String accessToken, UUID installationId, String name) {
        Map<?, ?> res = post(cloudUrl + "/sync/clients", accessToken,
                Map.of("installationId", installationId.toString(), "name", name == null ? "Servidor local" : name));
        Object token = res.get("syncToken");
        if (token == null) {
            throw new CloudException("La nube no devolvió la credencial de sincronización");
        }
        return token.toString();
    }

    private Map<?, ?> post(String url, String bearer, Object body) {
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(20))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonb.toJson(body)));
            if (bearer != null) {
                b.header("Authorization", "Bearer " + bearer);
            }
            HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            int code = r.statusCode();
            if (code >= 200 && code < 300) {
                return jsonb.fromJson(r.body(), Map.class);
            }
            switch (code) {
                case 401 -> throw new CloudException("Usuario o clave de la nube incorrectos");
                case 403 -> throw new CloudException("Ese usuario de la nube no es administrador");
                case 429 -> throw new CloudException("Demasiados intentos en la nube; espera unos minutos");
                default -> {
                    String d = r.body() == null ? "" : r.body();
                    throw new CloudException("La nube respondió HTTP " + code + " " + (d.length() > 150 ? d.substring(0, 150) : d));
                }
            }
        } catch (IOException e) {
            throw new CloudException("No se pudo conectar con la nube. Revisa la URL y tu internet");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new CloudException("Conexión interrumpida");
        } catch (IllegalArgumentException e) {
            throw new CloudException("La URL de la nube no es válida");
        }
    }
}