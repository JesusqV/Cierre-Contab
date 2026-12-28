import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

export default function RecoveryCodes({
  codes,
  onContinue,
  continueLabel = 'Ya guardé mis códigos, continuar',
  busy = false,
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  const handleCopy = async () => {
    setCopyError('');
    const text = codes.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) throw new Error('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        setCopyError('No se pudo copiar automáticamente. Selecciona los códigos y cópialos a mano.');
      }
    }
  };

  const handleDownload = () => {
    const content = [
      'Cierre · Contabilidad para Perú',
      'Códigos de recuperación de tu cuenta',
      '',
      'Guárdalos en un lugar seguro. Cada código sirve una sola vez para definir una nueva contraseña.',
      '',
      ...codes.map((code, index) => `${index + 1}. ${code}`),
      '',
      'Si generas códigos nuevos, estos dejan de funcionar.',
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cierre-codigos-recuperacion.txt';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="recovery-codes">
      <div className="recovery-code-grid" aria-label="Tus códigos de recuperación">
        {codes.map((code) => (
          <code key={code}>{code}</code>
        ))}
      </div>
      <div className="recovery-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Copiados' : 'Copiar todos'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownload}>
          <Download size={15} /> Descargar .txt
        </button>
      </div>
      {copyError && <p className="field-error" role="alert">{copyError}</p>}
      <p className="recovery-note">
        Cada código sirve <strong>una sola vez</strong>. No volveremos a mostrar esta lista; si la pierdes,
        podrás generar códigos nuevos desde Configuración.
      </p>
      {onContinue && (
        <button type="button" className="btn btn-primary btn-block btn-lg" onClick={onContinue} disabled={busy}>
          {busy ? 'Entrando…' : continueLabel}
        </button>
      )}
    </div>
  );
}
