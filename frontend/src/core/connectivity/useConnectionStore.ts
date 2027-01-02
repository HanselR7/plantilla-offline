import { create } from 'zustand'
import { appConfig } from '../config/appConfig'
import { resolveConnection } from './connectionManager'
import type { ConnectionState } from './types'
import { useSettingsStore } from '../config/useSettingsStore'

interface ConnectionStore extends ConnectionState {
    refresh: () => Promise<void>
    /** Arranca el chequeo periódico. Devuelve la función para detenerlo. */
    start: () => () => void
}

export const useConnectionStore = create<ConnectionStore>((set, get) => ({
    mode: 'checking',
    apiUrl: null,

    refresh: async () => {
        set(await resolveConnection())
    },

    start: () => {
        let stopped = false
        let timer: ReturnType<typeof setTimeout>

        const loop = async () => {
            await get().refresh()
            if (stopped) return
            const { mode } = get()
            const { role } = useSettingsStore.getState()
            const calm = mode === 'local' || (mode === 'cloud' && role === 'cloud')
            timer = setTimeout(() => void loop(), calm ? appConfig.checkIntervalMs : appConfig.checkIntervalFastMs)
        }

        const first = setTimeout(() => void loop(), 0)
        const onNetworkChange = () => {
            clearTimeout(timer)
            void loop()
        }
        window.addEventListener('online', onNetworkChange)
        window.addEventListener('offline', onNetworkChange)
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') onNetworkChange()
        })
        return () => {
            stopped = true
            clearTimeout(first)
            clearTimeout(timer)
            window.removeEventListener('online', onNetworkChange)
            window.removeEventListener('offline', onNetworkChange)
        }
    },
}))