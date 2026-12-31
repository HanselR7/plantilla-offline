# Pendientes

## Hecho

- Clave de Neon en Secret Manager; el cliente hereda la nube; conectar con la nube desde la app.
- Usuarios sincronizados en ambos sentidos; equipos listables y revocables.
- Instalador: sin admin por variable, actualización, reinstalar conservando datos, certificado que se regenera, código de configuración, CA de confianza en el servidor, acceso directo con IP.
- Sesión simultánea local y nube; limpieza diaria de sesiones.

## Seguridad

- `installation.sync_token` en texto plano en la BD local.
- CSP para mitigar XSS (tokens en localStorage).
- `LoginThrottle` en memoria (varias instancias: pasar a BD; usar el último valor de `X-Forwarded-For`).
- Política de complejidad de contraseñas; recuperación del único admin sin SQL.
- Las claves del servicio están en `PlantillaServer.xml` (evaluar credential store).
- Un servidor local con `sync_token` puede crear ADMIN en la nube (acotarlo si hace falta).

## Calidad

- Pantalla de operaciones fallidas del outbox (hoy solo SQL).
- Pruebas de integración para relés, JPA y REST; ejecutar IT en CI.
- Logging estructurado y manejo uniforme de errores.
- Avisos de IntelliJ y de antd (`message` estático → `App.useApp()`).

## Front

- Los modales de Usuarios y Equipos no se refrescan solos al llegar cambios.
- Ajustes del cliente: campo de nube en solo lectura.
- Iconos de PWA (`pwa-192.png` / `pwa-512.png`) dan 404 en el WAR.

## Distribución

- Firmar el `.exe`.
- Revisar licencias redistribuidas (WildFly, Temurin, PostgreSQL, WinSW).
- Android: otro flujo de CA. QR para descargar la CA.
- Mostrar "Deteniendo servicios…" más claro y bajar a 30 s la espera de `PlantillaServer` al desinstalar.

## Sincronización

- Resolución de conflictos más fina que "gana el último".
- "Reenviar todo" si se pierde la nube.
- Margen de relectura en el pull por orden de commit de secuencias.
