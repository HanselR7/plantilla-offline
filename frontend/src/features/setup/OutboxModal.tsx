import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Modal, Popconfirm, Space, Table, Tag } from 'antd'
import useApp from 'antd/es/app/useApp'
import { discardOutbox, listOutbox, retryAllOutbox, retryOutbox } from '../../core/sync/outboxApi'
import type { OutboxItem } from '../../core/sync/outboxApi'

interface Props {
    apiUrl: string
    open: boolean
    onClose: () => void
    onReconnect: () => void
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

function status(i: OutboxItem) {
    if (i.failedAt) return <Tag color="red">Fallida</Tag>
    if (i.attempts > 0) return <Tag color="orange">Reintentando</Tag>
    return <Tag>Pendiente</Tag>
}

export function OutboxModal({ apiUrl, open, onClose, onReconnect }: Props) {
    const { message } = useApp()
    const [rows, setRows] = useState<OutboxItem[]>([])
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    const load = useCallback(async () => {
        setError(null)
        try {
            setRows(await listOutbox(apiUrl))
        } catch (e) {
            setError(e instanceof TypeError ? 'No hay conexión con el servidor' : (e as Error).message)
        }
    }, [apiUrl])

    useEffect(() => {
        if (!open) return
        const t = setTimeout(() => void load(), 0)
        const timer = setInterval(() => void load(), 10000)
        return () => { clearTimeout(t); clearInterval(timer) }
    }, [open, load])

    const run = async (action: () => Promise<void>, ok: string) => {
        setBusy(true)
        try {
            await action()
            void message.success(ok)
            await load()
        } catch (e) {
            void message.error((e as Error).message)
        } finally {
            setBusy(false)
        }
    }

    const needsReconnect = rows.some((i) => /HTTP 40[13]/.test(i.lastError ?? ''))

    return (
        <Modal
            title="Cola de envío a la nube"
            open={open}
            onCancel={onClose}
            width={900}
            footer={
                <Button type="primary" disabled={busy || rows.length === 0}
                    onClick={() => void run(() => retryAllOutbox(apiUrl), 'Se reintentará todo')}>
                    Reintentar todas
                </Button>
            }
        >
            <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                title="Aquí están los cambios de este equipo que aún no llegaron a la nube. «Descartar» los borra de la cola: ese cambio no se subirá nunca."
            />
            {needsReconnect && (
                <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="La nube no reconoce a este equipo (pudo haber sido revocado). Mientras no se reconecte, nada de lo pendiente se subirá."
                    action={
                        <Button size="small" type="primary" onClick={() => { onClose(); onReconnect() }}>
                            Reconectar con la nube
                        </Button>
                    }
                />
            )}
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Table<OutboxItem>
                rowKey="id"
                dataSource={rows}
                pagination={false}
                scroll={{ x: true }}
                locale={{ emptyText: 'Todo está sincronizado' }}
                columns={[
                    { title: 'Estado', render: (_, i) => status(i) },
                    { title: 'Tipo', dataIndex: 'type' },
                    { title: 'Operación', dataIndex: 'operation' },
                    { title: 'Intentos', dataIndex: 'attempts' },
                    { title: 'Próximo intento', dataIndex: 'nextAttemptAt', render: fmt },
                    { title: 'Último error', dataIndex: 'lastError', render: (e: string | null) => e ?? '—', ellipsis: true },
                    {
                        title: '',
                        render: (_, i) => (
                            <Space>
                                <Button size="small" disabled={busy}
                                    onClick={() => void run(() => retryOutbox(apiUrl, i.id), 'Se reintentará')}>
                                    Reintentar
                                </Button>
                                <Popconfirm
                                    title="¿Descartar este cambio?"
                                    description="No se subirá a la nube."
                                    okText="Descartar"
                                    cancelText="Cancelar"
                                    okButtonProps={{ danger: true }}
                                    onConfirm={() => void run(() => discardOutbox(apiUrl, i.id), 'Descartado')}
                                >
                                    <Button size="small" danger disabled={busy}>Descartar</Button>
                                </Popconfirm>
                            </Space>
                        ),
                    },
                ]}
            />
        </Modal>
    )
}