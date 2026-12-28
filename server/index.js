import app from './app.js';
import { ensureDataDir } from './store.js';

const PORT = Number(process.env.PORT) || 3005;
const HOST = '0.0.0.0';

ensureDataDir();

const server = app.listen(PORT, HOST, () => {
  console.log(`Cierre · Contabilidad para Perú disponible en http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`${signal} recibido. Cerrando el servidor...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
