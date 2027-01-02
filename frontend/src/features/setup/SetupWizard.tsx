import { useCallback, useState } from 'react'
import { Alert, Button, Card, Form, Input, Modal, Progress, Radio, Typography } from 'antd'
import useApp from 'antd/es/app/useApp'
import { useSettingsStore } from '../../core/config/useSettingsStore'
import type { AppRole } from '../../core/config/useSettingsStore'
import { appConfig } from '../../core/config/appConfig'
import { detectEmbeddedApiUrl, normalizeCloudUrl, normalizeLocalUrl } from '../../core/config/urlUtils'
import { useConnectionStore } from '../../core/connectivity/useConnectionStore'
import { discoverServer, rememberServer } from '../../core/connectivity/discovery'
import { fetchSetupStatus } from '../../core/auth/authApi'
import { setPendingLogin } from '../../core/auth/pendingLogin'
import { redeemPairingCode } from './pairingApi'
import { QrScanner } from './QrScanner'
import { parsePairingQr } from './pairingQr'
import './SetupWizard.scss'

interface FormValues {
    localUrl?: string
    cloudUrl?: string
    pairCode?: string
    hasCloud?: 'yes' | 'no'
    cloudUser?: string
    cloudPass?: string
}

const OPTIONS: { role: AppRole; title: string; text: string }[] = [
    {
        role: 'server',
        title: 'Servidor local',
        text: 'Este equipo tiene PostgreSQL y el backend, y atenderá a los demás dispositivos de la red.',
    },
    {
        role: 'client',
        title: 'Cliente',
        text: 'Este dispositivo se conecta a un servidor local que ya existe en la red.',
    },
    {
        role: 'cloud',
        title: 'Solo nube',
        text: 'Sin servidor local: este dispositivo trabaja directamente con la nube.',
    },
]

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value.trim())
const urlRule = {
    validator: (_: unknown, value: string | undefined) =>
        !value || isHttpUrl(value)
            ? Promise.resolve()
            : Promise.reject(new Error('Debe empezar con http:// o https://')),
}

