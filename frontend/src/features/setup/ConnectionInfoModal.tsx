import { useState } from 'react'
import { Alert, Button, Descriptions, Input, Modal, Space, Tag } from 'antd'
import useApp from 'antd/es/app/useApp'
import { useSettingsStore } from '../../core/config/useSettingsStore'
import { useConnectionStore } from '../../core/connectivity/useConnectionStore'
import { discoverServer, rediscoverKnown, rememberServer } from '../../core/connectivity/discovery'

interface Props {
    open: boolean
    onClose: () => void
}

const MODE_LABEL = { checking: 'Comprobando', local: 'Servidor local', cloud: 'Nube', offline: 'Sin conexión' } as const

export function ConnectionInfoModal({ open, onClose }: Props) {
    const { message } = useApp()
    const { role, localUrl, cloudUrl, serverId, setLocalUrl } = useSettingsStore()
    const mode = useConnectionStore((s) => s.mode)
    const [subnet, setSubnet] = useState('')
    const [searching, setSearching] = useState(false)

    const search = async () => {
        setSearching(true)
        try {
            const found =
                (serverId ? await rediscoverKnown(serverId) : null) ??
                (await discoverServer({ subnetPrefix: subnet.trim() || undefined }))
            if (!found) {
                void message.warning('No se encontró el servidor. Puedes indicar tu red (ej. 192.168.1) y reintentar.')
                return
            }
            setLocalUrl(found.apiUrl)
            rememberServer(found.apiUrl)
            void useConnectionStore.getState().refresh()
            void message.success(`Servidor encontrado: ${found.apiUrl}`)
        } finally {
            setSearching(false)
        }
    }

    return (
        <Modal title="Conexión" open={open} onCancel={onClose} footer={null} width={640}>
            <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="Este dispositivo">
                    {role === 'server' ? 'Servidor local' : role === 'client' ? 'Cliente' : 'Solo nube'}
                </Descriptions.Item>
                <Descriptions.Item label="Conectado ahora a">
                    <Tag color={mode === 'offline' ? 'red' : 'green'}>{MODE_LABEL[mode]}</Tag>
                </Descriptions.Item>
                {role !== 'cloud' && (
                    <Descriptions.Item label="Servidor local">{localUrl ?? '—'}</Descriptions.Item>
                )}
                <Descriptions.Item label="Nube">{cloudUrl ?? 'Sin nube configurada'}</Descriptions.Item>
                <Descriptions.Item label="Esta página se abrió desde">{window.location.origin}</Descriptions.Item>
            </Descriptions>

            {role === 'client' && (
                <div style={{ marginTop: 16 }}>
                    <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 12 }}
                        title="Si el servidor cambió de dirección, búscalo de nuevo. Solo funciona estando en la misma red que él."
                    />
                    <Space.Compact style={{ width: '100%' }}>
                        <Input placeholder="Opcional: tu red, ej. 192.168.1" value={subnet}
                            onChange={(e) => setSubnet(e.target.value)} />
                        <Button type="primary" loading={searching} onClick={() => void search()}>
                            Buscar servidor de nuevo
                        </Button>
                    </Space.Compact>
                </div>
            )}
        </Modal>
    )
}