import { snapshotDb } from '../offline/snapshotDb'
import { authFetch } from './authFetch'
import { useAuthStore } from './authStore'
import type { Session } from './authStore'
import { useSettingsStore } from '../config/useSettingsStore'

export async function login(apiUrl: string, username: string, password: string): Promise<Session> {
    const res = await fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
    })
    if (res.status === 401) throw new Error('Usuario o contraseña incorrectos')
    if (res.status === 429) throw new Error('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    if (!res.ok) throw new Error('No se pudo iniciar sesión')
    const body = (await res.json()) as Session
    const session: Session = {
        accessToken: body.accessToken,
        refreshToken: body.refreshToken,
        user: body.user,
    }
    useAuthStore.getState().setSession(apiUrl, session)
    const { cloudUrl, localUrl } = useSettingsStore.getState()
    for (const other of [cloudUrl, localUrl]) {
        if (other && other !== apiUrl) void loginQuiet(other, username, password)
    }
    return session
}

export async function logout(apiUrl: string): Promise<void> {
    try {
        await authFetch(`${apiUrl}/auth/logout`, { method: 'POST' })
    } catch {
        // Sin red: la sesión se cierra igual en este dispositivo.
    }
    useAuthStore.getState().clearSession(apiUrl)

    const { cloudUrl, localUrl } = useSettingsStore.getState()
    for (const other of [cloudUrl, localUrl]) {
        if (other && other !== apiUrl) {
            try { await authFetch(`${other}/auth/logout`, { method: 'POST' }) } catch { /* sin red */ }
            useAuthStore.getState().clearSession(other)
        }
    }

    // Los datos copiados para uso offline no deben quedar al alcance de la siguiente persona.
    await snapshotDb.clear()
}

export async function changePassword(apiUrl: string, currentPassword: string, newPassword: string): Promise<void> {
    const res = await authFetch(`${apiUrl}/auth/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
    })
    if (res.status === 429) throw new Error('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    if (!res.ok) throw new Error((await res.text()) || 'No se pudo cambiar la contraseña')
}

export interface UserSummary {
    id: string
    username: string
    role: 'ADMIN' | 'USER'
    disabled: boolean
}

export async function listUsers(apiUrl: string): Promise<UserSummary[]> {
    const res = await authFetch(`${apiUrl}/auth/users`)
    if (!res.ok) throw new Error('No se pudo cargar la lista de usuarios')
    return (await res.json()) as UserSummary[]
}

export async function createUser(apiUrl: string, username: string, password: string, role: 'ADMIN' | 'USER'): Promise<void> {
    const res = await authFetch(`${apiUrl}/auth/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, role }),
    })
    if (!res.ok) throw new Error((await res.text()) || 'No se pudo crear el usuario')
}

async function post(apiUrl: string, path: string, body: unknown, fallback: string): Promise<void> {
    const res = await authFetch(`${apiUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error((await res.text()) || fallback)
}

export const setUserDisabled = (apiUrl: string, id: string, disabled: boolean) =>
    post(apiUrl, `/auth/users/${id}/disabled`, { disabled }, 'No se pudo cambiar el estado')

export const setUserRole = (apiUrl: string, id: string, role: 'ADMIN' | 'USER') =>
    post(apiUrl, `/auth/users/${id}/role`, { role }, 'No se pudo cambiar el rol')

export async function resetUserPassword(apiUrl: string, username: string, newPassword: string): Promise<void> {
    const res = await authFetch(`${apiUrl}/auth/users/${encodeURIComponent(username)}/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
    })
    if (!res.ok) throw new Error((await res.text()) || 'No se pudo restablecer la contraseña')
}

export interface SetupStatus {
    needsSetup: boolean
    tokenRequired: boolean
    waitingForUsers?: boolean
}

export async function fetchSetupStatus(apiUrl: string): Promise<SetupStatus> {
    const res = await fetch(`${apiUrl}/auth/setup`)
    if (!res.ok) throw new Error('No se pudo consultar el estado del sistema')
    return (await res.json()) as SetupStatus
}

export async function setupAdmin(
    apiUrl: string, username: string, password: string, setupToken?: string,
): Promise<void> {
    const res = await fetch(`${apiUrl}/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, setupToken }),
    })
    if (res.status === 429) throw new Error('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    if (!res.ok) throw new Error((await res.text()) || 'No se pudo completar la configuración')
    await login(apiUrl, username, password)
}

async function loginQuiet(apiUrl: string, username: string, password: string): Promise<void> {
    try {
        const res = await fetch(`${apiUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        })
        if (!res.ok) return
        const b = (await res.json()) as Session
        useAuthStore.getState().setSession(apiUrl, {
            accessToken: b.accessToken, refreshToken: b.refreshToken, user: b.user,
        })
    } catch {
        // sin red o sin nube: se ignora
    }
}