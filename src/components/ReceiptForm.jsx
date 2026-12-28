import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import {
  RETENTION_REASON_TEXT,
  calcReceipt,
  nextCorrelative,
  validateDocument,
} from '../../shared/calculations.js';
import { api } from '../lib/api.js';
import {
  addDays,
  formatDateNumeric,
  initialsOf,
  money,
  todayISO,
} from '../lib/format.js';
import { Field, Notice, Switch } from './ui.jsx';

export default function ReceiptForm({ company, clients, receipts, onCancel, onCreated }) {
  const nextNumber = nextCorrelative(receipts, company.id, company.seriesRHE);
  const previewNumber = `${company.seriesRHE}-${nextNumber}`;
  const initialDate = todayISO();

  const [clientSelection, setClientSelection] = useState('');
  const [newClient, setNewClient] = useState({ docType: 'RUC', docNumber: '', name: '', address: '', email: '' });
  const [issueDate, setIssueDate] = useState(initialDate);
  const [serviceDescription, setServiceDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('contado');
  const [dueDate, setDueDate] = useState(addDays(initialDate, 15));
  const [isAgentRetention, setIsAgentRetention] = useState(true);
  const [hasSuspension, setHasSuspension] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const selectedClient = clients.find((client) => client.id === clientSelection) || null;
  const isNewClient = clientSelection === '__new';

  const numericAmount = Number(amount) || 0;
  const retention = useMemo(
    () => calcReceipt({ amount: numericAmount, isAgentRetention, hasSuspension }),
    [numericAmount, isAgentRetention, hasSuspension],
  );

  const symbol = 'S/';
  const clientName = isNewClient
    ? (newClient.name.trim() || 'Nuevo usuario')
    : (selectedClient?.name || 'Selecciona un cliente');
  const clientDoc = isNewClient
    ? (newClient.docNumber ? `${newClient.docType} ${newClient.docNumber}` : `${newClient.docType} —`)
    : (selectedClient ? `${selectedClient.docType} ${selectedClient.docNumber}` : 'RUC o DNI —');
  const newDocComplete = newClient.docType === 'RUC' ? newClient.docNumber.length === 11 : newClient.docNumber.length === 8;
  const newDocError = errors.newDoc
    || (newDocComplete && !validateDocument(newClient.docType, newClient.docNumber)
      ? (newClient.docType === 'RUC' ? 'RUC inválido. Revisa los 11 dígitos.' : 'El DNI debe tener 8 dígitos.')
      : '');

  const clearError = (field) => {
    setErrors((previous) => ({ ...previous, [field]: '', form: '' }));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    const nextErrors = { client: '', newName: '', newDoc: '', issueDate: '', dueDate: '', serviceDescription: '', amount: '', form: '' };

    if (!clientSelection) nextErrors.client = 'Selecciona el usuario del servicio.';
    if (isNewClient) {
      if (newClient.name.trim().length < 2) nextErrors.newName = 'Ingresa el nombre o la razón social.';
      if (!validateDocument(newClient.docType, newClient.docNumber)) {
        nextErrors.newDoc = newClient.docType === 'RUC' ? 'RUC inválido. Revisa los 11 dígitos.' : 'El DNI debe tener 8 dígitos.';
      }
    }
    if (!issueDate) nextErrors.issueDate = 'Indica la fecha de emisión.';
    if (serviceDescription.trim().length < 3) nextErrors.serviceDescription = 'Describe el servicio profesional prestado.';
    if (!(Number(amount) > 0)) nextErrors.amount = 'Ingresa un monto mayor a cero.';
    if (paymentMethod === 'credito') {
      if (!dueDate) nextErrors.dueDate = 'Indica la fecha de vencimiento.';
      else if (issueDate && dueDate < issueDate) nextErrors.dueDate = 'El vencimiento no puede ser anterior a la emisión.';
    }

    const hasErrors = Boolean(
      nextErrors.client || nextErrors.newName || nextErrors.newDoc || nextErrors.issueDate
      || nextErrors.dueDate || nextErrors.serviceDescription || nextErrors.amount,
    );
    if (hasErrors) {
      setErrors(nextErrors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      const payload = {
        companyId: company.id,
        issueDate,
        serviceDescription,
        amount: Number(amount),
        paymentMethod,
        dueDate: paymentMethod === 'credito' ? dueDate : undefined,
        isAgentRetention,
        hasSuspension,
      };
      if (isNewClient) {
        payload.newClient = {
          docType: newClient.docType,
          docNumber: newClient.docNumber,
          name: newClient.name,
          address: newClient.address,
          email: newClient.email,
        };
      } else {
        payload.clientId = clientSelection;
      }
      const result = await api.createReceipt(payload);
      await onCreated(result.receipt);
    } catch (error) {
      setErrors({ form: error.message });
      setSubmitting(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    handleSubmit();
  };

  return (
    <div className="page-stack">
      <div className="subpage-head">
        <button type="button" className="back-link" onClick={onCancel}>
          <ArrowLeft size={16} /> Volver a recibos
        </button>
        <div>
          <span className="eyebrow">Rentas de cuarta categoría</span>
          <h1>Nuevo recibo por honorarios</h1>
          <p className="page-subtitle">
            Calcula la retención del 8%, revisa el neto a recibir y descarga tu PDF de control.
          </p>
        </div>
      </div>

      {errors.form && (
        <Notice tone="warn" className="form-banner">{errors.form}</Notice>
      )}

      <form className="doc-form-layout" onSubmit={handleFormSubmit} noValidate>
        <div className="form-main">
          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">01</span>
              <div>
                <h2>Usuario del servicio</h2>
                <p>La persona o empresa que te paga los honorarios.</p>
              </div>
            </div>

            <Field label="Cliente o pagador" required error={errors.client}>
              <select
                value={clientSelection}
                onChange={(event) => {
                  setClientSelection(event.target.value);
                  clearError('client');
                }}
                aria-invalid={Boolean(errors.client)}
              >
                <option value="">Selecciona un cliente…</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} · {client.docType} {client.docNumber}
                  </option>
                ))}
                <option value="__new">+ Nuevo cliente…</option>
              </select>
            </Field>

            {selectedClient && (
              <div className="client-summary">
                <span className="client-summary-avatar" aria-hidden="true">{initialsOf(selectedClient.name)}</span>
                <div>
                  <strong>{selectedClient.name}</strong>
                  <span>{selectedClient.docType} {selectedClient.docNumber}{selectedClient.address ? ` · ${selectedClient.address}` : ''}</span>
                </div>
              </div>
            )}

            {isNewClient && (
              <div className="new-client-box">
                <div className="new-client-title">Datos del nuevo cliente</div>
                <div className="form-grid">
                  <Field label="Tipo de documento" required>
                    <select
                      value={newClient.docType}
                      onChange={(event) => {
                        setNewClient((previous) => ({ ...previous, docType: event.target.value, docNumber: '' }));
                        clearError('newDoc');
                      }}
                    >
                      <option value="RUC">RUC</option>
                      <option value="DNI">DNI</option>
                    </select>
                  </Field>
                  <Field label="Número de documento" required error={newDocError}>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newClient.docNumber}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/[^\d]/g, '');
                        setNewClient((previous) => ({
                          ...previous,
                          docNumber: digits.slice(0, previous.docType === 'RUC' ? 11 : 8),
                        }));
                        clearError('newDoc');
                      }}
                      placeholder={newClient.docType === 'RUC' ? '20123456789' : '45678912'}
                      aria-invalid={Boolean(newDocError)}
                    />
                  </Field>
                  <Field label="Nombre o razón social" required error={errors.newName} className="field-span-2">
                    <input
                      type="text"
                      value={newClient.name}
                      onChange={(event) => {
                        setNewClient((previous) => ({ ...previous, name: event.target.value }));
                        clearError('newName');
                      }}
                      placeholder="Ej.: Diego Ramírez Soto"
                      aria-invalid={Boolean(errors.newName)}
                    />
                  </Field>
                  <Field label="Correo electrónico">
                    <input
                      type="email"
                      value={newClient.email}
                      onChange={(event) => setNewClient((previous) => ({ ...previous, email: event.target.value }))}
                      placeholder="cliente@correo.pe"
                    />
                  </Field>
                  <Field label="Dirección" className="field-span-2">
                    <input
                      type="text"
                      value={newClient.address}
                      onChange={(event) => setNewClient((previous) => ({ ...previous, address: event.target.value }))}
                      placeholder="Av. / Jr. / Calle, número, distrito, ciudad"
                    />
                  </Field>
                </div>
              </div>
            )}
          </section>

          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">02</span>
              <div>
                <h2>Servicio y honorarios</h2>
                <p>Qué servicio prestaste, cuándo y por cuánto.</p>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Serie y correlativo" hint="SUNAT asigna la serie y numeración al emitir el RHE.">
                <input type="text" value={previewNumber} readOnly className="input-readonly" aria-label="Serie y correlativo de referencia" />
              </Field>
              <Field label="Fecha de emisión" required error={errors.issueDate}>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(event) => {
                    setIssueDate(event.target.value);
                    clearError('issueDate');
                  }}
                  aria-invalid={Boolean(errors.issueDate)}
                />
              </Field>
              <Field label="Monto de honorarios (S/)" required error={errors.amount} hint="Importe total del recibo, antes de retención.">
                <div className={errors.amount ? 'price-input has-error' : 'price-input'}>
                  <span aria-hidden="true">S/</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      clearError('amount');
                    }}
                    placeholder="0.00"
                    aria-label="Monto de honorarios en soles"
                    aria-invalid={Boolean(errors.amount)}
                  />
                </div>
              </Field>
              <Field label="Forma de pago" required>
                <select
                  value={paymentMethod}
                  onChange={(event) => {
                    setPaymentMethod(event.target.value);
                    clearError('dueDate');
                  }}
                >
                  <option value="contado">Contado</option>
                  <option value="credito">Crédito</option>
                </select>
              </Field>
              {paymentMethod === 'credito' && (
                <Field label="Fecha de vencimiento" required error={errors.dueDate}>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(event) => {
                      setDueDate(event.target.value);
                      clearError('dueDate');
                    }}
                    aria-invalid={Boolean(errors.dueDate)}
                  />
                </Field>
              )}
              <Field label="Servicio prestado" required error={errors.serviceDescription} className="field-span-2">
                <textarea
                  rows={3}
                  value={serviceDescription}
                  onChange={(event) => {
                    setServiceDescription(event.target.value);
                    clearError('serviceDescription');
                  }}
                  maxLength={500}
                  placeholder="Ej.: Auditoría de estados financieros del ejercicio anterior"
                  aria-invalid={Boolean(errors.serviceDescription)}
                />
              </Field>
            </div>
          </section>

          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">03</span>
              <div>
                <h2>Retención de cuarta categoría</h2>
                <p>Marca las condiciones que correspondan al recibo.</p>
              </div>
            </div>

            <Switch
              checked={isAgentRetention}
              onChange={(value) => {
                setIsAgentRetention(value);
                if (!value) setHasSuspension(false);
              }}
              label="El pagador es agente de retención"
              helper="Régimen General o MYPE Tributario, empresas o entidades calificadas por SUNAT."
            />
            <Switch
              checked={hasSuspension}
              onChange={setHasSuspension}
              disabled={!isAgentRetention}
              label="Cuenta con suspensión vigente de retenciones"
              helper="Solo si SUNAT autorizó la suspensión y no superas el límite anual (S/ 48,125 en 2026)."
            />

            <div className={retention.applies ? 'retention-box is-applied' : 'retention-box'}>
              <div className="retention-box-icon" aria-hidden="true">
                {retention.applies ? <ShieldCheck size={20} /> : <Info size={20} />}
              </div>
              <div className="retention-box-copy">
                <strong>
                  {retention.applies
                    ? `Retención del 8%: ${money(retention.retention)}`
                    : 'No corresponde retención'}
                </strong>
                <p>{RETENTION_REASON_TEXT[retention.reason]}</p>
                <small>
                  Monto de honorarios {money(numericAmount)} · Neto a recibir <strong>{money(retention.net)}</strong>
                </small>
              </div>
            </div>
          </section>
        </div>

        <aside className="invoice-preview" aria-label="Vista previa del recibo por honorarios">
          <div className="preview-top">
            <span className="eyebrow">Vista previa</span>
            <span className="preview-badge"><FileText size={13} /> PDF de control</span>
          </div>

          <div className="paper">
            <div className="paper-head">
              <div className="paper-brand">
                <span className="paper-logo" style={{ backgroundColor: company.color || '#0E6B5C' }} aria-hidden="true">
                  {initialsOf(company.tradeName || company.legalName)}
                </span>
                <div>
                  <strong>{company.tradeName || company.legalName}</strong>
                  <small>RUC {company.ruc}</small>
                </div>
              </div>
              <div className="paper-doc">
                <span>RECIBO POR HONORARIOS</span>
                <strong>{previewNumber}</strong>
              </div>
            </div>

            <div className="paper-meta">
              <div>
                <span>Usuario</span>
                <strong>{clientName}</strong>
                <small>{clientDoc}</small>
              </div>
              <div>
                <span>Emisión</span>
                <strong>{formatDateNumeric(issueDate) || '—'}</strong>
                <small>{paymentMethod === 'credito' ? `Vence ${formatDateNumeric(dueDate)}` : 'Contado'}</small>
              </div>
            </div>

            <div className="paper-service">
              <span>Servicio prestado</span>
              <p>{serviceDescription.trim() || 'Describe el servicio profesional que prestaste.'}</p>
            </div>

            <div className="paper-totals">
              <div><span>Total por honorarios</span><span>{money(numericAmount)}</span></div>
              <div><span>Retención IR 4.ª (8%)</span><span>{retention.retention > 0 ? `- ${money(retention.retention)}` : money(0)}</span></div>
              <div className="paper-total"><span>Neto a recibir</span><strong>{money(retention.net)}</strong></div>
            </div>
          </div>

          <p className="preview-help">
            El PDF se genera al guardar con el correlativo <strong>{previewNumber}</strong>. Recuerda emitir el RHE
            en SUNAT SOL o APP Personas para que tenga validez.
          </p>

          <div className="preview-actions">
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
              {submitting ? <Loader2 size={18} className="spin" /> : <FileText size={18} />}
              {submitting ? 'Generando recibo…' : 'Generar recibo'}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={onCancel} disabled={submitting}>
              Cancelar
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
