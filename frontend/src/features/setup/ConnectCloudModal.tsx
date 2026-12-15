import { useState } from 'react'
import { Alert, Form, Input, Modal } from 'antd'
import useApp from 'antd/es/app/useApp'
import { authFetch } from '../../core/auth/authFetch'
import { useConnectionStore } from '../../core/connectivity/useConnectionStore'
import { useSettingsStore } from '../../core/config/useSettingsStore'
import { normalizeCloudUrl } from '../../core/config/urlUtils'
import { logout } from '../../core/auth/authApi'

interface Props {
    open: boolean
    onClose: () => void
}

interface Values {
    cloudUrl: string
    username: string
    password: string
}

export function ConnectCloudModal({ open, onClose }: Props) {
    const { message, modal } = useApp()
    const [form] = Form.useForm<Values>()
    const [loading, setLoading] = useState(false)
    const initialUrl = useSettingsStore.getState().cloudUrl ?? undefined

    const submit = async (v: Values, replace = false) => {
        setLoading(true)
        const apiUrl = useConnectionStore.getState().apiUrl
        try {
            const res = await authFetch(`${apiUrl}/cloud/connect`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cloudUrl: normalizeCloudUrl(v.cloudUrl),
                    username: v.username,
                    password: v.password,
                    replace,
                }),
            })

            const text = res.ok ? '' : await res.text()
            if (res.status === 409 && text === 'LOCAL_USERS') {
                modal.confirm({
                    title: '¿Reemplazar los usuarios de este equipo?',
                    content:
                        'Este equipo ya tiene usuarios propios. Se borrarán y, en unos segundos, entrarás con las cuentas de la nube (incluida la del administrador que acabas de escribir).',
                    okText: 'Sí, reemplazar',
                    cancelText: 'Cancelar',
                    okButtonProps: { danger: true },
                    onOk: () => submit(v, true),
                })
                return
            }

            if (!res.ok) throw new Error((await res.text()) || `Error ${res.status}`)

            form.resetFields()
            onClose()
            if (replace) {
                void message.success('Conectado. Inicia sesión con tu cuenta de la nube en unos segundos.')
                void logout(apiUrl ?? '')
            } else {
                void message.success('Conectado. Los datos de la nube se descargarán en unos segundos.')
            }
            void useConnectionStore.getState().refresh()
        } catch (e) {
            void message.error((e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <Modal
            title="Conectar con la nube"
            open={open}
            onCancel={onClose}
            onOk={() => form.submit()}
            okText="Conectar"
            cancelText="Ahora no"
            confirmLoading={loading}
            destroyOnHidden
        >
            <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                title="Usa un administrador de la nube (no el de este equipo). Su clave se usa una sola vez y no se guarda. Este equipo recibirá los datos que ya existan en la nube."
            />
            <Form form={form} layout="vertical" onFinish={(v) => void submit(v)} initialValues={{ cloudUrl: initialUrl }}>
                <Form.Item name="cloudUrl" label="URL de la API en la nube" rules={[{ required: true }]}>
                    <Input placeholder="https://mi-api.run.app/plantilla-api/api" />
                </Form.Item>
                <Form.Item name="username" label="Usuario de la nube" rules={[{ required: true }]}>
                    <Input autoComplete="off" />
                </Form.Item>
                <Form.Item name="password" label="Clave de la nube" rules={[{ required: true }]}>
                    <Input.Password autoComplete="off" />
                </Form.Item>
            </Form>
        </Modal>
    )
}