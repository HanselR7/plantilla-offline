import { useSettingsStore } from '../config/useSettingsStore'
import { checkHealth } from './healthCheck'
import { rediscoverKnown, rememberServer } from './discovery'
import type { ConnectionState } from './types'

const RETRY_MS = 5 * 60 * 1000
let lastRediscovery = 0

/** Sin bloquear: busca al servidor conocido, como máximo una vez cada 5 minutos. */
async function tryRediscover() {
    const { role, serverId } = useSettingsStore.getState()
    if (role !== 'client' || !serverId || Date.now() - lastRediscovery < RETRY_MS) return
    lastRediscovery = Date.now()
    const found = await rediscoverKnown(serverId)
    if (found) {
        useSettingsStore.getState().setLocalUrl(found.apiUrl)
        rememberServer(found.apiUrl)
    }
}

/** Orden de prioridad: servidor local → nube → offline. Respeta el rol configurado. */
export async function resolveConnection(): Promise<ConnectionState> {
    const { role, localUrl } = useSettingsStore.getState()
    if (role === null) return { mode: 'offline', apiUrl: null }

    if (role !== 'cloud' && localUrl) {
        const local = await checkHealth(localUrl)
        if (local) {
            // El navegador hereda la nube del servidor (cliente y servidor) y, si es cliente, recuerda su identidad.
            if (role === 'client' || role === 'server') {
                if (local.server?.cloudUrl !== undefined) {
                    useSettingsStore.getState().setCloudUrl(local.server.cloudUrl)
                }
            }
            if (role === 'client' && local.server?.installationId) {
                useSettingsStore.getState().setServerId(local.server.installationId)
            }
            return { mode: 'local', apiUrl: localUrl, server: local.server }
        }
        void tryRediscover()
    }

    const { cloudUrl } = useSettingsStore.getState()
    if (cloudUrl) {
        const cloud = await checkHealth(cloudUrl)
        if (cloud) return { mode: 'cloud', apiUrl: cloudUrl, server: cloud.server }
    }

    return { mode: 'offline', apiUrl: null }
}