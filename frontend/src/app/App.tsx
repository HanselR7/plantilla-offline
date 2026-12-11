import { useEffect } from 'react'
import { Button, Layout, Popconfirm, Typography } from 'antd'
import { LogoutOutlined, SettingOutlined } from '@ant-design/icons'
import { logout } from '../core/auth/authApi'
import { useCurrentSession } from '../core/auth/useCurrentSession'
import { useSettingsStore } from '../core/config/useSettingsStore'
import { useConnectionStore } from '../core/connectivity/useConnectionStore'
import { useOfflineSync } from '../core/offline/useOfflineSync'
import { LoginPage } from '../features/auth/LoginPage'
import { NotasPage } from '../features/notas/NotasPage'
import { PairDevicePanel } from '../features/setup/PairDevicePanel'
import { SetupWizard } from '../features/setup/SetupWizard'
import { ConnectionBadge } from '../shared/components/ConnectionBadge'
import { PendingBadge } from '../shared/components/PendingBadge'
import { useState } from 'react'  // agrega useState al import de react existente
import { KeyOutlined, TeamOutlined } from '@ant-design/icons'  // junto a los iconos existentes
import { ChangePasswordModal } from '../features/auth/ChangePasswordModal'
import { AdminUsersModal } from '../features/auth/AdminUsersModal'

const { Header, Content } = Layout

export default function App() {
    const start = useConnectionStore((s) => s.start)
    const role = useSettingsStore((s) => s.role)
    const reset = useSettingsStore((s) => s.reset)
    const current = useCurrentSession()
    const [pwdOpen, setPwdOpen] = useState(false)
    const [usersOpen, setUsersOpen] = useState(false)

    useEffect(() => start(), [start])
    useOfflineSync()

    if (!role) {
        return (
            <Layout style={{ minHeight: '100vh' }}>
                <Content style={{ padding: 24 }}>
                    <SetupWizard />
                </Content>
            </Layout>
        )
    }

    if (!current) {
        return (
            <Layout style={{ minHeight: '100vh' }}>
                <Content style={{ padding: 24 }}>
                    <LoginPage />
                </Content>
            </Layout>
        )
    }

    return (
        <Layout style={{ minHeight: '100vh' }}>
            <Header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography.Text style={{ color: '#fff', fontSize: 18 }}>Plantilla Offline</Typography.Text>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <PendingBadge />
                    <ConnectionBadge />
                    {role === 'server' && current.session.user.role === 'ADMIN' && <PairDevicePanel />}
                    <Typography.Text style={{ color: '#fff' }}>{current.session.user.username}</Typography.Text>
                    <Typography.Text style={{ color: '#fff' }}>{current.session.user.role}</Typography.Text>
                    {current.session.user.role === 'ADMIN' && (
                        <Button type="text" title="Usuarios" icon={<TeamOutlined style={{ color: '#fff' }} />}
                            onClick={() => setUsersOpen(true)} />
                    )}
                    <Button type="text" title="Cambiar contraseña" icon={<KeyOutlined style={{ color: '#fff' }} />}
                        onClick={() => setPwdOpen(true)} />
                    <Button
                        type="text"
                        title="Cerrar sesión"
                        icon={<LogoutOutlined style={{ color: '#fff' }} />}
                        onClick={() => void logout(current.apiUrl)}
                    />
                    <Popconfirm
                        title="¿Volver a configurar este dispositivo?"
                        description="Los cambios pendientes de envío se conservan."
                        onConfirm={reset}
                    >
                        <Button type="text" icon={<SettingOutlined style={{ color: '#fff' }} />} />
                    </Popconfirm>
                </div>
            </Header>
            <Content style={{ padding: 24 }}>
                <NotasPage />
            </Content>
            <ChangePasswordModal apiUrl={current.apiUrl} open={pwdOpen} onClose={() => setPwdOpen(false)} />
            <AdminUsersModal apiUrl={current.apiUrl} open={usersOpen} onClose={() => setUsersOpen(false)} />
        </Layout>
    )
}