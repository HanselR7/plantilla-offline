import { useState } from 'react'
import { Alert, Form, Input, Modal, message } from 'antd'
import { changePassword } from '../../core/auth/authApi'

interface Props {
    apiUrl: string
    open: boolean
    onClose: () => void
}

interface Values {
    currentPassword: string
    newPassword: string
    confirm: string
}

export function ChangePasswordModal({ apiUrl, open, onClose }: Props) {
    const [form] = Form.useForm<Values>()
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const submit = async (v: Values) => {
        setLoading(true)
        setError(null)
        try {
            await changePassword(apiUrl, v.currentPassword, v.newPassword)
            void message.success('Contraseña actualizada. Las demás sesiones se cerraron.')
            form.resetFields()
            onClose()
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <Modal
            title="Cambiar contraseña"
            open={open}
            onCancel={onClose}
            onOk={() => form.validateFields().then(submit)}
            confirmLoading={loading}
            okText="Cambiar"
            cancelText="Cancelar"
            destroyOnHidden
        >
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Form form={form} layout="vertical">
                <Form.Item name="currentPassword" label="Contraseña actual" rules={[{ required: true, message: 'Obligatoria' }]}>
                    <Input.Password autoComplete="current-password" />
                </Form.Item>
                <Form.Item
                    name="newPassword"
                    label="Contraseña nueva"
                    rules={[{ required: true, min: 8, max: 128, message: 'Entre 8 y 128 caracteres' }]}
                >
                    <Input.Password autoComplete="new-password" />
                </Form.Item>
                <Form.Item
                    name="confirm"
                    label="Repite la nueva"
                    dependencies={['newPassword']}
                    rules={[
                        { required: true, message: 'Repite la contraseña' },
                        ({ getFieldValue }) => ({
                            validator: (_, value: string) =>
                                !value || getFieldValue('newPassword') === value
                                    ? Promise.resolve()
                                    : Promise.reject(new Error('No coinciden')),
                        }),
                    ]}
                >
                    <Input.Password autoComplete="new-password" />
                </Form.Item>
            </Form>
        </Modal>
    )
}