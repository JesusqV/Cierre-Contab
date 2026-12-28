import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  UNIT_CODES,
  calcDetraction,
  calcInvoice,
  isDetractionEligible,
  isValidRuc,
  nextCorrelative,
  round2,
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

function newItem() {
  const key = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { key, description: '', quantity: '1', unitCode: 'ZZ', unitPrice: '', affectation: 'gravado' };
}

function restoreItems(draft) {
  const raw = Array.isArray(draft?.items) && draft.items.length ? draft.items : [null];
  return raw.map((item) => {
    const base = newItem();
    if (!item) return base;
    return {
      ...base,
      description: typeof item.description === 'string' ? item.description : '',
      quantity: item.quantity !== undefined && item.quantity !== null && item.quantity !== '' ? String(item.quantity) : '1',
      unitCode: ['ZZ', 'NIU'].includes(item.unitCode) ? item.unitCode : 'ZZ',
      unitPrice: item.unitPrice !== undefined && item.unitPrice !== null ? String(item.unitPrice) : '',
      affectation: ['gravado', 'exonerado', 'inafecto'].includes(item.affectation) ? item.affectation : 'gravado',
    };
  });
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

export default function InvoiceForm({ company, clients, invoices, initialDraft = null, onCancel, onCreated, onDraftSynced }) {
  const rucClients = useMemo(
    () => clients.filter((client) => client.docType === 'RUC'),
    [clients],
  );
  const nextNumber = nextCorrelative(invoices, company.id, company.seriesFactura);
  const previewNumber = `${company.seriesFactura}-${nextNumber}`;
  const initialDate = todayISO();
  const draft = initialDraft && typeof initialDraft === 'object' ? initialDraft : null;
  const restoredDraft = Boolean(draft);

  const [clientSelection, setClientSelection] = useState(() => {
    if (!draft?.clientSelection) return '';
    if (draft.clientSelection === '__new') return '__new';
    return rucClients.some((client) => client.id === draft.clientSelection) ? draft.clientSelection : '';
  });
  const [newClient, setNewClient] = useState(() => ({
    name: draft?.newClient?.name || '',
    docNumber: draft?.newClient?.docNumber || '',
    address: draft?.newClient?.address || '',
    email: draft?.newClient?.email || '',
    ubigeo: draft?.newClient?.ubigeo || '',
  }));
  const [issueDate, setIssueDate] = useState(() => (isIsoDate(draft?.issueDate) ? draft.issueDate : initialDate));
  const [paymentMethod, setPaymentMethod] = useState(() => (draft?.paymentMethod === 'credito' ? 'credito' : 'contado'));
  const [dueDate, setDueDate] = useState(() => (isIsoDate(draft?.dueDate) ? draft.dueDate : addDays(initialDate, 15)));
  const [currency, setCurrency] = useState(() => (draft?.currency === 'USD' ? 'USD' : 'PEN'));
  const [exchangeRate, setExchangeRate] = useState(() => (draft?.exchangeRate ? String(draft.exchangeRate) : '3.75'));
  const [priceIncludesIgv, setPriceIncludesIgv] = useState(() => draft?.priceIncludesIgv !== false);
  const [applyDetraction, setApplyDetraction] = useState(() => draft?.applyDetraction !== false);
  const [items, setItems] = useState(() => restoreItems(draft));
  const [notes, setNotes] = useState(() => draft?.notes || '');
  const [errors, setErrors] = useState({ items: [] });
  const [submitting, setSubmitting] = useState(false);
  const [draftState, setDraftState] = useState(restoredDraft ? 'saved' : 'idle');
  const draftTimerRef = useRef(null);
  const hadDraftRef = useRef(Boolean(draft));

  const selectedClient = rucClients.find((client) => client.id === clientSelection) || null;
  const isNewClient = clientSelection === '__new';

  const numericItems = items.map((item) => ({
    ...item,
    quantity: Number(item.quantity) || 0,
    unitPrice: Number(item.unitPrice) || 0,
  }));
  const calc = calcInvoice(numericItems, priceIncludesIgv);
  const rate = currency === 'USD' ? (Number(exchangeRate) || 0) : 1;
  const totalPen = round2(calc.total * rate);
  const symbol = currency === 'USD' ? 'US$' : 'S/';
  const allGravado = calc.lines.length > 0 && calc.lines.every((line) => line.affectation === 'gravado');
  const detractionEligible = allGravado && isDetractionEligible(totalPen);
  const detractionActive = applyDetraction && detractionEligible;
  const detraction = detractionActive ? calcDetraction(totalPen) : null;
  const detractionPending = detraction
    ? round2(calc.total - (currency === 'USD' && rate > 0 ? detraction.amountPen / rate : detraction.amountPen))
    : 0;
  const missingDetractionAccount = detractionActive && !String(company.detractionAccount || '').trim();
  let detractionHelper = 'Aplica cuando todas las líneas están gravadas y el total supera S/ 700.';
  if (!allGravado) detractionHelper = 'Solo aplica cuando todas las líneas están gravadas con IGV.';
  else if (!isDetractionEligible(totalPen)) detractionHelper = `Aplica cuando el total supera S/ 700 (total actual: ${money(totalPen)}).`;
  else if (missingDetractionAccount) detractionHelper = 'Falta registrar tu cuenta de detracciones del Banco de la Nación en Configuración.';
  else if (detraction) detractionHelper = `12% (${money(detraction.amountPen)}) a tu cuenta BN ${company.detractionAccount}. El cliente paga ${money(detractionPending, currency)}.`;

  const updateItem = (key, field, value) => {
    setItems((previous) => previous.map((item) => (item.key === key ? { ...item, [field]: value } : item)));
    setErrors((previous) => ({ ...previous, items: [], form: '' }));
  };

  const addItem = () => {
    setItems((previous) => [...previous, newItem()]);
  };

  const removeItem = (key) => {
    setItems((previous) => (previous.length > 1 ? previous.filter((item) => item.key !== key) : previous));
    setErrors((previous) => ({ ...previous, items: [] }));
  };

  const clearError = (field) => {
    setErrors((previous) => ({ ...previous, [field]: '', form: '' }));
  };

  const clientName = isNewClient
    ? (newClient.name.trim() || 'Nuevo cliente')
    : (selectedClient?.name || 'Selecciona un cliente');
  const clientDoc = isNewClient
    ? (newClient.docNumber ? `RUC ${newClient.docNumber}` : 'RUC —')
    : (selectedClient ? `RUC ${selectedClient.docNumber}` : 'RUC —');

  // Borrador: se guarda en la cuenta del usuario, con un pequeño retraso mientras escribe.
  const draftPayload = useMemo(() => ({
    clientSelection,
    newClient,
    issueDate,
    paymentMethod,
    dueDate,
    currency,
    exchangeRate,
    priceIncludesIgv,
    applyDetraction,
    items: items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitCode: item.unitCode,
      unitPrice: item.unitPrice,
      affectation: item.affectation,
    })),
    notes,
  }), [
    clientSelection, newClient, issueDate, paymentMethod, dueDate, currency,
    exchangeRate, priceIncludesIgv, applyDetraction, items, notes,
  ]);

  const hasMeaningfulDraft = clientSelection !== ''
    || notes.trim() !== ''
    || items.some((item) => item.description.trim() !== '' || item.unitPrice !== '' || (item.quantity !== '1' && item.quantity !== ''))
    || (isNewClient && Object.values(newClient).some((value) => String(value).trim() !== ''));

  const draftRef = useRef({ payload: draftPayload, meaningful: hasMeaningfulDraft, skip: false });
  draftRef.current.payload = draftPayload;
  draftRef.current.meaningful = hasMeaningfulDraft;

  useEffect(() => {
    if (submitting || draftRef.current.skip) return undefined;
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    if (!hasMeaningfulDraft) {
      if (hadDraftRef.current) {
        setDraftState('saving');
        draftTimerRef.current = window.setTimeout(async () => {
          try {
            await api.deleteInvoiceDraft(company.id);
            hadDraftRef.current = false;
            setDraftState('idle');
          } catch {
            setDraftState('error');
          }
        }, 600);
      } else {
        setDraftState('idle');
      }
      return () => window.clearTimeout(draftTimerRef.current);
    }
    setDraftState('saving');
    draftTimerRef.current = window.setTimeout(async () => {
      try {
        await api.saveInvoiceDraft(company.id, draftPayload);
        hadDraftRef.current = true;
        setDraftState('saved');
      } catch {
        setDraftState('error');
      }
    }, 600);
    return () => window.clearTimeout(draftTimerRef.current);
  }, [draftPayload, hasMeaningfulDraft, company.id, submitting]);

  // Si el usuario sale de la pantalla sin pulsar «Cancelar», se guarda el borrador igual.
  useEffect(() => () => {
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    const current = draftRef.current;
    if (current.skip) return;
    const sync = () => { if (typeof onDraftSynced === 'function') onDraftSynced().catch(() => {}); };
    if (current.meaningful) {
      api.saveInvoiceDraft(company.id, current.payload).then(sync, () => {});
    } else if (hadDraftRef.current) {
      api.deleteInvoiceDraft(company.id).then(sync, () => {});
    }
    // Solo al desmontar: usa el último borrador guardado en draftRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id]);

  const handleCancel = async () => {
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftRef.current.skip = true;
    if (!submitting) {
      try {
        if (hasMeaningfulDraft) await api.saveInvoiceDraft(company.id, draftPayload);
        else if (hadDraftRef.current) await api.deleteInvoiceDraft(company.id);
      } catch {
        // Si falla la red, el borrador anterior sigue guardado en la cuenta.
      }
    }
    onCancel();
  };

  const handleSubmit = async () => {
    if (submitting) return;
    const nextErrors = { client: '', newName: '', newDoc: '', newUbigeo: '', issueDate: '', dueDate: '', exchangeRate: '', detraction: '', form: '', items: [] };

    if (!clientSelection) nextErrors.client = 'Selecciona un cliente para la factura.';
    if (isNewClient) {
      if (newClient.name.trim().length < 2) nextErrors.newName = 'Ingresa el nombre o la razón social.';
      if (!isValidRuc(newClient.docNumber)) nextErrors.newDoc = 'RUC inválido. Revisa los 11 dígitos.';
      if (newClient.ubigeo && !/^\d{6}$/.test(newClient.ubigeo)) nextErrors.newUbigeo = 'El ubigeo debe tener 6 dígitos (por ejemplo, 150136).';
    }
    if (!issueDate) nextErrors.issueDate = 'Indica la fecha de emisión.';
    if (paymentMethod === 'credito') {
      if (!dueDate) nextErrors.dueDate = 'Indica la fecha de vencimiento.';
      else if (issueDate && dueDate < issueDate) nextErrors.dueDate = 'El vencimiento no puede ser anterior a la emisión.';
    }
    if (currency === 'USD' && (!Number(exchangeRate) || Number(exchangeRate) <= 0)) {
      nextErrors.exchangeRate = 'Ingresa un tipo de cambio mayor a cero.';
    }

    let hasItemErrors = false;
    nextErrors.items = items.map((item) => {
      const itemError = {};
      if (!item.description.trim()) itemError.description = 'Falta la descripción.';
      if (!(Number(item.quantity) > 0)) itemError.quantity = 'Cantidad mayor a 0.';
      if (item.unitPrice === '' || !(Number(item.unitPrice) >= 0)) itemError.unitPrice = 'Precio inválido.';
      if (Object.keys(itemError).length) hasItemErrors = true;
      return itemError;
    });
    if (!hasItemErrors && !(calc.total > 0)) {
      nextErrors.form = 'El total de la factura debe ser mayor a cero. Revisa las líneas.';
    }
    if (missingDetractionAccount) {
      nextErrors.detraction = 'Registra tu cuenta de detracciones del Banco de la Nación en Configuración para emitir esta factura con detracción, o desactiva la detracción si no corresponde.';
    }

    const hasErrors = Boolean(
      nextErrors.client || nextErrors.newName || nextErrors.newDoc || nextErrors.newUbigeo || nextErrors.issueDate
      || nextErrors.dueDate || nextErrors.exchangeRate || nextErrors.detraction || nextErrors.form || hasItemErrors,
    );
    if (hasErrors) {
      setErrors(nextErrors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setErrors({ items: [] });
    try {
      const payload = {
        companyId: company.id,
        issueDate,
        paymentMethod,
        dueDate: paymentMethod === 'credito' ? dueDate : undefined,
        currency,
        exchangeRate: currency === 'USD' ? Number(exchangeRate) : 1,
        priceIncludesIgv,
        notes,
        hasDetraction: detractionActive,
        items: items.map((item) => ({
          description: item.description,
          quantity: Number(item.quantity),
          unitCode: item.unitCode,
          unitPrice: Number(item.unitPrice),
          affectation: item.affectation,
        })),
      };
      if (isNewClient) {
        payload.newClient = {
          docType: 'RUC',
          docNumber: newClient.docNumber,
          name: newClient.name,
          address: newClient.address,
          email: newClient.email,
          ubigeo: newClient.ubigeo,
        };
      } else {
        payload.clientId = clientSelection;
      }
      const result = await api.createInvoice(payload);
      draftRef.current.skip = true;
      await onCreated(result.invoice);
    } catch (error) {
      setErrors((previous) => ({ ...previous, form: error.message }));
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
        <button type="button" className="back-link" onClick={handleCancel}>
          <ArrowLeft size={16} /> Volver a facturas
        </button>
        <div>
          <span className="eyebrow">Facturación electrónica</span>
          <h1>Nueva factura</h1>
          <p className="page-subtitle">
            Completa los datos y Cierre numera, calcula el IGV y genera tu PDF y XML.
          </p>
        </div>
      </div>

      {restoredDraft && !errors.form && (
        <Notice tone="info" className="form-banner">
          Retomaste una factura sin terminar. Puedes seguir llenándola: los avances se guardan solos en tu cuenta.
        </Notice>
      )}

      {errors.form && (
        <Notice tone="warn" className="form-banner">
          {errors.form}
        </Notice>
      )}

      <form className="doc-form-layout" onSubmit={handleFormSubmit} noValidate>
        <div className="form-main">
          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">01</span>
              <div>
                <h2>Cliente</h2>
                <p>La factura electrónica se emite a un cliente con RUC.</p>
              </div>
            </div>

            <Field label="Cliente" required error={errors.client}>
              <select
                value={clientSelection}
                onChange={(event) => {
                  setClientSelection(event.target.value);
                  clearError('client');
                }}
                aria-invalid={Boolean(errors.client)}
              >
                <option value="">Selecciona un cliente…</option>
                {rucClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} · RUC {client.docNumber}
                  </option>
                ))}
                <option value="__new">+ Nuevo cliente con RUC…</option>
              </select>
            </Field>

            {selectedClient && (
              <div className="client-summary">
                <span className="client-summary-avatar" aria-hidden="true">{initialsOf(selectedClient.name)}</span>
                <div>
                  <strong>{selectedClient.name}</strong>
                  <span>RUC {selectedClient.docNumber}{selectedClient.address ? ` · ${selectedClient.address}` : ''}</span>
                </div>
              </div>
            )}

            {isNewClient && (
              <div className="new-client-box">
                <div className="new-client-title">Datos del nuevo cliente</div>
                <div className="form-grid">
                  <Field label="Nombre o razón social" required error={errors.newName} className="field-span-2">
                    <input
                      type="text"
                      value={newClient.name}
                      onChange={(event) => {
                        setNewClient((previous) => ({ ...previous, name: event.target.value }));
                        clearError('newName');
                      }}
                      placeholder="Ej.: Inversiones del Pacífico S.A.C."
                      aria-invalid={Boolean(errors.newName)}
                    />
                  </Field>
                  <Field
                    label="RUC"
                    required
                    error={errors.newDoc || (newClient.docNumber.length === 11 && !isValidRuc(newClient.docNumber) ? 'RUC inválido. Revisa los 11 dígitos.' : '')}
                    hint="11 dígitos. Puedes verificarlo en la Consulta RUC de SUNAT."
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newClient.docNumber}
                      onChange={(event) => {
                        setNewClient((previous) => ({ ...previous, docNumber: event.target.value.replace(/[^\d]/g, '').slice(0, 11) }));
                        clearError('newDoc');
                      }}
                      placeholder="20123456789"
                      aria-invalid={Boolean(errors.newDoc)}
                    />
                  </Field>
                  <Field
                    label="Ubigeo"
                    hint="Opcional. 6 dígitos del distrito. Ej.: 150136 (San Miguel)."
                    error={errors.newUbigeo}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newClient.ubigeo}
                      onChange={(event) => {
                        setNewClient((previous) => ({ ...previous, ubigeo: event.target.value.replace(/[^\d]/g, '').slice(0, 6) }));
                        clearError('newUbigeo');
                      }}
                      placeholder="150136"
                      autoComplete="off"
                      aria-invalid={Boolean(errors.newUbigeo)}
                    />
                  </Field>
                  <Field label="Correo electrónico" className="field-span-2">
                    <input
                      type="email"
                      value={newClient.email}
                      onChange={(event) => setNewClient((previous) => ({ ...previous, email: event.target.value }))}
                      placeholder="cliente@empresa.pe"
                    />
                  </Field>
                  <Field label="Dirección fiscal" className="field-span-2">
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
                <h2>Datos del comprobante</h2>
                <p>Serie, correlativo, fecha y condición de pago.</p>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Serie y correlativo" hint="El número se asigna solo al generar.">
                <input type="text" value={previewNumber} readOnly className="input-readonly" aria-label="Serie y correlativo asignado" />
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
              <Field label="Moneda" required>
                <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                  <option value="PEN">Soles (PEN)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </Field>
              {currency === 'USD' && (
                <Field label="Tipo de cambio" required error={errors.exchangeRate} hint="Soles por cada dólar. Se usa para el panel y los gastos.">
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={exchangeRate}
                    onChange={(event) => {
                      setExchangeRate(event.target.value);
                      clearError('exchangeRate');
                    }}
                    aria-invalid={Boolean(errors.exchangeRate)}
                  />
                </Field>
              )}
            </div>
            {paymentMethod === 'credito' && (
              <p className="form-inline-note">
                En el XML y el PDF se consignará la forma de pago <strong>Crédito</strong> con vencimiento el {formatDateNumeric(dueDate) || '—'}.
              </p>
            )}
          </section>

          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">03</span>
              <div>
                <h2>Detalle</h2>
                <p>Agrega los bienes o servicios de la factura.</p>
              </div>
            </div>

            <Switch
              checked={priceIncludesIgv}
              onChange={setPriceIncludesIgv}
              label="Los precios incluyen IGV"
              helper={priceIncludesIgv
                ? 'El IGV se separa del precio que escribes (18% incluido).'
                : 'El IGV se suma al precio que escribes (18% adicional).'}
            />

            <div className="items-head" aria-hidden="true">
              <span>Descripción</span>
              <span>Cant.</span>
              <span>Unidad</span>
              <span>Precio unit.</span>
              <span>Afectación IGV</span>
              <span />
            </div>

            <div className="items-list">
              {items.map((item, index) => {
                const itemError = errors.items?.[index] || {};
                const errorText = [itemError.description, itemError.quantity, itemError.unitPrice].filter(Boolean).join(' ');
                return (
                  <div className="item-row" key={item.key}>
                    <input
                      type="text"
                      className="item-desc"
                      value={item.description}
                      onChange={(event) => updateItem(item.key, 'description', event.target.value)}
                      placeholder="Ej.: Servicios contables mensuales"
                      aria-label={`Descripción de la línea ${index + 1}`}
                      aria-invalid={Boolean(itemError.description)}
                    />
                    <input
                      type="number"
                      className="item-qty"
                      min="0.01"
                      step="0.01"
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(event) => updateItem(item.key, 'quantity', event.target.value)}
                      aria-label={`Cantidad de la línea ${index + 1}`}
                      aria-invalid={Boolean(itemError.quantity)}
                    />
                    <select
                      className="item-unit"
                      value={item.unitCode}
                      onChange={(event) => updateItem(item.key, 'unitCode', event.target.value)}
                      aria-label={`Unidad de medida de la línea ${index + 1}`}
                    >
                      {UNIT_CODES.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <div className={cxPrice(itemError.unitPrice)}>
                      <span aria-hidden="true">{symbol}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={item.unitPrice}
                        onChange={(event) => updateItem(item.key, 'unitPrice', event.target.value)}
                        placeholder="0.00"
                        aria-label={`Precio unitario de la línea ${index + 1}`}
                        aria-invalid={Boolean(itemError.unitPrice)}
                      />
                    </div>
                    <select
                      value={item.affectation}
                      onChange={(event) => updateItem(item.key, 'affectation', event.target.value)}
                      aria-label={`Afectación de IGV de la línea ${index + 1}`}
                    >
                      <option value="gravado">Gravado 18%</option>
                      <option value="exonerado">Exonerado</option>
                      <option value="inafecto">Inafecto</option>
                    </select>
                    <button
                      type="button"
                      className="icon-btn danger item-remove"
                      onClick={() => removeItem(item.key)}
                      disabled={items.length === 1}
                      aria-label={`Quitar línea ${index + 1}`}
                      title={items.length === 1 ? 'La factura necesita al menos una línea' : 'Quitar línea'}
                    >
                      <Trash2 size={16} />
                    </button>
                    {errorText && <p className="item-error" role="alert">{errorText}</p>}
                  </div>
                );
              })}
            </div>

            <button type="button" className="add-item" onClick={addItem}>
              <Plus size={16} /> Agregar línea
            </button>

            <div className={detractionActive ? 'detraction-box is-applied' : 'detraction-box'}>
              <Switch
                checked={detractionActive}
                onChange={setApplyDetraction}
                disabled={!detractionEligible}
                label="Detracción SPOT 12 % · código 022"
                helper={detractionHelper}
              />
              {errors.detraction && <p className="item-error" role="alert">{errors.detraction}</p>}
            </div>
          </section>

          <section className="card form-card">
            <div className="form-card-head">
              <span className="step-badge">04</span>
              <div>
                <h2>Notas</h2>
                <p>Opcional. Se muestra en el PDF y como nota en el XML.</p>
              </div>
            </div>
            <Field label="Observaciones para el cliente">
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                placeholder="Ej.: Incluye revisión de declaraciones mensuales."
              />
            </Field>
          </section>
        </div>

        <aside className="invoice-preview" aria-label="Vista previa de la factura">
          <div className="preview-top">
            <span className="eyebrow">Vista previa</span>
            <span className="preview-badge"><FileText size={13} /> PDF automático</span>
          </div>

          <div className="paper">
            <div className="paper-head">
              <div className="paper-brand">
                <span className="paper-logo" style={{ backgroundColor: company.color || '#14263D' }} aria-hidden="true">
                  {initialsOf(company.tradeName || company.legalName)}
                </span>
                <div>
                  <strong>{company.tradeName || company.legalName}</strong>
                  <small>RUC {company.ruc}</small>
                </div>
              </div>
              <div className="paper-doc">
                <span>FACTURA ELECTRÓNICA</span>
                <strong>{previewNumber}</strong>
              </div>
            </div>

            <div className="paper-meta">
              <div>
                <span>Cliente</span>
                <strong>{clientName}</strong>
                <small>{clientDoc}</small>
              </div>
              <div>
                <span>Emisión</span>
                <strong>{formatDateNumeric(issueDate) || '—'}</strong>
                <small>{paymentMethod === 'credito' ? `Vence ${formatDateNumeric(dueDate)}` : 'Contado'}</small>
              </div>
            </div>

            <div className="paper-lines">
              {calc.lines.map((line, index) => (
                <div className="paper-line" key={items[index].key}>
                  <div>
                    <strong>{line.description || 'Tu producto o servicio'}</strong>
                    <small>{line.quantity} × {money(line.unitValue, currency)}</small>
                  </div>
                  <span>{money(line.base, currency)}</span>
                </div>
              ))}
            </div>

            <div className="paper-totals">
              <div><span>Subtotal</span><span>{money(calc.base, currency)}</span></div>
              <div><span>IGV 18%</span><span>{money(calc.igv, currency)}</span></div>
              <div className="paper-total"><span>Total</span><strong>{money(calc.total, currency)}</strong></div>
            </div>

            {detraction && (
              <div className="paper-detraction">
                <div><span>Detracción SPOT (12 %)</span><span>- {money(detraction.amountPen)}</span></div>
                <div><span>Neto a cobrar</span><strong>{money(detractionPending, currency)}</strong></div>
                <small>SPOT código 022 · Cuenta BN {company.detractionAccount}</small>
              </div>
            )}

            {currency === 'USD' && (
              <p className="paper-note">
                Equivalente en soles: {money(totalPen)} · TC {Number(exchangeRate) > 0 ? Number(exchangeRate).toFixed(3) : '—'}
              </p>
            )}
          </div>

          <p className="preview-help">
            El PDF y el XML se generan al guardar. El correlativo <strong>{previewNumber}</strong> se asigna de forma automática.
          </p>

          <p className={`draft-status is-${draftState}`} role="status">
            {draftState === 'saving' && 'Guardando borrador…'}
            {draftState === 'saved' && 'Borrador guardado. Puedes salir y continuar después.'}
            {draftState === 'error' && 'No se pudo guardar el borrador. Revisa tu conexión.'}
            {draftState === 'idle' && 'Los avances se guardan como borrador en tu cuenta.'}
          </p>

          <div className="preview-actions">
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
              {submitting ? <Loader2 size={18} className="spin" /> : <FileText size={18} />}
              {submitting ? 'Generando factura…' : 'Generar factura'}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={handleCancel} disabled={submitting}>
              Cancelar
            </button>
          </div>
          <p className="preview-foot">
            <ShieldCheck size={13} /> No se envía nada a SUNAT en este paso.
          </p>
        </aside>
      </form>
    </div>
  );
}

function cxPrice(hasError) {
  return hasError ? 'price-input has-error' : 'price-input';
}
