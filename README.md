# Cierre · Contabilidad para Perú

Libro contable para Perú: facturas electrónicas (PDF y XML UBL 2.1), recibos por honorarios, gastos e IGV. Cada usuario crea su cuenta y tiene su propio libro guardado.

## Cómo funciona

- **Interfaz:** React + Vite (`src/`), compilada a `dist/`.
- **Servidor:** Node.js + Express (`server/`), puerto `3005` por defecto (`PORT` para cambiarlo).
- **Datos:** se guardan en `data/app-data.json` (cuentas, sesiones y el libro de cada usuario). Se crea solo al iniciar.
- **PDF y XML:** se generan en el servidor. La app prepara y descarga; no envía nada a SUNAT.

## Probarlo en tu computadora

Necesitas Node.js 20 o superior.

```bash
npm install
npm run build
npm start
```

Abre `http://localhost:3005`. Para desarrollo con recarga de la interfaz: `npm run dev:client` (puerto 5173, con proxy al 3005) y `npm start` en otra terminal.

La primera vez se crea la cuenta de ejemplo: `demo@cierre.pe` / `demo1234` (también hay un botón **Ver datos de ejemplo** en la pantalla de ingreso).

## Cuentas y recuperación de contraseña

- Cada usuario se registra con nombre, correo y contraseña (mínimo 6 caracteres).
- Al registrarse recibe 10 códigos de recuperación de un solo uso. Sirven para definir una contraseña nueva si la olvida. Se pueden regenerar en **Configuración → Seguridad de tu cuenta**.
- La recuperación por correo con código de 6 dígitos es opcional y necesita un servidor SMTP configurado con estas variables de entorno:

```bash
SMTP_HOST=smtp.tuproveedor.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=tu-usuario
SMTP_PASS=tu-clave
MAIL_FROM="Cierre <no-reply@tudominio.pe>"
```

Sin esas variables, la opción "Por correo" aparece deshabilitada y los códigos de recuperación siguen funcionando.

## Dónde guardar los datos

Todo vive en `data/app-data.json`. Incluye contraseñas cifradas (scrypt), sesiones y libros. No subas ese archivo a GitHub; ya está en `.gitignore`. Si lo borras, se vuelve a crear con los datos de ejemplo.

## Publicar la app

GitHub guarda el código, pero **GitHub Pages no ejecuta este servidor**. Para un enlace público permanente hace falta un hosting de Node.js con disco persistente (para conservar `data/app-data.json`), por ejemplo Render, Railway o Fly.io. Configura:

- Build: `npm install && npm run build`
- Inicio: `npm start`
- Disco persistente montado en `/app/data` (o la carpeta `data` del proyecto)
- Variables opcionales: las de SMTP.

## Límites conocidos

- La sesión dura 30 días.
- No hay envío real a SUNAT ni firma digital: se descargan PDF y XML para enviarlos por un PSE/OSE o SUNAT.
- El número de factura se asigna al generar; las facturas sin terminar quedan como borrador por empresa.
