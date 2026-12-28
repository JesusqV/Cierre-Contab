import { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import { cx } from '../lib/format.js';

export function Modal({ title, subtitle, onClose, children, footer, size = 'md' }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className={cx('modal-panel', `modal-${size}`)} role="dialog" aria-modal="true" aria-label={title || 'Ventana'}>
        <div className="modal-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar ventana">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  onCancel,
  onConfirm,
  tone = 'danger',
  loading = false,
  confirmDisabled = false,
}) {
  return (
    <Modal
      title={title}
      onClose={loading ? undefined : onCancel}
      size="sm"
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cx('btn', tone === 'danger' ? 'btn-danger' : 'btn-primary')}
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
          >
            {loading && <Loader2 size={16} className="spin" />}
            {confirmLabel}
          </button>
        </>
      )}
    >
      <div className="confirm-copy">{children}</div>
    </Modal>
  );
}

export function Field({ label, hint, error, required, children, className }) {
  return (
    <label className={cx('field', error && 'has-error', className)}>
      <span className="field-label">
        {label}
        {required && <em aria-hidden="true">*</em>}
      </span>
      {children}
      {error ? (
        <span className="field-error" role="alert">{error}</span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </label>
  );
}

export function Switch({ checked, onChange, label, helper, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cx('switch-row', checked && 'is-on')}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
    >
      <span className="switch-copy">
        <strong>{label}</strong>
        {helper && <small>{helper}</small>}
      </span>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  );
}

const STATUS = {
  invoice: {
    pendiente: { label: 'Por enviar a SUNAT', tone: 'amber' },
    enviada: { label: 'Enviada · espera CDR', tone: 'blue' },
    aceptada: { label: 'Aceptada por SUNAT', tone: 'green' },
  },
  receipt: {
    pendiente: { label: 'Por registrar en SUNAT', tone: 'amber' },
    registrado: { label: 'Registrado en SUNAT', tone: 'green' },
  },
};

const SHORT_STATUS = {
  invoice: { pendiente: 'Por enviar', enviada: 'Enviada', aceptada: 'Aceptada' },
  receipt: { pendiente: 'Por registrar', registrado: 'Registrado' },
};

export function statusInfo(kind, status) {
  return STATUS[kind]?.[status] || { label: status || '—', tone: 'neutral' };
}

export function StatusBadge({ kind = 'invoice', status, size = 'md', short = false }) {
  const info = statusInfo(kind, status);
  const label = short ? (SHORT_STATUS[kind]?.[status] || info.label) : info.label;
  return (
    <span className={cx('badge', `badge-${info.tone}`, size === 'sm' && 'badge-sm')} title={info.label}>
      <span className="badge-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function Notice({ tone = 'info', children, action, className }) {
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div className={cx('notice', `notice-${tone}`, className)} role={tone === 'warn' ? 'alert' : undefined}>
      <Icon size={18} className="notice-icon" aria-hidden="true" />
      <div className="notice-copy">{children}</div>
      {action && <div className="notice-action">{action}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action, compact = false }) {
  return (
    <div className={cx('empty-state', compact && 'empty-compact')}>
      {Icon && (
        <span className="empty-icon" aria-hidden="true">
          <Icon size={compact ? 22 : 28} />
        </span>
      )}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertTriangle : CheckCircle2;
  return (
    <div className={cx('toast', `toast-${toast.tone || 'success'}`)} role="status" aria-live="polite">
      <Icon size={18} aria-hidden="true" />
      <span>{toast.message}</span>
      <button type="button" onClick={onClose} aria-label="Cerrar aviso">
        <X size={15} />
      </button>
    </div>
  );
}

export function Spinner({ size = 16 }) {
  return <Loader2 size={size} className="spin" aria-hidden="true" />;
}
