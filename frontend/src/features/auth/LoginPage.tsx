import { useEffect, useState } from 'react'
import { Alert, Button, Card, Form, Input, Space, Typography } from 'antd'
import { useConnectionStore } from '../../core/connectivity/useConnectionStore'
import { fetchSetupStatus, login } from '../../core/auth/authApi'
import type { SetupStatus } from '../../core/auth/authApi'
import { clearPendingLogin, peekPendingLogin } from '../../core/auth/pendingLogin'
import { FirstAdminForm } from './FirstAdminForm'
import './LoginPage.scss'

interface Values {
    username: string
    password: string
}

const TARGET = {
    checking: 'Comprobando conexión…',
    local: 'Iniciando sesión en el servidor local',
    cloud: 'Iniciando sesión en la nube',
    offline: '',
} as const

export function LoginPage() {
    const apiUrl = useConnectionStore((s) => s.apiUrl)
    const mode = useConnectionStore((s) => s.mode)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [setup, setSetup] = useState<SetupStatus | null>(null)
    const waiting = Boolean(setup?.waitingForUsers)
    const usersReady = setup?.needsSetup === false
    const [slow, setSlow] = useState(false)
    const [skipWait, setSkipWait] = useState(false)

    useEffect(() => {
        if (!apiUrl) return
        let cancelled = false
        void fetchSetupStatus(apiUrl)
            .then((s) => { if (!cancelled) setSetup(s) })
            .catch(() => { /* sin conexión: se muestra el login normal */ })
        return () => { cancelled = true }
    }, [apiUrl])

    // Mientras bajan los usuarios de la nube, se sondea cada 3 s.
    useEffect(() => {
        if (!apiUrl || !waiting) return
        const timer = setInterval(() => {
            void fetchSetupStatus(apiUrl).then(setSetup).catch(() => undefined)
        }, 3000)
        return () => clearInterval(timer)
    }, [apiUrl, waiting])

    // Si la descarga de usuarios tarda más de 60 s, se avisa y se ofrecen salidas.
    useEffect(() => {
        if (!waiting) {
            const t = setTimeout(() => setSlow(false), 0)
            return () => clearTimeout(t)
        }
        const t = setTimeout(() => setSlow(true), 60000)
        return () => clearTimeout(t)
    }, [waiting])

    // Entrada automática con las credenciales de la nube que se escribieron en el asistente.
    // Pocos intentos y espaciados: los usuarios llegan por lotes y el login tiene límite de fallos.
    useEffect(() => {
        if (!apiUrl || !usersReady) return
        const creds = peekPendingLogin()
        if (!creds) return
        let stopped = false
        let tries = 0
        let timer: ReturnType<typeof setTimeout>
        const attempt = async () => {
            if (stopped) return
            try {
                await login(apiUrl, creds.username, creds.password)
                clearPendingLogin()
                return
            } catch {
                // puede que su usuario aún no haya bajado
            }
            if (++tries < 4) timer = setTimeout(() => void attempt(), 5000)
            else clearPendingLogin()
        }
        timer = setTimeout(() => void attempt(), 0)
        return () => {
            stopped = true
            clearTimeout(timer)
        }
    }, [apiUrl, usersReady])

    const onFinish = async (values: Values) => {
        if (!apiUrl) return
        setLoading(true)
        setError(null)
        try {
            await login(apiUrl, values.username, values.password)
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    if (apiUrl && waiting && !skipWait) {
        return (
            <div className="login-page">
                <Card>
                    <Typography.Title level={3} style={{ marginTop: 0 }}>Conectado a la nube</Typography.Title>
                    <Alert
                        type="info"
                        showIcon
                        title="Descargando los usuarios de la nube. En unos segundos entrarás con tu cuenta."
                    />
                    {slow && (
                        <Alert
                            style={{ marginTop: 16 }}
                            type="warning"
                            showIcon
                            title="Está tardando más de lo normal. Revisa que haya internet y que la nube responda. Si se reinstaló este equipo y ya tenía datos, también puede ayudar reintentar."
                            action={
                                <Space>
                                    <Button size="small" type="primary"
                                        onClick={() => {
                                            setSlow(false)
                                            void fetchSetupStatus(apiUrl).then(setSetup).catch(() => undefined)
                                        }}>
                                        Reintentar
                                    </Button>
                                    <Button size="small" onClick={() => setSkipWait(true)}>
                                        Usar otra cuenta
                                    </Button>
                                </Space>
                            }
                        />
                    )}
                </Card>
            </div>
        )
    }

    if (apiUrl && setup?.needsSetup) {
        return <FirstAdminForm apiUrl={apiUrl} tokenRequired={setup.tokenRequired} />
    }

    return (
        <div className="login-page">
            <Card>
                <Typography.Title level={3} style={{ marginTop: 0 }}>Iniciar sesión</Typography.Title>
                {mode === 'offline' ? (
                    <Alert
                        className="login-page__hint"
                        type="warning"
                        showIcon
                        title="Sin conexión: el primer inicio de sesión en este dispositivo necesita llegar al servidor."
                    />
                ) : (
                    <Typography.Paragraph type="secondary">{TARGET[mode]}</Typography.Paragraph>
                )}
                {error && <Alert className="login-page__hint" type="error" showIcon title={error} />}
                <Form layout="vertical" onFinish={(v) => void onFinish(v)}>
                    <Form.Item name="username" label="Usuario" rules={[{ required: true, message: 'Escribe tu usuario' }]}>
                        <Input autoComplete="username" />
                    </Form.Item>
                    <Form.Item name="password" label="Contraseña" rules={[{ required: true, message: 'Escribe tu contraseña' }]}>
                        <Input.Password autoComplete="current-password" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={loading} disabled={!apiUrl}>
                        Entrar
                    </Button>
                </Form>
            </Card>
        </div>
    )
}