export function SetupWizard() {
    const { message } = useApp()
    const configure = useSettingsStore((s) => s.configure)
    const [role, setRole] = useState<AppRole | null>(null)
    const [form] = Form.useForm<FormValues>()
    const hasCloud = Form.useWatch('hasCloud', form)
    const embeddedUrl = detectEmbeddedApiUrl()
    const [searching, setSearching] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [step, setStep] = useState('')
    const [progress, setProgress] = useState(0)
    const [subnet, setSubnet] = useState('')
    const [scanning, setScanning] = useState(false)

    const search = async () => {
        setSearching(true)
        setProgress(0)
        const found = await discoverServer({
            subnetPrefix: subnet.trim() || undefined,
            onStep: setStep,
            onProgress: (n) => setProgress(Math.round((n / 254) * 100)),
        })
        setSearching(false)
        if (found) {
            form.setFieldValue('localUrl', found.apiUrl)
            void message.success(`Servidor encontrado: ${found.health.server?.name ?? found.apiUrl}`)
        } else {
            void message.warning('No se encontró el servidor. Escribe su dirección o indica tu red.')
        }
    }

    /** Servidor local: si tiene nube, lo conecta aquí mismo y deja la sesión lista para entrar sola. */
    const connectServerCloud = async (localUrl: string, values: FormValues): Promise<string> => {
        const cloudUrl = normalizeCloudUrl(values.cloudUrl ?? '')
        const status = await fetchSetupStatus(localUrl)
        if (status.needsSetup) {
            const res = await fetch(`${localUrl}/cloud/connect-initial`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cloudUrl, username: values.cloudUser, password: values.cloudPass }),
            })
            if (!res.ok) throw new Error((await res.text()) || `Error ${res.status}`)
            setPendingLogin(values.cloudUser ?? '', values.cloudPass ?? '')
        }
        // Si el servidor ya tenía usuarios, solo se recuerda la URL y se va al login normal.
        return cloudUrl
    }

    const onFinish = async (values: FormValues) => {
        if (!role) return
        let cloudUrl = values.cloudUrl?.trim() ? normalizeCloudUrl(values.cloudUrl) : null
        let localUrl: string | null = null
        let deviceId: string | null = null
        let deviceToken: string | null = null

        if (role === 'server') {
            localUrl = embeddedUrl ?? appConfig.defaultLocalUrl
            cloudUrl = null
            if (values.hasCloud === 'yes') {
                setSubmitting(true)
                try {
                    cloudUrl = await connectServerCloud(localUrl, values)
                } catch (e) {
                    void message.error(
                        e instanceof TypeError ? 'No hay conexión con el servidor local' : (e as Error).message,
                    )
                    return
                } finally {
                    setSubmitting(false)
                }
            }
        }

        if (role === 'client') {
            localUrl = normalizeLocalUrl(values.localUrl ?? '')
            if (values.pairCode?.trim()) {
                try {
                    const paired = await redeemPairingCode(localUrl, values.pairCode, navigator.userAgent.slice(0, 60))
                    deviceId = paired.deviceId
                    deviceToken = paired.deviceToken
                    cloudUrl = cloudUrl ?? paired.cloudUrl
                } catch (e) {
                    void message.error((e as Error).message)
                    return
                }
            }
        }

        configure({ role, localUrl, cloudUrl, deviceId, deviceToken })
        if (localUrl) rememberServer(localUrl)
        void useConnectionStore.getState().refresh()
    }

    const onScan = useCallback((text: string) => {
        setScanning(false)
        const parsed = parsePairingQr(text)
        if (!parsed) {
            void message.error('Ese QR no es de este sistema')
            return
        }
        form.setFieldsValue({ localUrl: parsed.api, pairCode: parsed.code })
        void message.success('QR leído. Pulsa «Guardar y continuar».')
    }, [form, message])

    if (!role) {
        return (
            <div className="setup-wizard">
                <Typography.Title level={2}>Configuración inicial</Typography.Title>
                <Typography.Paragraph>¿Cómo se usará este dispositivo?</Typography.Paragraph>
                <div className="setup-wizard__options">
                    {OPTIONS.map((o) => (
                        <Card key={o.role} className="setup-wizard__option" onClick={() => setRole(o.role)}>
                            <Typography.Title level={4} style={{ marginTop: 0 }}>{o.title}</Typography.Title>
                            <Typography.Text>{o.text}</Typography.Text>
                        </Card>
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className="setup-wizard">
            <Typography.Title level={2}>{OPTIONS.find((o) => o.role === role)?.title}</Typography.Title>

            {role === 'cloud' && (
                <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="Sin servidor local, la app necesita internet para compartir datos entre dispositivos. Sin internet, los cambios se guardan en este dispositivo y se envían al reconectar."
                />
            )}
            {role === 'client' && (
                <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title={
                        embeddedUrl
                            ? 'Detectamos el servidor desde el que abriste esta app. Confirma la dirección o cámbiala.'
                            : 'Escribe la dirección del servidor, búscalo automáticamente o escanea su QR.'
                    }
                />
            )}

            <Form
                form={form}
                layout="vertical"
                onFinish={onFinish}
                initialValues={{ localUrl: embeddedUrl ?? undefined, hasCloud: 'no' }}
            >
                {role === 'server' && (
                    <>
                        <Form.Item name="hasCloud" label="¿Este equipo tiene una nube?">
                            <Radio.Group>
                                <Radio value="yes">Sí, ya tengo datos en la nube</Radio>
                                <Radio value="no">No, o lo haré más tarde</Radio>
                            </Radio.Group>
                        </Form.Item>
                        {hasCloud === 'yes' && (
                            <>
                                <Alert
                                    type="info"
                                    showIcon
                                    style={{ marginBottom: 16 }}
                                    title="Usa un administrador de tu nube. Su clave se usa solo ahora y no se guarda. Entrarás con esa misma cuenta."
                                />
                                <Form.Item
                                    name="cloudUrl"
                                    label="URL de la API en la nube"
                                    rules={[{ required: true, message: 'La URL de la nube es obligatoria' }, urlRule]}
                                >
                                    <Input placeholder="https://mi-api.run.app/plantilla-api/api" />
                                </Form.Item>
                                <Form.Item name="cloudUser" label="Usuario administrador de la nube"
                                    rules={[{ required: true, message: 'Escribe el usuario' }]}>
                                    <Input autoComplete="off" />
                                </Form.Item>
                                <Form.Item name="cloudPass" label="Clave de la nube"
                                    rules={[{ required: true, message: 'Escribe la clave' }]}>
                                    <Input.Password autoComplete="off" />
                                </Form.Item>
                            </>
                        )}
                    </>
                )}

                {role === 'client' && (
                    <div style={{ marginBottom: 16 }}>
                        <Button onClick={() => void search()} loading={searching}>
                            Buscar servidor automáticamente
                        </Button>
                        {searching && (
                            <div style={{ marginTop: 8 }}>
                                <Typography.Text type="secondary">{step}</Typography.Text>
                                {progress > 0 && <Progress percent={progress} size="small" />}
                            </div>
                        )}
                        <Input
                            style={{ marginTop: 8 }}
                            placeholder="Opcional: tu red, ej. 192.168.1 (para escanear)"
                            value={subnet}
                            onChange={(e) => setSubnet(e.target.value)}
                        />
                        <Button style={{ marginLeft: 8 }} onClick={() => setScanning(true)}>
                            Escanear QR
                        </Button>
                    </div>
                )}

                {role === 'client' && (
                    <Form.Item
                        name="localUrl"
                        label="Dirección del servidor local"
                        extra="Ejemplo: 192.168.1.45 (el puerto 8080 se agrega solo)"
                        rules={[{ required: true, message: 'Escribe la dirección del servidor' }]}
                    >
                        <Input placeholder="192.168.1.45" />
                    </Form.Item>
                )}

                {role === 'client' && (
                    <Form.Item
                        name="pairCode"
                        label="Código de emparejamiento"
                        extra="Se muestra en el servidor, en «Emparejar dispositivo». Es opcional por ahora."
                    >
                        <Input placeholder="ABCD2345" maxLength={8} style={{ textTransform: 'uppercase' }} />
                    </Form.Item>
                )}

                {role !== 'server' && (
                    <Form.Item
                        name="cloudUrl"
                        label={role === 'cloud' ? 'URL de la API en la nube' : 'URL de la API en la nube (opcional)'}
                        rules={[
                            { required: role === 'cloud', message: 'La URL de la nube es obligatoria' },
                            urlRule,
                        ]}
                    >
                        <Input placeholder="https://mi-api.run.app/plantilla-api/api" />
                    </Form.Item>
                )}

                <div className="setup-wizard__actions">
                    <Button onClick={() => setRole(null)}>Atrás</Button>
                    <Button type="primary" htmlType="submit" loading={submitting}>Guardar y continuar</Button>
                </div>
            </Form>
            <Modal
                title="Escanear código QR"
                open={scanning}
                footer={null}
                onCancel={() => setScanning(false)}
                destroyOnHidden
            >
                {scanning && <QrScanner onResult={onScan} />}
            </Modal>
        </div>
    )
}