package com.plantilla.offline.adapter.in.rest;

import com.plantilla.offline.application.outbox.OutboxAdminUseCase;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Path("/outbox")
@RequestScoped
@RequireRole("ADMIN")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class OutboxResource {

    @Inject
    OutboxAdminUseCase outbox;

    @GET
    public Response list() {
        return Response.ok(outbox.list().stream().map(i -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", i.id().toString());
            m.put("type", i.aggregateType());
            m.put("aggregateId", i.aggregateId().toString());
            m.put("operation", i.operation());
            m.put("attempts", i.attempts());
            m.put("lastError", i.lastError());
            m.put("failedAt", i.failedAt() == null ? null : i.failedAt().toString());
            m.put("nextAttemptAt", i.nextAttemptAt() == null ? null : i.nextAttemptAt().toString());
            m.put("createdAt", i.createdAt() == null ? null : i.createdAt().toString());
            return m;
        }).toList()).build();
    }

    @POST
    @Path("/{id}/retry")
    public Response retry(@PathParam("id") UUID id) {
        return outbox.retry(id) ? Response.noContent().build() : Response.status(Response.Status.NOT_FOUND).build();
    }

    @POST
    @Path("/retry-all")
    public Response retryAll() {
        return Response.ok(Map.of("retried", outbox.retryAll())).build();
    }

    @DELETE
    @Path("/{id}")
    public Response discard(@PathParam("id") UUID id) {
        return outbox.discard(id) ? Response.noContent().build() : Response.status(Response.Status.NOT_FOUND).build();
    }
}