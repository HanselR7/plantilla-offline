import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Modal, Popconfirm, Table, Tag } from 'antd'
import useApp from 'antd/es/app/useApp'
import { listSyncClients, revokeSyncClient } from '../../core/sync/syncClientsApi'
import type { SyncClientSummary } from '../../core/sync/syncClientsApi'

interface Props {
    apiUrl: string
    open: boolean
    onClose: () => void
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

export function SyncClientsModal({ apiUrl, open, onClose }: Props) {
    const { message } = useApp()
    const [rows, setRows] = useState<SyncClientSummary[]>([])
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    const load = useCallback(async () => {
        setError(null)
        try {
            setRows(await listSyncClients(apiUrl))
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        }
    }, [apiUrl])

    useEffect(() => {
        if (!open) return
        const t = setTimeout(() => void load(), 0)
        return () => clearTimeout(t)
    }, [open, load])

    const revoke = async (id: string) => {
        setBusy(true)
        try {
            await revokeSyncClient(apiUrl, id)
            void message.success('Equipo revocado')
            await load()
        } catch (e) {
            void message.error((e as Error).message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <Modal title="Equipos registrados" open={open} onCancel={onClose} footer={null} width={760}>
            <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                title="Un equipo revocado deja de sincronizar. Revoca los que ya no existan (formateados o reinstalados). Puede volver a conectarse más tarde con «Conectar con la nube»."
            />
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Table<SyncClientSummary>
                rowKey="id"
                dataSource={rows}
                pagination={false}
                scroll={{ x: true }}
                columns={[
                    {
                        title: 'Equipo',
                        dataIndex: 'name',
                        render: (name: string, c) => (
                            <>
                                {name} <Tag>{c.id.slice(0, 8)}</Tag>
                                {c.revokedAt && <Tag color="red">Revocado</Tag>}
                            </>
                        ),
                    },
                    { title: 'Registrado', dataIndex: 'createdAt', render: fmt },
                    { title: 'Última sincronización', dataIndex: 'lastSeenAt', render: fmt },
                    {
                        title: '',
                        render: (_, c) => (
                            <Popconfirm
                                title="¿Revocar este equipo?"
                                description="Dejará de poder sincronizar con la nube."
                                okText="Revocar"
                                cancelText="Cancelar"
                                okButtonProps={{ danger: true }}
                                onConfirm={() => void revoke(c.id)}
                            >
                                <Button size="small" danger disabled={busy || c.revokedAt !== null}>Revocar</Button>
                            </Popconfirm>
                        ),
                    },
                ]}
            />
        </Modal>
    )
}