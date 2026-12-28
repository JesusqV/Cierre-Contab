# Cierre · Contabilidad para Perú

**App publicada:** https://cierre-contable-peru-iegux4.freebuff.site
Cuenta de ejemplo: `demo@cierre.pe` / `demo1234`

![Pantalla de inicio de Cierre](docs/img/inicio.jpg)

## ¿Para quién es?

Para contadores independientes, estudios contables y dueños de pequeños negocios en Perú que quieren ordenar sus comprobantes y sus impuestos sin un sistema complicado.

## ¿Qué ofrece?

- Facturas electrónicas con IGV, detracción y montos en soles o dólares (PDF y XML UBL 2.1).
- Recibos por honorarios con retención del 8 %.
- Registro de gastos para el crédito fiscal.
- Panel del mes: ingresos, gastos, IGV a pagar y utilidad.
- Varias empresas por cuenta, cada una con su libro propio.

## ¿Qué te permite hacer y cómo?

- **Crear tu cuenta** con nombre, correo y contraseña. Recibes 10 códigos para recuperarla si la olvidas.
- **Registrar tu empresa** con su RUC y datos.
- **Emitir comprobantes:** llenas la factura o el recibo mientras la app guarda el borrador, numera y calcula.
- **Descargar PDF y XML** listos para tu PSE, OSE o SUNAT. La app no envía nada a SUNAT ni firma digital.
- **Seguir tu mes:** cada gasto y comprobante actualiza el IGV y la utilidad.

## Capturas

![Panel general](docs/img/panel.jpg)

![Facturas](docs/img/facturas.jpg)

## Para desarrolladores

Interfaz en React + Vite (`src/`), servidor Node/Express (`server/`) y versión publicada en Cloudflare Workers con base D1 (`worker/`).

```bash
npm install && npm run build && npm start   # local en http://localhost:3005
npm run worker:dev                          # versión Workers en local
```

En la versión publicada, la recuperación por correo no está activa: se usan los códigos de recuperación.
