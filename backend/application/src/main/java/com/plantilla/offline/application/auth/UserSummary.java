package com.plantilla.offline.application.auth;

import java.util.UUID;

public record UserSummary(UUID id, String username, String role, boolean disabled) {
}