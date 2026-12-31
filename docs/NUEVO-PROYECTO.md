## Despliegue y operación (lo aprendido)

### Orden al cambiar código

1. **Backend:** compilar y redesplegar **también la nube** (`gcloud run deploy ...`). Si la nube no tiene el código nuevo (por ejemplo un `SyncHandler` nuevo), el local no puede sincronizar ese tipo y recibe "Tipo desconocido".
2. **Instalador:** `build-war.ps1` → comprobar que `installer\payload\plantilla-api.war` tenga fecha de hoy → compilar en Inno Setup → instalar encima (actualización).
3. Probar scripts `.ps1` antes de compilar: `[System.Management.Automation.Language.Parser]::ParseFile(...)` no debe devolver errores.
4. Los scripts instalados (`uninstall.ps1`, `regen-cert.ps1`) son copias del `.exe`: un cambio solo aplica con el `.exe` nuevo instalado **antes** de probar.

### Secretos de la nube

- La clave de la BD vive en Secret Manager (`plantilla-db-password`), no en `cloud-env.yaml`.
- Despliegue: `--update-secrets "PLANTILLA_DB_PASSWORD=plantilla-db-password:latest"`.
- `PLANTILLA_CORS_ORIGINS=*` solo en la nube. En los locales, lista explícita o vacío.
- Nunca pegar tokens ni claves en chats ni capturas. Si se filtra un `syncToken`, revocarlo en "Equipos".

### Flujos de primer uso

- **Servidor local nuevo:** abrir la dirección del acceso directo → pide el código de configuración (está en `install-info.txt`) → crear admin, o "Ya tengo una nube con usuarios" (URL + admin de la nube, sin código).
- **Recuperación tras formatear:** instalar → "Ya tengo una nube con usuarios" → entra con tu usuario de la nube; las notas bajan solas. Revocar el equipo viejo en "Equipos" (visible solo en el front de la nube).
- **Reconectar un equipo revocado:** icono de nube del servidor local → admin de la nube. No borra usuarios.
- **Cliente (celular):** el asistente → Cliente → escanear QR. Hereda la nube del servidor local.

### iPhone / HTTPS

1. Descargar la CA desde **Safari** (no Firefox): `http://IP:8080/plantilla-api/api/pki/ca`.
2. Instalar el perfil en Ajustes.
3. Activarlo en Ajustes → General → Información → Ajustes de certificados de confianza.
4. Entrar siempre por **`https://IP:8443/plantilla-api/`**.

- El navegador guarda los ajustes **por dirección**: con otra IP reaparece el asistente. Recomendado: **IP fija o reservada en el router**.
- El certificado se regenera solo si cambia la IP (tarea `PlantillaRegenCert`, log en `C:\PlantillaOffline\regen-cert.log`); esperar al mensaje "Certificado regenerado" antes de abrir el acceso directo.

### Instalador

- Instalación nueva, actualización (ejecutar el `.exe` encima) y reinstalar conservando datos (desinstalar con **No**) están soportadas.
- Desinstalar con **Sí** borra todo, incluida PostgreSQL. El registro queda en `%TEMP%\plantilla-uninstall.log`.
- Si el desinstalador deja algo: `sc.exe delete PlantillaServer` / `plantilla-postgres`, reiniciar y borrar `C:\PlantillaOffline`.
- GUID de Inno (`AppId`): no cambiarlo nunca.
