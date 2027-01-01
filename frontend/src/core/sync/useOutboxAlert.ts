import { useEffect, useState } from 'react'
import { listOutbox } from './outboxApi'

export type OutboxAlert = 'none' | 'warn' | 'error'

/** Consulta la cola de envío cada 30 s. Solo actúa si `enabled` (admin de un servidor local). */
export function useOutboxAlert(apiUrl: string | null, enabled: boolean): OutboxAlert {
    const [level, setLevel] = useState<OutboxAlert>('none')

    useEffect(() => {
        if (!enabled || !apiUrl) return
        let cancelled = false

        const check = async () => {
            try {
                const rows = await listOutbox(apiUrl)
                if (cancelled) return
                const bad = rows.some((i) => i.failedAt || /HTTP 40[13]/.test(i.lastError ?? ''))
                setLevel(bad ? 'error' : rows.some((i) => i.attempts > 0) ? 'warn' : 'none')
            } catch {
                // sin conexión con el servidor: se conserva el último estado
            }
        }

        const first = setTimeout(() => void check(), 0)
        const timer = setInterval(() => void check(), 30000)
        return () => {
            cancelled = true
            clearTimeout(first)
            clearInterval(timer)
        }
    }, [apiUrl, enabled])

    return enabled ? level : 'none'
}