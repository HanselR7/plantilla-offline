package com.plantilla.offline.application.auth;

import java.util.Optional;
import java.util.UUID;

public interface AuthUseCase {
    Optional<AuthTokens> login(String username, String password);

    Optional<AuthTokens> refresh(String refreshToken);

    Optional<AuthUser> authenticate(String accessToken);

    void logout(String accessToken);

    AuthUser createUser(String username, String password, String role);

    /** false si la contraseña actual no coincide. Lanza IllegalArgumentException si la nueva no es válida. */
    boolean changePassword(String username, String accessToken, String currentPassword, String newPassword);

    void resetPassword(String username, String newPassword);

    java.util.List<AuthUser> listUsers();

    java.util.List<UserSummary> listAllUsers();

    /** actorId es quien ejecuta la acción. Lanza IllegalArgumentException si la regla no se cumple. */
    void setDisabled(UUID actorId, UUID targetId, boolean disabled);

    void setRole(UUID actorId, UUID targetId, String role);

    boolean needsSetup();

    /** Lanza IllegalArgumentException si los datos no son válidos, IllegalStateException si ya hay usuarios. */
    AuthUser setupAdmin(String username, String password);
}