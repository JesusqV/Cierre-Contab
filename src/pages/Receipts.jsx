import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { RETENTION_REASON_TEXT } from '../../shared/calculations.js';
import { api, downloadFile } from '../lib/api.js';
import { LINKS } from '../lib/links.js';
import { cx, formatDateShort, money } from '../lib/format.js';
import ReceiptForm from '../components/ReceiptForm.jsx';
import {
  EmptyState,
  Modal,
  Notice,
  StatusBadge,
} from '../components/ui.jsx';

const FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendiente', label: 'Por registrar' },
  { id: 'registrado', label: 'Registrados' },
];

function sum(items, getter) {
  return items.reduce((total, item) => total + (Number(getter(item)) || 0), 0);
}

export default function Receipts({
  data,
  company,
  onRefresh,
  notify,
  route,
  onActionConsumed,
  onSelectCompany,
  onNavigate,
}) {
  const isProfessional = String(company.ruc).startsWith('10');
  const [mode, setMode] = useState('list');
  const [detailId, setDetailId] = useState(null);
  const [successReceipt, setSuccessReceipt] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [downloading, setDownloading] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    setMode('list');
    setDetailId(null);
    setSuccessReceipt(null);
    setSearch('');
    setStatusFilter('todos');
  }, [company.id]);

  useEffect(() => {
    const action = route.action;
    if (!action) return;
    if (action.type === 'new-receipt') {
      if (String(company.ruc).startsWith('10')) {
        setMode('form');
        setDetailId(null);
        setSuccessReceipt(null);
      }
      onActionConsumed();
    } else if (action.type === 'view-receipt') {
      const receipt = data.receipts.find((item) => item.id === action.id && item.companyId === company.id);
      if (receipt) {
        setMode('list');
        setDetailId(receipt.id);
      }
      onActionConsumed();
    }
    // La acción se consume una sola vez por cada navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.nonce]);

  const companyReceipts = useMemo(
    () => data.receipts
      .filter((receipt) => receipt.companyId === company.id)
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || String(b.createdAt).localeCompare(String(a.createdAt))),
    [data.receipts, company.id],
  );

  const counts = useMemo(() => ({
    todos: companyReceipts.length,
    pendiente: companyReceipts.filter((receipt) => receipt.sunatStatus === 'pendiente').length,
    registrado: companyReceipts.filter((receipt) => receipt.sunatStatus === 'registrado').length,
  }), [companyReceipts]);

  const totalHonorarios = sum(companyReceipts, (receipt) => receipt.amount);
  const totalRetenido = sum(companyReceipts, (receipt) => receipt.retention);
  const totalNeto = sum(companyReceipts, (receipt) => receipt.netAmount);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return companyReceipts.filter((receipt) => {
      const matchesStatus = statusFilter === 'todos' || receipt.sunatStatus === statusFilter;
      const matchesSearch = !term
        || receipt.fullNumber.toLowerCase().includes(term)
        || receipt.client.name.toLowerCase().includes(term)
        || receipt.client.docNumber.includes(term)
        || receipt.serviceDescription.toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [companyReceipts, search, statusFilter]);

  const detailReceipt = detailId
    ? data.receipts.find((receipt) => receipt.id === detailId && receipt.companyId === company.id) || null
    : null;

  const professionalCompany = data.companies.find(
    (item) => item.id !== company.id && String(item.ruc).startsWith('10'),
  );

  const handleCreated = async (receipt) => {
    setMode('list');
    setSuccessReceipt(receipt);
    try {
      await onRefresh();
    } catch {
      notify('El recibo se generó, pero no se pudo actualizar la lista. Recarga la página para verlo.', 'error');
    }
  };

  const handleDownload = async (receipt) => {
    if (downloading === receipt.id) return;
    setDownloading(receipt.id);
    try {
      await downloadFile(`/receipts/${receipt.id}/pdf`, `${receipt.fullNumber}.pdf`);
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setDownloading('');
    }
  };

  const handleStatus = async (receipt) => {
    setStatusBusy(true);
    try {
      await api.updateReceiptStatus(receipt.id, 'registrado');
      await onRefresh();
      notify('Recibo marcado como registrado en SUNAT.');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('todos');
  };

  if (mode === 'form' && isProfessional) {
    return (
      <ReceiptForm
        company={company}
        clients={data.clients}
        receipts={data.receipts}
        onCancel={() => setMode('list')}
        onCreated={handleCreated}
      />
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">Rentas de cuarta categoría</span>
          <h1>Recibos por honorarios</h1>
          <p className="page-subtitle">
            Calcula la retención del 8%, revisa tu neto y descarga el PDF de control para emitirlo en SUNAT.
          </p>
        </div>
        {isProfessional && (
          <div className="heading-actions">
            <button type="button" className="btn btn-primary" onClick={() => setMode('form')}>
              <Plus size={17} /> Nuevo recibo
            </button>
          </div>
        )}
      </header>

      {!isProfessional && (
        <Notice
          tone="warn"
          action={professionalCompany ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSelectCompany(professionalCompany.id)}
            >
              Cambiar a {professionalCompany.tradeName || professionalCompany.legalName}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('configuracion')}>
              Ir a Configuración
            </button>
          )}
        >
          <strong>Los recibos por honorarios se emiten con RUC de persona natural.</strong>{' '}
          {company.legalName} tiene RUC {company.ruc}. Para emitir un RHE, cambia a un perfil cuyo RUC empiece en 10.
        </Notice>
      )}

      {companyReceipts.length === 0 ? (
        isProfessional ? (
          <section className="card empty-card">
            <EmptyState
              icon={ReceiptText}
              title="Aún no hay recibos"
              text="Genera tu primer recibo por honorarios: Cierre calcula la retención del 8% y te da el neto a recibir."
              action={(
                <button type="button" className="btn btn-primary" onClick={() => setMode('form')}>
                  <Plus size={17} /> Nuevo recibo
                </button>
              )}
            />
          </section>
        ) : null
      ) : (
        <>
          <Notice
            tone="info"
            action={(
              <a className="text-link" href={LINKS.rhe} target="_blank" rel="noreferrer">
                Emitir en SUNAT <ExternalLink size={13} />
              </a>
            )}
          >
            <strong>Recuerda:</strong> el RHE válido se emite en SUNAT SOL o APP Personas. Este PDF es tu documento
            de control; después marca el recibo como registrado aquí.
          </Notice>

          <section className="list-summary list-summary-four">
            <div>
              <span className="summary-label">Honorarios</span>
              <strong>{money(totalHonorarios)}</strong>
              <small>{companyReceipts.length} {companyReceipts.length === 1 ? 'recibo' : 'recibos'} en total</small>
            </div>
            <div className="summary-divider" aria-hidden="true" />
            <div>
              <span className="summary-label">Retenido 8%</span>
              <strong>{money(totalRetenido)}</strong>
              <small>Pago a cuenta del Impuesto a la Renta</small>
            </div>
            <div className="summary-divider" aria-hidden="true" />
            <div>
              <span className="summary-label">Neto a recibir</span>
              <strong>{money(totalNeto)}</strong>
              <small>Después de retenciones</small>
            </div>
            <div className="summary-note">
              <ShieldCheck size={17} />
              <span>Si el recibo es de S/ 1,500 o menos, no se retiene. Con suspensión vigente, tampoco.</span>
            </div>
          </section>

          <section className="card list-card">
            <div className="list-toolbar">
              <div className="search-box">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por número, cliente o servicio…"
                  aria-label="Buscar recibos"
                />
              </div>
              <div className="filter-chips" role="group" aria-label="Filtrar recibos por estado">
                {FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    className={cx('chip-filter', statusFilter === filter.id && 'is-active')}
                    onClick={() => setStatusFilter(filter.id)}
                    aria-pressed={statusFilter === filter.id}
                  >
                    {filter.label}
                    <span>{counts[filter.id]}</span>
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                compact
                icon={Search}
                title="No encontramos recibos"
                text="Prueba con otro número, cliente o filtro de estado."
                action={<button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Limpiar filtros</button>}
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table list-table receipts-table">
                  <thead>
                    <tr>
                      <th>N.º de recibo</th>
                      <th>Usuario</th>
                      <th>Emisión</th>
                      <th className="num-col">Honorarios</th>
                      <th className="num-col">Retención</th>
                      <th className="num-col">Neto</th>
                      <th>Estado SUNAT</th>
                      <th className="actions-col">Descargar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((receipt) => (
                      <tr
                        key={receipt.id}
                        className="clickable-row"
                        onClick={() => setDetailId(receipt.id)}
                      >
                        <td>
                          <div className="doc-cell">
                            <span className="doc-icon doc-icon-green" aria-hidden="true"><ReceiptText size={15} /></span>
                            <div>
                              <strong>{receipt.fullNumber}</strong>
                              <small>Recibo por honorarios</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="party-name">
                            <strong>{receipt.client.name}</strong>
                            <small>{receipt.client.docType} {receipt.client.docNumber}</small>
                          </div>
                        </td>
                        <td className="nowrap">{formatDateShort(receipt.issueDate)}</td>
                        <td className="num-col"><strong>{money(receipt.amount)}</strong></td>
                        <td className="num-col">
                          {receipt.retention > 0
                            ? <span className="retention-cell">- {money(receipt.retention)}</span>
                            : <span className="muted-text">No aplica</span>}
                        </td>
                        <td className="num-col"><strong>{money(receipt.netAmount)}</strong></td>
                        <td><StatusBadge kind="receipt" status={receipt.sunatStatus} /></td>
                        <td className="actions-col">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDownload(receipt);
                              }}
                              disabled={downloading === receipt.id}
                              aria-label={`Descargar PDF de ${receipt.fullNumber}`}
                              title="Descargar PDF"
                            >
                              {downloading === receipt.id ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
                            </button>
                            <button
                              type="button"
                              className="icon-btn sm row-chevron"
                              onClick={(event) => {
                                event.stopPropagation();
                                setDetailId(receipt.id);
                              }}
                              aria-label={`Ver detalle de ${receipt.fullNumber}`}
                              title="Ver detalle"
                            >
                              <ChevronRight size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {successReceipt && (
        <Modal
          title="Recibo generado"
          subtitle={`${successReceipt.fullNumber} · ${successReceipt.client.name}`}
          onClose={() => setSuccessReceipt(null)}
          size="sm"
        >
          <div className="success-modal">
            <span className="success-icon" aria-hidden="true"><CheckCircle2 size={30} /></span>
            <span className="eyebrow">Listo para descargar</span>
            <strong className="success-total">{money(successReceipt.netAmount)}</strong>
            <p className="success-caption">
              Neto a recibir · Honorarios {money(successReceipt.amount)} · Retención {money(successReceipt.retention)}
            </p>
            <p>
              Tu PDF de control ya está listo con el detalle del servicio y la retención aplicada.
            </p>
            <div className="success-actions">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => handleDownload(successReceipt)}
                disabled={downloading === successReceipt.id}
              >
                {downloading === successReceipt.id ? <Loader2 size={17} className="spin" /> : <Download size={17} />}
                Descargar PDF
              </button>
            </div>
            <button
              type="button"
              className="success-detail-link"
              onClick={() => {
                setDetailId(successReceipt.id);
                setSuccessReceipt(null);
              }}
            >
              Ver detalle y marcar registrado en SUNAT <ChevronRight size={15} />
            </button>
            <p className="success-note">
              <ShieldCheck size={15} /> Para que tenga validez, emite el RHE en SUNAT SOL o APP Personas con tu Clave SOL.
            </p>
          </div>
        </Modal>
      )}

      {detailReceipt && (
        <Modal
          title="Detalle del recibo"
          subtitle={`${detailReceipt.fullNumber} · ${detailReceipt.client.name}`}
          onClose={() => setDetailId(null)}
          size="lg"
          footer={(
            <div className="detail-foot">
              <div className="detail-foot-group">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleDownload(detailReceipt)}
                  disabled={downloading === detailReceipt.id}
                >
                  {downloading === detailReceipt.id ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                  PDF de control
                </button>
                <a className="btn btn-secondary btn-sm" href={LINKS.rhe} target="_blank" rel="noreferrer">
                  Emitir en SUNAT <ExternalLink size={14} />
                </a>
              </div>
              <div className="detail-foot-group">
                {detailReceipt.sunatStatus === 'pendiente' ? (
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => handleStatus(detailReceipt)} disabled={statusBusy}>
                    {statusBusy ? <Loader2 size={15} className="spin" /> : <BadgeCheck size={15} />}
                    Marcar registrado en SUNAT
                  </button>
                ) : (
                  <span className="detail-done"><BadgeCheck size={16} /> Registrado en SUNAT</span>
                )}
              </div>
            </div>
          )}
        >
          <div className={cx('detail-banner', `detail-banner-${detailReceipt.sunatStatus === 'registrado' ? 'aceptada' : 'pendiente'}`)}>
            <StatusBadge kind="receipt" status={detailReceipt.sunatStatus} />
            <p>
              {detailReceipt.sunatStatus === 'registrado'
                ? 'Registrado en SUNAT según tu libro. Conserva la constancia y el XML que genera SUNAT.'
                : 'Documento de control interno. Emítelo en SUNAT SOL o APP Personas y luego márcalo como registrado.'}
            </p>
          </div>

          <div className="detail-grid">
            <div className="detail-box">
              <span className="detail-label">Emisor</span>
              <strong>{detailReceipt.issuer?.legalName || company.legalName}</strong>
              <span>RUC {detailReceipt.issuer?.ruc || company.ruc}</span>
              <span>{detailReceipt.issuer?.address || company.address}</span>
              <span>{[detailReceipt.issuer?.district, detailReceipt.issuer?.city, detailReceipt.issuer?.region].filter(Boolean).join(', ')}</span>
            </div>
            <div className="detail-box">
              <span className="detail-label">Usuario del servicio</span>
              <strong>{detailReceipt.client.name}</strong>
              <span>{detailReceipt.client.docType} {detailReceipt.client.docNumber}</span>
              <span>{detailReceipt.client.address || 'Sin dirección registrada'}</span>
              {detailReceipt.client.email && <span>{detailReceipt.client.email}</span>}
            </div>
          </div>

          <div className="detail-grid detail-grid-three">
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Emisión</span>
              <strong>{formatDateShort(detailReceipt.issueDate)}</strong>
            </div>
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Forma de pago</span>
              <strong>{detailReceipt.paymentMethod === 'credito' ? 'Crédito' : 'Contado'}</strong>
              <span>{detailReceipt.paymentMethod === 'credito' ? `Vence ${formatDateShort(detailReceipt.dueDate)}` : 'Pagado al contado'}</span>
            </div>
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Retención</span>
              <strong>{detailReceipt.retention > 0 ? 'Sí · 8%' : 'No aplica'}</strong>
              <span>{detailReceipt.isAgentRetention ? 'Pagador agente de retención' : 'Pagador no agente'}{detailReceipt.hasSuspension ? ' · con suspensión' : ''}</span>
            </div>
          </div>

          <div className="detail-service-box">
            <span className="detail-label">Servicio prestado</span>
            <p>{detailReceipt.serviceDescription}</p>
          </div>

          <div className="detail-summary">
            <div className="detail-notes">
              <span className="detail-label">Sobre la retención</span>
              <p>{RETENTION_REASON_TEXT[detailReceipt.retentionReason]}</p>
              <p className="detail-muted detail-meta">
                {detailReceipt.retention > 0
                  ? 'La retención es un pago a cuenta del Impuesto a la Renta del emisor y se declara en la PLAME.'
                  : 'No se descontó Impuesto a la Renta en este recibo.'}
              </p>
            </div>
            <div className="detail-totals">
              <div><span>Total por honorarios</span><span>{money(detailReceipt.amount)}</span></div>
              <div><span>Retención IR 4.ª (8%)</span><span>{detailReceipt.retention > 0 ? `- ${money(detailReceipt.retention)}` : money(0)}</span></div>
              <div className="detail-total"><span>Neto a recibir</span><strong>{money(detailReceipt.netAmount)}</strong></div>
            </div>
          </div>

          <Notice tone="info" className="detail-notice">
            <strong>Recuerda:</strong> este PDF es una representación de control. El recibo por honorarios electrónico
            válido se genera en SUNAT SOL o APP Personas, que asigna la serie y el número definitivos.
          </Notice>
        </Modal>
      )}
    </div>
  );
}
