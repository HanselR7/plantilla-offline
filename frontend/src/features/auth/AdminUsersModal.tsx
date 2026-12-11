import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Form, Input, Modal, Select, Space, Table, Tag, message } from 'antd'
import {
    createUser, listUsers, resetUserPassword, setUserDisabled, setUserRole,
} from '../../core/auth/authApi'
import type { UserSummary } from '../../core/auth/authApi'
import { useCurrentSession } from '../../core/auth/useCurrentSession'

interface Props {
    apiUrl: string
    open: boolean
    onClose: () => void
}

interface NewUser {
    username: string
    password: string
    role: 'ADMIN' | 'USER'
}

export function AdminUsersModal({ apiUrl, open, onClose }: Props) {
    const me = useCurrentSession()?.session.user.id
    const [users, setUsers] = useState<UserSummary[]>([])
    const [error, setError] = useState<string | null>(null)
    const [resetTarget, setResetTarget] = useState<UserSummary | null>(null)
    const [creating, setCreating] = useState(false)
    const [saving, setSaving] = useState(false)
    const [pwdForm] = Form.useForm<{ newPassword: string }>()
    const [newForm] = Form.useForm<NewUser>()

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

    const run = async (action: () => Promise<void>, ok: string) => {
        setSaving(true)
        try {
            await action()
            void message.success(ok)
            await load()
            return true
        } catch (e) {
            void message.error((e as Error).message)
            return false
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <Modal
                title="Usuarios"
                open={open}
                onCancel={onClose}
                footer={<Button type="primary" onClick={() => setCreating(true)}>Nuevo usuario</Button>}
                width={640}
            >
                {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
                <Table<UserSummary>
                    rowKey="id"
                    dataSource={users}
                    pagination={false}
                    scroll={{ x: true }}
                    columns={[
                        {
                            title: 'Usuario',
                            dataIndex: 'username',
                            render: (name: string, u) => (
                                <>{name} {u.disabled && <Tag>Deshabilitado</Tag>}</>
                            ),
                        },
                        {
                            title: 'Rol',
                            dataIndex: 'role',
                            render: (role: 'ADMIN' | 'USER', u) => (
                                <Select
                                    value={role}
                                    size="small"
                                    style={{ width: 120 }}
                                    disabled={saving || u.id === me}
                                    options={[{ value: 'USER', label: 'Usuario' }, { value: 'ADMIN', label: 'Administrador' }]}
                                    onChange={(r) => void run(() => setUserRole(apiUrl, u.id, r), 'Rol actualizado')}
                                />
                            ),
                        },
                        {
                            title: '',
                            render: (_, u) => (
                                <Space>
                                    <Button size="small" onClick={() => setResetTarget(u)}>Restablecer clave</Button>
                                    <Button
                                        size="small"
                                        danger={!u.disabled}
                                        disabled={saving || u.id === me}
                                        onClick={() => void run(
                                            () => setUserDisabled(apiUrl, u.id, !u.disabled),
                                            u.disabled ? 'Usuario habilitado' : 'Usuario deshabilitado',
                                        )}
                                    >
                                        {u.disabled ? 'Habilitar' : 'Deshabilitar'}
                                    </Button>
                                </Space>
                            ),
                        },
                    ]}
                />
            </Modal>

            <Modal
                title={`Nueva contraseña para ${resetTarget?.username ?? ''}`}
                open={resetTarget !== null}
                onCancel={() => setResetTarget(null)}
                onOk={() => pwdForm.validateFields().then(async (v) => {
                    if (resetTarget && await run(() => resetUserPassword(apiUrl, resetTarget.username, v.newPassword), 'Contraseña restablecida')) {
                        pwdForm.resetFields()
                        setResetTarget(null)
                    }
                })}
                confirmLoading={saving}
                okText="Restablecer"
                cancelText="Cancelar"
                destroyOnHidden
            >
                <Form form={pwdForm} layout="vertical">
                    <Form.Item name="newPassword" label="Contraseña nueva"
                        rules={[{ required: true, min: 8, max: 128, message: 'Entre 8 y 128 caracteres' }]}>
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                title="Nuevo usuario"
                open={creating}
                onCancel={() => setCreating(false)}
                onOk={() => newForm.validateFields().then(async (v) => {
                    if (await run(() => createUser(apiUrl, v.username, v.password, v.role), 'Usuario creado')) {
                        newForm.resetFields()
                        setCreating(false)
                    }
                })}
                confirmLoading={saving}
                okText="Crear"
                cancelText="Cancelar"
                destroyOnHidden
            >
                <Form form={newForm} layout="vertical" initialValues={{ role: 'USER' }}>
                    <Form.Item name="username" label="Usuario"
                        extra="3 a 64 caracteres: letras, números, punto, guion o guion bajo"
                        rules={[{ required: true, pattern: /^[A-Za-z0-9._-]{3,64}$/, message: 'Usuario no válido' }]}>
                        <Input autoComplete="off" />
                    </Form.Item>
                    <Form.Item name="password" label="Contraseña"
                        rules={[{ required: true, min: 8, max: 128, message: 'Entre 8 y 128 caracteres' }]}>
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>
                    <Form.Item name="role" label="Rol">
                        <Select options={[{ value: 'USER', label: 'Usuario' }, { value: 'ADMIN', label: 'Administrador' }]} />
                    </Form.Item>
                </Form>
            </Modal>
        </>
    )
}