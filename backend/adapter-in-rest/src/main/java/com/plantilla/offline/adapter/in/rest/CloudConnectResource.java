package com.plantilla.offline.adapter.in.rest;

import com.plantilla.offline.application.auth.AuthUseCase;
import com.plantilla.offline.application.cloudlink.CloudException;
import com.plantilla.offline.application.cloudlink.CloudLinkUseCase;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

@Path("/cloud")
@RequestScoped
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class CloudConnectResource {

    public record ConnectRequest(String cloudUrl, String username, String password, boolean replace) {
    }

    public record InitialConnectRequest(String cloudUrl, String username, String password) {
    }

    @Inject
    CloudLinkUseCase cloudLink;

    @Inject
    AuthUseCase auth;

    @Context
    private HttpServletRequest request;

    @POST
    @Path("/connect")
    @RequireRole("ADMIN")
    public Response connect(ConnectRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        return run(() -> cloudLink.connect(req.cloudUrl(), req.username(), req.password(), req.replace()), null);
    }

    /** Solo mientras el servidor no tiene usuarios. La autoridad la da el login en la nube. */
    @POST
    @Path("/connect-initial")
    @Public
    public Response connectInitial(InitialConnectRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        String ip = forwarded != null && !forwarded.isBlank()
                ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
        long wait = LoginThrottle.retryAfterSeconds("cloud-connect", ip);
        if (wait > 0) {
            return Response.status(429).header("Retry-After", wait)
                    .entity("Demasiados intentos. Espera unos minutos.").build();
        }
        if (!auth.needsSetup()) {
            return Response.status(Response.Status.CONFLICT).entity("Este servidor ya tiene usuarios").build();
        }
        return run(() -> cloudLink.connect(req.cloudUrl(), req.username(), req.password(), false), ip);
    }

    private Response run(Runnable action, String throttleIp) {
        try {
            action.run();
            if (throttleIp != null) {
                LoginThrottle.clear("cloud-connect", throttleIp);
            }
            return Response.noContent().build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        } catch (IllegalStateException e) {
            return Response.status(Response.Status.CONFLICT).entity(e.getMessage()).build();
        } catch (CloudException e) {
            if (throttleIp != null) {
                LoginThrottle.recordFailure("cloud-connect", throttleIp);
            }
            return Response.status(Response.Status.BAD_GATEWAY).entity(e.getMessage()).build();
        }
    }
}