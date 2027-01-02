import { useEffect, useState } from 'react'
import { Badge, Button, Layout, Popconfirm, Typography } from 'antd'
import { ApartmentOutlined, ApiOutlined, CloudUploadOutlined, KeyOutlined, LogoutOutlined, SettingOutlined, TeamOutlined, WarningOutlined } from '@ant-design/icons'
import { logout } from '../core/auth/authApi'
import { useCurrentSession } from '../core/auth/useCurrentSession'
import { useSettingsStore } from '../core/config/useSettingsStore'
import { useConnectionStore } from '../core/connectivity/useConnectionStore'
import { useOfflineSync } from '../core/offline/useOfflineSync'
import { LoginPage } from '../features/auth/LoginPage'
import { NotasPage } from '../features/notas/NotasPage'
import { PairDevicePanel } from '../features/setup/PairDevicePanel'
import { SetupWizard } from '../features/setup/SetupWizard'
import { ConnectCloudModal } from '../features/setup/ConnectCloudModal'
import { ConnectionBadge } from '../shared/components/ConnectionBadge'
import { PendingBadge } from '../shared/components/PendingBadge'
import { ChangePasswordModal } from '../features/auth/ChangePasswordModal'
import { AdminUsersModal } from '../features/auth/AdminUsersModal'
import { SyncClientsModal } from '../features/setup/SyncClientsModal'
import { OutboxModal } from '../features/setup/OutboxModal'
import { useOutboxAlert } from '../core/sync/useOutboxAlert'
import { ConnectionInfoModal } from '../features/setup/ConnectionInfoModal'

const { Header, Content } = Layout

export default function App() {
    const start = useConnectionStore((s) => s.start)
    const role = useSettingsStore((s) => s.role)
    const reset = useSettingsStore((s) => s.reset)
    const cloudUrlOfServer = useConnectionStore((s) => s.server?.cloudUrl)
    const current = useCurrentSession()
    const [pwdOpen, setPwdOpen] = useState(false)
    const [usersOpen, setUsersOpen] = useState(false)
    const [cloudOpen, setCloudOpen] = useState(false)
    const [clientsOpen, setClientsOpen] = useState(false)
    const serverMode = useConnectionStore((s) => s.server?.mode)
    const isCloudServer = serverMode?.toUpperCase() === 'CLOUD'
    const [outboxOpen, setOutboxOpen] = useState(false)
    const [connOpen, setConnOpen] = useState(false)

    const isAdmin = current?.session.user.role === 'ADMIN'


    useEffect(() => start(), [start])
    useOfflineSync()

    const connectionMode = useConnectionStore((s) => s.mode)
    const canLinkCloud = role === 'server' && isAdmin && connectionMode === 'local' && !isCloudServer
    const outboxAlert = useOutboxAlert(current?.apiUrl ?? null, canLinkCloud)

    useEffect(() => {
        if (canLinkCloud && cloudUrlOfServer === null) {
            const t = setTimeout(() => setCloudOpen(true), 0)
            return () => clearTimeout(t)
        }
    }, [canLinkCloud, cloudUrlOfServer])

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
                    {role === 'server' && isAdmin && <PairDevicePanel />}
                    {canLinkCloud && (
                        <Button type="text" title="Conectar con la nube"
                            icon={<CloudUploadOutlined style={{ color: '#fff' }} />}
                            onClick={() => setCloudOpen(true)} />
                    )}
                    {canLinkCloud && (
                        <Badge dot={outboxAlert !== 'none'} color={outboxAlert === 'error' ? 'red' : 'orange'} offset={[-6, 6]}>
                            <Button type="text" title="Cola de envío a la nube"
                                icon={<WarningOutlined style={{ color: '#fff' }} />}
                                onClick={() => setOutboxOpen(true)} />
                        </Badge>
                    )}
                    <Typography.Text style={{ color: '#fff' }}>{current.session.user.username}</Typography.Text>
                    <Typography.Text style={{ color: '#fff' }}>{current.session.user.role}</Typography.Text>
                    {isAdmin && (
                        <Button type="text" title="Usuarios" icon={<TeamOutlined style={{ color: '#fff' }} />}
                            onClick={() => setUsersOpen(true)} />
                    )}
                    {isAdmin && isCloudServer && (
                        <Button type="text" title="Equipos registrados" icon={<ApartmentOutlined style={{ color: '#fff' }} />}
                            onClick={() => setClientsOpen(true)} />
                    )}
                    <Button type="text" title="Conexión" icon={<ApiOutlined style={{ color: '#fff' }} />}
                        onClick={() => setConnOpen(true)} />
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
            <ConnectCloudModal open={cloudOpen} onClose={() => setCloudOpen(false)} />
            <SyncClientsModal apiUrl={current.apiUrl} open={clientsOpen} onClose={() => setClientsOpen(false)} />
            <OutboxModal apiUrl={current.apiUrl} open={outboxOpen} onClose={() => setOutboxOpen(false)} onReconnect={() => setCloudOpen(true)} />
            <ConnectionInfoModal open={connOpen} onClose={() => setConnOpen(false)} />
        </Layout>
    )
}