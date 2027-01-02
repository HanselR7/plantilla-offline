import { useState } from 'react'
import { Alert, Button, Card, Form, Input, Typography } from 'antd'
import { setupAdmin } from '../../core/auth/authApi'

interface Props {
    apiUrl: string
    tokenRequired: boolean
}

interface Values {
    username: string
    password: string
    confirm: string
    setupToken?: string
}

export function FirstAdminForm({ apiUrl, tokenRequired }: Props) {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const onFinish = async (v: Values) => {
        setLoading(true)
        setError(null)
        try {
            await setupAdmin(apiUrl, v.username, v.password, v.setupToken)
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="login-page">
            <Card>
                <Typography.Title level={3} style={{ marginTop: 0 }}>Crear administrador</Typography.Title>
                <Typography.Paragraph type="secondary">
                    Crea la cuenta de administrador. Podrás agregar más usuarios después y conectar la nube
                    cuando quieras desde el icono de nube.
                </Typography.Paragraph>
                {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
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
                </Form>
            </Card>
        </div>
    )
}