import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Form, Input, Modal, Table, message } from 'antd'
import { listUsers, resetUserPassword } from '../../core/auth/authApi'
import type { UserSummary } from '../../core/auth/authApi'

interface Props {
    apiUrl: string
    open: boolean
    onClose: () => void
}

export function AdminUsersModal({ apiUrl, open, onClose }: Props) {
    const [users, setUsers] = useState<UserSummary[]>([])
    const [error, setError] = useState<string | null>(null)
    const [target, setTarget] = useState<UserSummary | null>(null)
    const [saving, setSaving] = useState(false)
    const [form] = Form.useForm<{ newPassword: string }>()

    const load = useCallback(async () => {
        setError(null)
        try {
            setUsers(await listUsers(apiUrl))
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        }
    }, [apiUrl])

    useEffect(() => {
        if (!open) return
        const t = setTimeout(() => void load(), 0)
        return () => clearTimeout(t)
    }, [open, load])

    const reset = async (v: { newPassword: string }) => {
        if (!target) return
        setSaving(true)
        try {
            await resetUserPassword(apiUrl, target.username, v.newPassword)
            void message.success(`Contraseña de ${target.username} restablecida`)
            form.resetFields()
            setTarget(null)
        } catch (e) {
            void message.error((e as Error).message)
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <Modal title="Usuarios" open={open} onCancel={onClose} footer={null}>
                {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
                <Table<UserSummary>
                    rowKey="id"
                    dataSource={users}
                    pagination={false}
                    columns={[
                        { title: 'Usuario', dataIndex: 'username' },
                        { title: 'Rol', dataIndex: 'role' },
                        {
                            title: '',
                            render: (_, u) => <Button onClick={() => setTarget(u)}>Restablecer clave</Button>,
                        },
                    ]}
                />
            </Modal>
            <Modal
                title={`Nueva contraseña para ${target?.username ?? ''}`}
                open={target !== null}
                onCancel={() => setTarget(null)}
                onOk={() => form.validateFields().then(reset)}
                confirmLoading={saving}
                okText="Restablecer"
                cancelText="Cancelar"
                destroyOnHidden
            >
                <Form form={form} layout="vertical">
                    <Form.Item
                        name="newPassword"
                        label="Contraseña nueva"
                        rules={[{ required: true, min: 8, max: 128, message: 'Entre 8 y 128 caracteres' }]}
                    >
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>
                </Form>
            </Modal>
        </>
    )
}