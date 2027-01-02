import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type AppRole = 'server' | 'client' | 'cloud'

interface SettingsValues {
    role: AppRole | null
    localUrl: string | null
    cloudUrl: string | null
    deviceId: string | null
    deviceToken: string | null
    /** installationId del servidor local al que este cliente está ligado. */
    serverId: string | null
}

interface SettingsStore extends SettingsValues {
    configure: (
        values: Pick<SettingsValues, 'localUrl' | 'cloudUrl'> &
            Partial<Pick<SettingsValues, 'deviceId' | 'deviceToken'>> & { role: AppRole },
    ) => void
    setCloudUrl: (url: string | null) => void
    setLocalUrl: (url: string) => void
    setServerId: (id: string) => void
    reset: () => void
}

const empty: SettingsValues = {
    role: null,
    localUrl: null,
    cloudUrl: null,
    deviceId: null,
    deviceToken: null,
    serverId: null,
}

export const useSettingsStore = create<SettingsStore>()(
    persist(
        (set) => ({
            ...empty,
            configure: (values) => set({ ...values, serverId: null }),
            setCloudUrl: (url) => set((s) => (s.cloudUrl === url ? s : { cloudUrl: url })),
            setLocalUrl: (url) => set((s) => (s.localUrl === url ? s : { localUrl: url })),
            setServerId: (id) => set((s) => (s.serverId === id ? s : { serverId: id })),
            reset: () => set(empty),
        }),
        { name: 'plantilla.settings' },
    ),
)