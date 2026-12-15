package com.plantilla.offline.adapter.in.rest;

import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.container.ContainerResponseContext;
import jakarta.ws.rs.container.ContainerResponseFilter;
import jakarta.ws.rs.container.PreMatching;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.io.IOException;

/**
 * CORS abierto para desarrollo y red local.
 * TODO: restringir los orígenes permitidos en la versión comercial.
 */
@Provider
@PreMatching
public class CorsFilter implements ContainerRequestFilter, ContainerResponseFilter {

    @Override
    public void filter(ContainerRequestContext request) throws IOException {
        // Las peticiones "preflight" del navegador se responden aquí, sin llegar al recurso.
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            request.abortWith(Response.ok().build());
        }
    }

    private static final java.util.Set<String> ALLOWED = java.util.Arrays.stream(
                    System.getProperty("plantilla.cors.origins",
                            System.getenv().getOrDefault("PLANTILLA_CORS_ORIGINS", "")).split(","))
            .map(String::trim).filter(s -> !s.isEmpty())
            .collect(java.util.stream.Collectors.toUnmodifiableSet());

    @Override
    public void filter(ContainerRequestContext request, ContainerResponseContext response) throws IOException {
        String origin = request.getHeaderString("Origin");
        boolean allowed = origin != null && (ALLOWED.contains(origin) || ALLOWED.contains("*"));
        if (allowed) {
            response.getHeaders().putSingle("Access-Control-Allow-Origin", origin);
            response.getHeaders().putSingle("Vary", "Origin");
            response.getHeaders().putSingle("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
            response.getHeaders().putSingle("Access-Control-Allow-Headers",
                    "Content-Type, Authorization, Idempotency-Key, X-Installation-Id");
            response.getHeaders().putSingle("Access-Control-Max-Age", "86400");
        }
    }
}