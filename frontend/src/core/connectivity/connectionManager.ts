import { useSettingsStore } from '../config/useSettingsStore'
import { checkHealth } from './healthCheck'
import type { ConnectionState } from './types'

export async function resolveConnection(): Promise<ConnectionState> {
    const { role, localUrl } = useSettingsStore.getState()
    if (role === null) return { mode: 'offline', apiUrl: null }

    if (role !== 'cloud' && localUrl) {
        const local = await checkHealth(localUrl)
        if (local) {
            if (role === 'client' && local.server?.cloudUrl !== undefined) {
                useSettingsStore.getState().setCloudUrl(local.server.cloudUrl)
            }
            return { mode: 'local', apiUrl: localUrl, server: local.server }
        }
    }

    const { cloudUrl } = useSettingsStore.getState()
    if (cloudUrl) {
        const cloud = await checkHealth(cloudUrl)
        if (cloud) return { mode: 'cloud', apiUrl: cloudUrl, server: cloud.server }
    }

    return { mode: 'offline', apiUrl: null }
}