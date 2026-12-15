package com.plantilla.offline.adapter.in.rest;

import com.plantilla.offline.application.cloudlink.CloudException;
import com.plantilla.offline.application.cloudlink.CloudLinkUseCase;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

@Path("/cloud")
@RequestScoped
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class CloudConnectResource {

    public record ConnectRequest(String cloudUrl, String username, String password, boolean replace) {
    }

    @Inject
    CloudLinkUseCase cloudLink;

    @POST
    @Path("/connect")
    @RequireRole("ADMIN")
    public Response connect(ConnectRequest req) {
        if (req == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        try {
            cloudLink.connect(req.cloudUrl(), req.username(), req.password(), req.replace());
            return Response.noContent().build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        } catch (IllegalStateException e) {
            return Response.status(Response.Status.CONFLICT).entity(e.getMessage()).build();
        } catch (CloudException e) {
            return Response.status(Response.Status.BAD_GATEWAY).entity(e.getMessage()).build();
        }
    }
}