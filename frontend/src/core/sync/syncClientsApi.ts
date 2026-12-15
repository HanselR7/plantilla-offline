import { authFetch } from '../auth/authFetch'

export interface SyncClientSummary {
    id: string
    name: string
    createdAt: string | null
    lastSeenAt: string | null
    revokedAt: string | null
}

export async function listSyncClients(apiUrl: string): Promise<SyncClientSummary[]> {
    const res = await authFetch(`${apiUrl}/sync/clients`)
    if (!res.ok) throw new Error('No se pudo cargar la lista de equipos')
    return (await res.json()) as SyncClientSummary[]
}

export async function revokeSyncClient(apiUrl: string, id: string): Promise<void> {
    const res = await authFetch(`${apiUrl}/sync/clients/${id}`, { method: 'DELETE' })
    if (!res.ok) throw new Error('No se pudo revocar el equipo')
}