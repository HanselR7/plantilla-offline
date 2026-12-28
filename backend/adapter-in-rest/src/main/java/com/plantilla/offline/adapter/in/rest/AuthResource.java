package com.plantilla.offline.adapter.in.rest;

import com.plantilla.offline.application.auth.AuthTokens;
import com.plantilla.offline.application.auth.AuthUseCase;
import com.plantilla.offline.application.auth.AuthUser;
import com.plantilla.offline.application.health.HealthUseCase;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.LinkedHashMap;
import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;

@Path("/auth")
@RequestScoped
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class AuthResource {

    @Context
    private HttpServletRequest request;

    public record LoginRequest(String username, String password) {
    }

    public record RefreshRequest(String refreshToken) {
    }

    public record CreateUserRequest(String username, String password, String role) {
    }

    @Inject
    AuthUseCase auth;

    @Inject
    HealthUseCase healthUseCase;

    @POST
    @Path("/login")
    @Public
    public Response login(LoginRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        String ip = clientIp();
        long wait = LoginThrottle.retryAfterSeconds(req.username(), ip);
        if (wait > 0) {
            return Response.status(429).header("Retry-After", wait)
                    .entity("Demasiados intentos. Espera unos minutos.").build();
        }
        return auth.login(req.username(), req.password())
                .map(t -> {
                    LoginThrottle.clear(req.username(), ip);
                    return Response.ok(tokensBody(t)).build();
                })
                .orElseGet(() -> {
                    LoginThrottle.recordFailure(req.username(), ip);
                    return Response.status(Response.Status.UNAUTHORIZED)
                            .entity("Usuario o contraseña incorrectos").build();
                });
    }

    /** Detrás de Cloud Run la IP real llega en X-Forwarded-For (primer valor). */
    private String clientIp() {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    @POST
    @Path("/refresh")
    @Public
    public Response refresh(RefreshRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        return auth.refresh(req.refreshToken())
                .map(t -> Response.ok(tokensBody(t)).build())
                .orElse(Response.status(Response.Status.UNAUTHORIZED).entity("Sesión vencida").build());
    }

    @POST
    @Path("/logout")
    public Response logout(@HeaderParam(HttpHeaders.AUTHORIZATION) String header) {
        String token = AuthFilter.bearer(header);
        if (token != null) {
            auth.logout(token);
        }
        return Response.noContent().build();
    }

    @GET
    @Path("/me")
    public Response me(@HeaderParam(HttpHeaders.AUTHORIZATION) String header) {
        AuthUser user = auth.authenticate(AuthFilter.bearer(header)).orElse(null);
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        return Response.ok(userBody(user)).build();
    }

    @POST
    @Path("/users")
    @RequireRole("ADMIN")
    public Response createUser(CreateUserRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        try {
            AuthUser u = auth.createUser(req.username(), req.password(), req.role());
            return Response.status(Response.Status.CREATED).entity(userBody(u)).build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        }
    }

    private Map<String, Object> tokensBody(AuthTokens t) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("accessToken", t.accessToken());
        body.put("accessExpiresAt", t.accessExpiresAt().toString());
        body.put("refreshToken", t.refreshToken());
        body.put("refreshExpiresAt", t.refreshExpiresAt().toString());
        body.put("user", userBody(t.user()));
        return body;
    }

    private Map<String, Object> userBody(AuthUser u) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", u.id().toString());
        body.put("username", u.username());
        body.put("role", u.role());
        return body;
    }

    public record ChangePasswordRequest(String currentPassword, String newPassword) {
    }

    public record ResetPasswordRequest(String newPassword) {
    }

    @POST
    @Path("/password")
    public Response changePassword(ChangePasswordRequest req,
                                   @HeaderParam(HttpHeaders.AUTHORIZATION) String header) {
        String token = AuthFilter.bearer(header);
        if (req == null || token == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        AuthUser user = auth.authenticate(token).orElse(null);
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        String ip = clientIp();
        long wait = LoginThrottle.retryAfterSeconds(user.username(), ip);
        if (wait > 0) {
            return Response.status(429).header("Retry-After", wait)
                    .entity("Demasiados intentos. Espera unos minutos.").build();
        }
        try {
            if (!auth.changePassword(user.username(), token, req.currentPassword(), req.newPassword())) {
                LoginThrottle.recordFailure(user.username(), ip);
                // 400 y no 401: el cliente reintentaría un 401 renovando el token.
                return Response.status(Response.Status.BAD_REQUEST)
                        .entity("La contraseña actual es incorrecta").build();
            }
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        }
        LoginThrottle.clear(user.username(), ip);
        return Response.noContent().build();
    }

    @GET
    @Path("/users")
    @RequireRole("ADMIN")
    public Response listUsers() {
        return Response.ok(auth.listAllUsers().stream().map(u -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.id().toString());
            m.put("username", u.username());
            m.put("role", u.role());
            m.put("disabled", u.disabled());
            return m;
        }).toList()).build();
    }

    public record DisabledRequest(boolean disabled) {
    }

    public record RoleRequest(String role) {
    }

    @POST
    @Path("/users/{id}/disabled")
    @RequireRole("ADMIN")
    public Response setDisabled(@jakarta.ws.rs.PathParam("id") java.util.UUID id, DisabledRequest req,
                                @HeaderParam(HttpHeaders.AUTHORIZATION) String header) {
        return runAdminAction(header, actor -> auth.setDisabled(actor.id(), id, req != null && req.disabled()));
    }

    @POST
    @Path("/users/{id}/role")
    @RequireRole("ADMIN")
    public Response setRole(@jakarta.ws.rs.PathParam("id") java.util.UUID id, RoleRequest req,
                            @HeaderParam(HttpHeaders.AUTHORIZATION) String header) {
        return runAdminAction(header, actor -> auth.setRole(actor.id(), id, req == null ? null : req.role()));
    }

    private Response runAdminAction(String header, java.util.function.Consumer<AuthUser> action) {
        AuthUser actor = auth.authenticate(AuthFilter.bearer(header)).orElse(null);
        if (actor == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        try {
            action.accept(actor);
            return Response.noContent().build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        }
    }

    @POST
    @Path("/users/{username}/password")
    @RequireRole("ADMIN")
    public Response resetPassword(@jakarta.ws.rs.PathParam("username") String username, ResetPasswordRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        try {
            auth.resetPassword(username, req.newPassword());
            return Response.noContent().build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        }
    }

    public record SetupRequest(String username, String password, String setupToken) {
    }

    private static final String SETUP_TOKEN = blankToNull(System.getProperty("plantilla.setup.token",
            System.getenv("PLANTILLA_SETUP_TOKEN")));

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    @GET
    @Path("/setup")
    @Public
    public Response setupStatus() {
        boolean needs = auth.needsSetup();
        var server = needs ? healthUseCase.check().server() : null;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("needsSetup", needs);
        body.put("tokenRequired", SETUP_TOKEN != null);
        body.put("waitingForUsers", needs && server != null && server.cloudUrl() != null);
        return Response.ok(body).build();
    }

    @POST
    @Path("/setup")
    @Public
    public Response setup(SetupRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        String ip = clientIp();
        long wait = LoginThrottle.retryAfterSeconds("setup", ip);
        if (wait > 0) {
            return Response.status(429).header("Retry-After", wait)
                    .entity("Demasiados intentos. Espera unos minutos.").build();
        }
        if (!auth.needsSetup()) {
            return Response.status(Response.Status.CONFLICT)
                    .entity("La configuración inicial ya se realizó").build();
        }
        if (SETUP_TOKEN != null && !java.security.MessageDigest.isEqual(
                SETUP_TOKEN.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                (req.setupToken() == null ? "" : req.setupToken().trim())
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            LoginThrottle.recordFailure("setup", ip);
            return Response.status(Response.Status.FORBIDDEN).entity("Código de configuración incorrecto").build();
        }
        try {
            AuthUser admin = auth.setupAdmin(req.username(), req.password());
            return Response.status(Response.Status.CREATED).entity(userBody(admin)).build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        } catch (IllegalStateException e) {
            return Response.status(Response.Status.CONFLICT).entity(e.getMessage()).build();
        }
    }
}