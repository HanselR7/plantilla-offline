import { useState } from 'react'
import { Alert, Form, Input, Modal } from 'antd'
import useApp from 'antd/es/app/useApp'
import { authFetch } from '../../core/auth/authFetch'
import { useConnectionStore } from '../../core/connectivity/useConnectionStore'
import { useSettingsStore } from '../../core/config/useSettingsStore'
import { normalizeCloudUrl } from '../../core/config/urlUtils'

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
    const { message } = useApp()
    const [form] = Form.useForm<Values>()
    const [loading, setLoading] = useState(false)
    const initialUrl = useSettingsStore.getState().cloudUrl ?? undefined

    const submit = async (v: Values) => {
        setLoading(true)
        try {
            const apiUrl = useConnectionStore.getState().apiUrl
            const res = await authFetch(`${apiUrl}/cloud/connect`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cloudUrl: normalizeCloudUrl(v.cloudUrl),
                    username: v.username,
                    password: v.password,
                    replace: false,
                }),
            })
            if (!res.ok) {
                throw new Error((await res.text()) || `Error ${res.status}`)
            }
            void message.success('Conectado. Los datos de la nube se descargarán en unos segundos.')
            void useConnectionStore.getState().refresh()
            form.resetFields()
            onClose()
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
            <Form form={form} layout="vertical" onFinish={submit} initialValues={{ cloudUrl: initialUrl }}>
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