import { authFetch } from '../auth/authFetch'

export interface OutboxItem {
    id: string
    type: string
    aggregateId: string
    operation: string
    attempts: number
    lastError: string | null
    failedAt: string | null
    nextAttemptAt: string | null
    createdAt: string | null
}

export async function listOutbox(apiUrl: string): Promise<OutboxItem[]> {
    const res = await authFetch(`${apiUrl}/outbox`)
    if (!res.ok) throw new Error('No se pudo cargar la cola de envío')
    return (await res.json()) as OutboxItem[]
}

async function call(apiUrl: string, path: string, method: string, fallback: string): Promise<void> {
    const res = await authFetch(`${apiUrl}${path}`, { method })
    if (!res.ok) throw new Error(fallback)
}

export const retryOutbox = (apiUrl: string, id: string) =>
    call(apiUrl, `/outbox/${id}/retry`, 'POST', 'No se pudo reintentar')

export const retryAllOutbox = (apiUrl: string) =>
    call(apiUrl, '/outbox/retry-all', 'POST', 'No se pudo reintentar')

export const discardOutbox = (apiUrl: string, id: string) =>
    call(apiUrl, `/outbox/${id}`, 'DELETE', 'No se pudo descartar')