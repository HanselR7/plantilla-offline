package com.plantilla.offline.application.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.mockito.ArgumentMatchers.eq;
import static org.junit.jupiter.api.Assertions.assertFalse;

class AuthServiceTest {

    private AuthRepository repo;
    private AuthService service;

    @BeforeEach
    void setUp() {
        repo = mock(AuthRepository.class);
        service = new AuthService(repo);
    }

    private StoredUser user(boolean disabled) {
        return new StoredUser(UUID.randomUUID(), "ana", PasswordHasher.hash("ClaveAna1234"), "USER", disabled);
    }

    @Test
    void loginCorrectoCreaSesion() {
        when(repo.findUser("ana")).thenReturn(Optional.of(user(false)));

        Optional<AuthTokens> tokens = service.login("ana", "ClaveAna1234");

        assertTrue(tokens.isPresent());
        verify(repo).createSession(any(), any(), anyString(), any(), anyString(), any());
    }

    @Test
    void loginConClaveIncorrectaFalla() {
        when(repo.findUser("ana")).thenReturn(Optional.of(user(false)));

        assertTrue(service.login("ana", "mala").isEmpty());
        verify(repo, never()).createSession(any(), any(), any(), any(), any(), any());
    }

    @Test
    void loginConUsuarioInexistenteFalla() {
        when(repo.findUser("nadie")).thenReturn(Optional.empty());

        assertTrue(service.login("nadie", "ClaveAna1234").isEmpty());
    }

    @Test
    void usuarioDeshabilitadoNoEntra() {
        when(repo.findUser("ana")).thenReturn(Optional.of(user(true)));

        assertTrue(service.login("ana", "ClaveAna1234").isEmpty());
    }

    @Test
    void crearUsuarioValidaLaClave() {
        assertThrows(IllegalArgumentException.class, () -> service.createUser("ana", "corta", "USER"));
    }

    @Test
    void crearUsuarioValidaElNombre() {
        assertThrows(IllegalArgumentException.class, () -> service.createUser("a b", "ClaveLarga123", "USER"));
    }

    @Test
    void crearUsuarioValidaElRol() {
        assertThrows(IllegalArgumentException.class, () -> service.createUser("ana", "ClaveLarga123", "ROOT"));
    }

    @Test
    void crearUsuarioRechazaDuplicados() {
        when(repo.findUser("ana")).thenReturn(Optional.of(user(false)));

        assertThrows(IllegalArgumentException.class, () -> service.createUser("ana", "ClaveLarga123", "USER"));
    }

    @Test
    void crearUsuarioNormalizaElRol() {
        when(repo.findUser("ana")).thenReturn(Optional.empty());

        AuthUser created = service.createUser("ana", "ClaveLarga123", "user");

        assertEquals("USER", created.role());
    }

    @Test
    void cambiarClaveConLaActualIncorrectaDevuelveFalse() {
        when(repo.findUser("ana")).thenReturn(Optional.of(user(false)));

        assertFalse(service.changePassword("ana", "tok", "mala", "NuevaClave123"));
        verify(repo, never()).updatePassword(any(), anyString());
    }

    @Test
    void cambiarClaveActualizaYCierraLasOtrasSesiones() {
        StoredUser u = user(false);
        UUID sid = UUID.randomUUID();
        when(repo.findSessionIdByAccessHash(anyString())).thenReturn(Optional.of(sid));
        when(repo.findUser("ana")).thenReturn(Optional.of(u));

        assertTrue(service.changePassword("ana", "tok", "ClaveAna1234", "NuevaClave123"));

        verify(repo).updatePassword(eq(u.id()), anyString());
        verify(repo).revokeSessionsOfUser(eq(u.id()), eq(sid));
    }

    @Test
    void laClaveNuevaCortaSeRechaza() {
        assertThrows(IllegalArgumentException.class,
                () -> service.changePassword("ana", "tok", "ClaveAna1234", "corta"));
    }

    @Test
    void restablecerUnUsuarioInexistenteFalla() {
        when(repo.findUser("nadie")).thenReturn(Optional.empty());

        assertThrows(IllegalArgumentException.class, () -> service.resetPassword("nadie", "NuevaClave123"));
    }

    @Test
    void restablecerCierraTodasLasSesiones() {
        StoredUser u = user(false);
        when(repo.findUser("ana")).thenReturn(Optional.of(u));

        service.resetPassword("ana", "NuevaClave123");

        verify(repo).updatePassword(eq(u.id()), anyString());
        verify(repo).revokeSessionsOfUser(u.id(), null);
    }

    @Test
    void noPuedesDeshabilitarteATiMismo() {
        StoredUser u = new StoredUser(UUID.randomUUID(), "root", "h", "ADMIN", false);
        when(repo.findUserById(u.id())).thenReturn(Optional.of(u));

        assertThrows(IllegalArgumentException.class, () -> service.setDisabled(u.id(), u.id(), true));
    }

    @Test
    void noSePuedeDeshabilitarAlUltimoAdmin() {
        StoredUser admin = new StoredUser(UUID.randomUUID(), "a", "h", "ADMIN", false);
        when(repo.findUserById(admin.id())).thenReturn(Optional.of(admin));
        when(repo.countActiveAdmins()).thenReturn(1L);

        assertThrows(IllegalArgumentException.class,
                () -> service.setDisabled(UUID.randomUUID(), admin.id(), true));
        verify(repo, never()).setDisabled(any(), org.mockito.ArgumentMatchers.anyBoolean());
    }

    @Test
    void deshabilitarCierraSusSesiones() {
        StoredUser u = user(false);
        when(repo.findUserById(u.id())).thenReturn(Optional.of(u));

        service.setDisabled(UUID.randomUUID(), u.id(), true);

        verify(repo).setDisabled(u.id(), true);
        verify(repo).revokeSessionsOfUser(u.id(), null);
    }

    @Test
    void noPuedesQuitarteElRolAdmin() {
        StoredUser admin = new StoredUser(UUID.randomUUID(), "a", "h", "ADMIN", false);
        when(repo.findUserById(admin.id())).thenReturn(Optional.of(admin));

        assertThrows(IllegalArgumentException.class, () -> service.setRole(admin.id(), admin.id(), "USER"));
    }

    @Test
    void elRolDebeSerValido() {
        assertThrows(IllegalArgumentException.class, () -> service.setRole(UUID.randomUUID(), UUID.randomUUID(), "ROOT"));
    }

    @Test
    void needsSetupDependeDeSiHayUsuarios() {
        when(repo.countUsers()).thenReturn(0L);
        assertTrue(service.needsSetup());
        when(repo.countUsers()).thenReturn(2L);
        assertFalse(service.needsSetup());
    }

    @Test
    void setupCreaElPrimerAdmin() {
        when(repo.createFirstAdmin(any(), anyString(), anyString())).thenReturn(true);

        AuthUser admin = service.setupAdmin("jefe", "ClaveLarga123");

        assertEquals("ADMIN", admin.role());
        assertEquals("jefe", admin.username());
    }

    @Test
    void setupFallaSiYaHayUsuarios() {
        when(repo.createFirstAdmin(any(), anyString(), anyString())).thenReturn(false);

        assertThrows(IllegalStateException.class, () -> service.setupAdmin("jefe", "ClaveLarga123"));
    }

    @Test
    void setupValidaUsuarioYClave() {
        assertThrows(IllegalArgumentException.class, () -> service.setupAdmin("a b", "ClaveLarga123"));
        assertThrows(IllegalArgumentException.class, () -> service.setupAdmin("jefe", "corta"));
        verify(repo, never()).createFirstAdmin(any(), anyString(), anyString());
    }
}