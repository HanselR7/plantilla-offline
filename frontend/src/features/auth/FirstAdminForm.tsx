import { useState } from 'react'
import { Alert, Button, Card, Form, Input, Typography } from 'antd'
import { setupAdmin } from '../../core/auth/authApi'
import { normalizeCloudUrl } from '../../core/config/urlUtils'

interface Props {
    apiUrl: string
    tokenRequired: boolean
    onConnected: () => void
}

interface Values {
    username: string
    password: string
    confirm: string
    setupToken?: string
}

interface CloudValues {
    cloudUrl: string
    username: string
    password: string
}

export function FirstAdminForm({ apiUrl, tokenRequired, onConnected }: Props) {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [mode, setMode] = useState<'create' | 'cloud'>('create')

    const fail = (e: unknown) =>
        setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)

    const onFinish = async (v: Values) => {
        setLoading(true)
        setError(null)
        try {
            await setupAdmin(apiUrl, v.username, v.password, v.setupToken)
        } catch (e) {
            fail(e)
        } finally {
            setLoading(false)
        }
    }

    const connectCloud = async (v: CloudValues) => {
        setLoading(true)
        setError(null)
        try {
            const res = await fetch(`${apiUrl}/cloud/connect-initial`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...v, cloudUrl: normalizeCloudUrl(v.cloudUrl) }),
            })
            if (!res.ok) {
                throw new Error((await res.text()) || `Error ${res.status}`)
            }
            onConnected()
        } catch (e) {
            fail(e)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="login-page">
            <Card>
                <Typography.Title level={3} style={{ marginTop: 0 }}>Configuración inicial</Typography.Title>
                {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}

                {mode === 'cloud' ? (
                    <>
                        <Typography.Paragraph type="secondary">
                            Usa un administrador de tu nube. Su clave se usa una sola vez y no se guarda.
                            Los usuarios y datos de la nube se descargarán a este equipo.
                        </Typography.Paragraph>
                        <Form layout="vertical" onFinish={(v) => void connectCloud(v)}>
                            <Form.Item name="cloudUrl" label="URL de la API en la nube" rules={[{ required: true }]}>
                                <Input placeholder="https://mi-api.run.app/plantilla-api/api" />
                            </Form.Item>
                            <Form.Item name="username" label="Usuario administrador de la nube" rules={[{ required: true }]}>
                                <Input autoComplete="off" />
                            </Form.Item>
                            <Form.Item name="password" label="Clave de la nube" rules={[{ required: true }]}>
                                <Input.Password autoComplete="off" />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" block loading={loading}>Conectar</Button>
                            <Button type="link" onClick={() => setMode('create')} style={{ paddingLeft: 0 }}>
                                Mejor crear un administrador aquí
                            </Button>
                        </Form>
                    </>
                ) : (
                    <>
                        <Typography.Paragraph type="secondary">
                            Crea la cuenta de administrador. Podrás agregar más usuarios después.
                        </Typography.Paragraph>
                        <Form layout="vertical" onFinish={(v) => void onFinish(v)}>
                            {tokenRequired && (
                                <Form.Item name="setupToken" label="Código de configuración"
                                    rules={[{ required: true, message: 'Escribe el código de configuración' }]}>
                                    <Input autoComplete="off" />
                                </Form.Item>
                            )}
                            <Form.Item name="username" label="Usuario administrador"
                                extra="3 a 64 caracteres: letras, números, punto, guion o guion bajo"
                                rules={[{ required: true, pattern: /^[A-Za-z0-9._-]{3,64}$/, message: 'Usuario no válido' }]}>
                                <Input autoComplete="username" />
                            </Form.Item>
                            <Form.Item name="password" label="Contraseña"
                                rules={[{ required: true, min: 8, max: 128, message: 'Entre 8 y 128 caracteres' }]}>
                                <Input.Password autoComplete="new-password" />
                            </Form.Item>
                            <Form.Item name="confirm" label="Repite la contraseña" dependencies={['password']}
                                rules={[
                                    { required: true, message: 'Repite la contraseña' },
                                    ({ getFieldValue }) => ({
                                        validator: (_, value: string) =>
                                            !value || getFieldValue('password') === value
                                                ? Promise.resolve()
                                                : Promise.reject(new Error('No coinciden')),
                                    }),
                                ]}>
                                <Input.Password autoComplete="new-password" />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" block loading={loading}>Crear administrador</Button>
                            <Button type="link" onClick={() => setMode('cloud')} style={{ paddingLeft: 0 }}>
                                Ya tengo una nube con usuarios
                            </Button>
                        </Form>
                    </>
                )}
            </Card>
        </div>
    )
}