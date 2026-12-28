import nodemailer from 'nodemailer';

// El envío de correos es opcional. Se activa con variables de entorno SMTP:
// SMTP_HOST, SMTP_PORT, SMTP_SECURE (true/false), SMTP_USER, SMTP_PASS y MAIL_FROM.
export function isMailConfigured() {
  return Boolean(String(process.env.SMTP_HOST || '').trim() && String(process.env.MAIL_FROM || '').trim());
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = String(process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true' || port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  return nodemailer.createTransport({
    host: String(process.env.SMTP_HOST).trim(),
    port,
    secure,
    auth: user ? { user, pass: String(process.env.SMTP_PASS || '') } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendPasswordResetEmail({ to, name, code }) {
  if (!isMailConfigured()) throw new Error('El envío de correos no está configurado.');
  const from = String(process.env.MAIL_FROM).trim();
  const safeName = escapeHtml(name || '');
  const text = [
    `Hola${name ? `, ${name}` : ''}:`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Cierre.',
    '',
    `Tu código es: ${code}`,
    '',
    'El código vence en 15 minutos y sirve una sola vez.',
    'Si no pediste este cambio, ignora este mensaje: tu contraseña actual sigue funcionando.',
    '',
    'Cierre · Contabilidad para Perú',
  ].join('\n');

  const html = `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #14263d;">
    <p style="font-size: 13px; margin: 0 0 16px;">Hola${safeName ? `, ${safeName}` : ''}:</p>
    <p style="font-size: 13px; line-height: 1.6; margin: 0 0 16px;">
      Recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>Cierre</strong>.
    </p>
    <div style="margin: 20px 0; padding: 18px 20px; border-radius: 14px; background: #f4efe6; border: 1px solid #e4ddd1; text-align: center;">
      <div style="font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #6d6a63; margin-bottom: 6px;">Código de recuperación</div>
      <div style="font-size: 32px; font-weight: 800; letter-spacing: .18em; color: #14263d;">${code}</div>
    </div>
    <p style="font-size: 12px; line-height: 1.6; color: #6d6a63; margin: 0 0 8px;">
      El código vence en <strong>15 minutos</strong> y sirve una sola vez.
    </p>
    <p style="font-size: 12px; line-height: 1.6; color: #6d6a63; margin: 0 0 20px;">
      Si no pediste este cambio, ignora este mensaje: tu contraseña actual sigue funcionando.
    </p>
    <p style="font-size: 11px; color: #8a857c; margin: 0; border-top: 1px solid #e4ddd1; padding-top: 14px;">
      Cierre · Contabilidad para Perú
    </p>
  </div>`;

  await createTransport().sendMail({
    from,
    to,
    subject: 'Cierre · Código para restablecer tu contraseña',
    text,
    html,
  });
}
