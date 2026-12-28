import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { api, downloadFile } from '../lib/api.js';
import { cx, formatDateShort, money } from '../lib/format.js';
import InvoiceForm from '../components/InvoiceForm.jsx';
import {
  EmptyState,
  Modal,
  Notice,
  StatusBadge,
} from '../components/ui.jsx';

const FILTERS = [
  { id: 'todas', label: 'Todas' },
  { id: 'pendiente', label: 'Por enviar' },
  { id: 'enviada', label: 'Enviadas' },
  { id: 'aceptada', label: 'Aceptadas' },
];

function sum(items, getter) {
  return items.reduce((total, item) => total + (Number(getter(item)) || 0), 0);
}

function statusNote(invoice) {
  if (invoice.sunatStatus === 'aceptada') {
    return 'Aceptada por SUNAT. Conserva el XML firmado y la constancia de recepción (CDR).';
  }
  if (invoice.sunatStatus === 'enviada') {
    return 'Ya la enviaste. Cuando recibas el CDR de aceptación, márcala como aceptada.';
  }
  return 'Aún no tiene validez tributaria. Descarga el XML, envíalo por tu PSE/OSE o SUNAT y marca el estado.';
}

export default function Invoices({
  data,
  company,
  onRefresh,
  notify,
  route,
  onActionConsumed,
  onOpenGuide,
}) {
  const [mode, setMode] = useState('list');
  const [detailId, setDetailId] = useState(null);
  const [successInvoice, setSuccessInvoice] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todas');
  const [downloading, setDownloading] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [discardBusy, setDiscardBusy] = useState(false);

  useEffect(() => {
    setMode('list');
    setDetailId(null);
    setSuccessInvoice(null);
    setSearch('');
    setStatusFilter('todas');
  }, [company.id]);

  useEffect(() => {
    const action = route.action;
    if (!action) return;
    if (action.type === 'new-invoice') {
      setMode('form');
      setDetailId(null);
      setSuccessInvoice(null);
      onActionConsumed();
    } else if (action.type === 'view-invoice') {
      const invoice = data.invoices.find((item) => item.id === action.id && item.companyId === company.id);
      if (invoice) {
        setMode('list');
        setDetailId(invoice.id);
      }
      onActionConsumed();
    }
    // La acción se consume una sola vez por cada navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.nonce]);

  const companyInvoices = useMemo(
    () => data.invoices
      .filter((invoice) => invoice.companyId === company.id)
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || String(b.createdAt).localeCompare(String(a.createdAt))),
    [data.invoices, company.id],
  );

  const counts = useMemo(() => ({
    todas: companyInvoices.length,
    pendiente: companyInvoices.filter((invoice) => invoice.sunatStatus === 'pendiente').length,
    enviada: companyInvoices.filter((invoice) => invoice.sunatStatus === 'enviada').length,
    aceptada: companyInvoices.filter((invoice) => invoice.sunatStatus === 'aceptada').length,
  }), [companyInvoices]);

  const draft = useMemo(
    () => (data.drafts || []).find((item) => item.companyId === company.id) || null,
    [data.drafts, company.id],
  );

  const totalFacturado = sum(companyInvoices, (invoice) => invoice.totalPen);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return companyInvoices.filter((invoice) => {
      const matchesStatus = statusFilter === 'todas' || invoice.sunatStatus === statusFilter;
      const matchesSearch = !term
        || invoice.fullNumber.toLowerCase().includes(term)
        || invoice.client.name.toLowerCase().includes(term)
        || invoice.client.docNumber.includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [companyInvoices, search, statusFilter]);

  const detailInvoice = detailId
    ? data.invoices.find((invoice) => invoice.id === detailId && invoice.companyId === company.id) || null
    : null;

  const handleCreated = async (invoice) => {
    setMode('list');
    setSuccessInvoice(invoice);
    try {
      await onRefresh();
    } catch {
      notify('La factura se generó, pero no se pudo actualizar la lista. Recarga la página para verla.', 'error');
    }
  };

  const handleDownload = async (kind, invoice) => {
    const key = `${kind}-${invoice.id}`;
    if (downloading === key) return;
    setDownloading(key);
    try {
      await downloadFile(`/invoices/${invoice.id}/${kind}`, `${invoice.fullNumber}.${kind}`);
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setDownloading('');
    }
  };

  const handleStatus = async (invoice) => {
    const next = invoice.sunatStatus === 'pendiente' ? 'enviada' : 'aceptada';
    setStatusBusy(true);
    try {
      await api.updateInvoiceStatus(invoice.id, next);
      await onRefresh();
      notify(next === 'enviada'
        ? 'Factura marcada como enviada. Márcala como aceptada cuando tengas el CDR.'
        : 'Factura marcada como aceptada por SUNAT.');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('todas');
  };

  const handleDiscardDraft = async () => {
    if (discardBusy) return;
    setDiscardBusy(true);
    try {
      await api.deleteInvoiceDraft(company.id);
      await onRefresh();
      notify('Borrador descartado.');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setDiscardBusy(false);
    }
  };

  if (mode === 'form') {
    return (
      <InvoiceForm
        company={company}
        clients={data.clients}
        invoices={data.invoices}
        initialDraft={draft?.data || null}
        onCancel={() => {
          setMode('list');
          onRefresh().catch(() => {});
        }}
        onCreated={handleCreated}
        onDraftSynced={onRefresh}
      />
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">Facturación electrónica</span>
          <h1>Facturas</h1>
          <p className="page-subtitle">
            Numera, calcula el IGV y descarga PDF y XML listos para tu PSE, OSE o SUNAT.
          </p>
        </div>
        <div className="heading-actions">
          <button type="button" className="btn btn-primary" onClick={() => setMode('form')}>
            <Plus size={17} /> Nueva factura
          </button>
        </div>
      </header>

      <Notice
        tone="info"
        action={<button type="button" className="text-link" onClick={onOpenGuide}>Ver guía SUNAT <ArrowRight size={14} /></button>}
      >
        <strong>Modo preparación.</strong> Cierre no envía el XML a SUNAT. Descárgalo, envíalo por tu canal
        autorizado y marca aquí el estado. Las facturas tienen hasta 3 días calendario para su envío.
      </Notice>

      {draft && (
        <Notice
          tone="info"
          className="draft-banner"
          action={(
            <div className="draft-banner-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setMode('form')}>
                Continuar factura
              </button>
              <button type="button" className="text-link" onClick={handleDiscardDraft} disabled={discardBusy}>
                {discardBusy ? 'Descartando…' : 'Descartar'}
              </button>
            </div>
          )}
        >
          <strong>Factura sin terminar.</strong> Guardamos tu borrador en tu cuenta. Continúa donde lo dejaste;
          el correlativo se asigna recién al generar.
        </Notice>
      )}

      {companyInvoices.length === 0 ? (
        <section className="card empty-card">
          <EmptyState
            icon={FileText}
            title="Aún no hay facturas"
            text="Crea tu primera factura: Cierre asigna el correlativo, calcula el IGV y te entrega el PDF y el XML por ti."
            action={(
              <button type="button" className="btn btn-primary" onClick={() => setMode('form')}>
                <Plus size={17} /> Nueva factura
              </button>
            )}
          />
        </section>
      ) : (
        <>
          <section className="list-summary">
            <div>
              <span className="summary-label">Total facturado</span>
              <strong>{money(totalFacturado)}</strong>
              <small>Equivalente en soles de {companyInvoices.length} {companyInvoices.length === 1 ? 'factura' : 'facturas'}</small>
            </div>
            <div className="summary-divider" aria-hidden="true" />
            <div>
              <span className="summary-label">Aceptadas por SUNAT</span>
              <strong>{counts.aceptada}<span className="summary-of"> / {counts.todas}</span></strong>
              <small>{counts.pendiente + counts.enviada > 0 ? `${counts.pendiente + counts.enviada} aún en proceso` : 'Todo en orden'}</small>
            </div>
            <div className="summary-note">
              <ShieldCheck size={17} />
              <span>Los importes en dólares se convierten con el tipo de cambio registrado en cada factura.</span>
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
                  placeholder="Buscar por número, cliente o RUC…"
                  aria-label="Buscar facturas"
                />
              </div>
              <div className="filter-chips" role="group" aria-label="Filtrar facturas por estado">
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
                title="No encontramos facturas"
                text="Prueba con otro número, cliente o filtro de estado."
                action={<button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Limpiar filtros</button>}
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table list-table">
                  <thead>
                    <tr>
                      <th>N.º de factura</th>
                      <th>Cliente</th>
                      <th>Emisión</th>
                      <th>Vencimiento</th>
                      <th className="num-col">Total</th>
                      <th>Estado SUNAT</th>
                      <th className="actions-col">Descargar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((invoice) => (
                      <tr
                        key={invoice.id}
                        className="clickable-row"
                        onClick={() => setDetailId(invoice.id)}
                      >
                        <td>
                          <div className="doc-cell">
                            <span className="doc-icon doc-icon-red" aria-hidden="true"><FileText size={15} /></span>
                            <div>
                              <strong>{invoice.fullNumber}</strong>
                              <small>Factura electrónica</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="party-name">
                            <strong>{invoice.client.name}</strong>
                            <small>RUC {invoice.client.docNumber}</small>
                          </div>
                        </td>
                        <td className="nowrap">{formatDateShort(invoice.issueDate)}</td>
                        <td className="nowrap">
                          {invoice.paymentMethod === 'credito'
                            ? formatDateShort(invoice.dueDate)
                            : <span className="muted-text">Contado</span>}
                        </td>
                        <td className="num-col">
                          <strong>{money(invoice.total, invoice.currency)}</strong>
                          {invoice.currency === 'USD' && <small>S/ equiv. {money(invoice.totalPen)}</small>}
                        </td>
                        <td><StatusBadge kind="invoice" status={invoice.sunatStatus} /></td>
                        <td className="actions-col">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDownload('pdf', invoice);
                              }}
                              disabled={downloading === `pdf-${invoice.id}`}
                              aria-label={`Descargar PDF de ${invoice.fullNumber}`}
                              title="Descargar PDF"
                            >
                              {downloading === `pdf-${invoice.id}` ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
                            </button>
                            <button
                              type="button"
                              className="icon-btn sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDownload('xml', invoice);
                              }}
                              disabled={downloading === `xml-${invoice.id}`}
                              aria-label={`Descargar XML de ${invoice.fullNumber}`}
                              title="Descargar XML UBL 2.1"
                            >
                              {downloading === `xml-${invoice.id}` ? <Loader2 size={16} className="spin" /> : <FileCode2 size={16} />}
                            </button>
                            <button
                              type="button"
                              className="icon-btn sm row-chevron"
                              onClick={(event) => {
                                event.stopPropagation();
                                setDetailId(invoice.id);
                              }}
                              aria-label={`Ver detalle de ${invoice.fullNumber}`}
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

      {successInvoice && (
        <Modal
          title="Factura generada"
          subtitle={`${successInvoice.fullNumber} · ${successInvoice.client.name}`}
          onClose={() => setSuccessInvoice(null)}
          size="sm"
        >
          <div className="success-modal">
            <span className="success-icon" aria-hidden="true"><CheckCircle2 size={30} /></span>
            <span className="eyebrow">Lista para descargar</span>
            <strong className="success-total">{money(successInvoice.total, successInvoice.currency)}</strong>
            <p>
              Tu PDF profesional y tu XML UBL 2.1 ya están listos. El correlativo se guardó en el libro
              y no se repetirá.
            </p>
            <div className="success-tags">
              <span>PDF listo</span>
              <span>XML UBL 2.1</span>
              <span>Sin firma digital</span>
            </div>
            <div className="success-actions">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => handleDownload('pdf', successInvoice)}
                disabled={downloading === `pdf-${successInvoice.id}`}
              >
                {downloading === `pdf-${successInvoice.id}` ? <Loader2 size={17} className="spin" /> : <Download size={17} />}
                Descargar PDF
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => handleDownload('xml', successInvoice)}
                disabled={downloading === `xml-${successInvoice.id}`}
              >
                {downloading === `xml-${successInvoice.id}` ? <Loader2 size={17} className="spin" /> : <FileCode2 size={17} />}
                Descargar XML
              </button>
            </div>
            <button
              type="button"
              className="success-detail-link"
              onClick={() => {
                setDetailId(successInvoice.id);
                setSuccessInvoice(null);
              }}
            >
              Ver detalle y marcar estado SUNAT <ChevronRight size={15} />
            </button>
            <p className="success-note">
              <ShieldCheck size={15} /> Siguiente paso: envía el XML por tu PSE/OSE o SUNAT. Conserva el CDR.
            </p>
          </div>
        </Modal>
      )}

      {detailInvoice && (
        <Modal
          title="Detalle de la factura"
          subtitle={`${detailInvoice.fullNumber} · ${detailInvoice.client.name}`}
          onClose={() => setDetailId(null)}
          size="lg"
          footer={(
            <div className="detail-foot">
              <div className="detail-foot-group">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleDownload('pdf', detailInvoice)}
                  disabled={downloading === `pdf-${detailInvoice.id}`}
                >
                  {downloading === `pdf-${detailInvoice.id}` ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                  PDF
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleDownload('xml', detailInvoice)}
                  disabled={downloading === `xml-${detailInvoice.id}`}
                >
                  {downloading === `xml-${detailInvoice.id}` ? <Loader2 size={15} className="spin" /> : <FileCode2 size={15} />}
                  XML UBL 2.1
                </button>
              </div>
              <div className="detail-foot-group">
                {detailInvoice.sunatStatus === 'pendiente' && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => handleStatus(detailInvoice)} disabled={statusBusy}>
                    {statusBusy ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                    Marcar enviada a SUNAT
                  </button>
                )}
                {detailInvoice.sunatStatus === 'enviada' && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => handleStatus(detailInvoice)} disabled={statusBusy}>
                    {statusBusy ? <Loader2 size={15} className="spin" /> : <BadgeCheck size={15} />}
                    Marcar aceptada (CDR)
                  </button>
                )}
                {detailInvoice.sunatStatus === 'aceptada' && (
                  <span className="detail-done"><BadgeCheck size={16} /> Aceptada por SUNAT</span>
                )}
              </div>
            </div>
          )}
        >
          <div className={cx('detail-banner', `detail-banner-${detailInvoice.sunatStatus}`)}>
            <StatusBadge kind="invoice" status={detailInvoice.sunatStatus} />
            <p>{statusNote(detailInvoice)}</p>
          </div>

          <div className="detail-grid">
            <div className="detail-box">
              <span className="detail-label">Emisor</span>
              <strong>{detailInvoice.issuer?.legalName || company.legalName}</strong>
              <span>RUC {detailInvoice.issuer?.ruc || company.ruc}</span>
              <span>{detailInvoice.issuer?.address || company.address}</span>
              <span>{[detailInvoice.issuer?.district, detailInvoice.issuer?.city, detailInvoice.issuer?.region].filter(Boolean).join(', ')}</span>
              {(detailInvoice.issuer?.ubigeo || detailInvoice.issuer?.establishmentCode) && (
                <span>
                  {detailInvoice.issuer?.ubigeo ? `Ubigeo ${detailInvoice.issuer.ubigeo}` : ''}
                  {detailInvoice.issuer?.ubigeo && detailInvoice.issuer?.establishmentCode ? ' · ' : ''}
                  {detailInvoice.issuer?.establishmentCode ? `Est. ${detailInvoice.issuer.establishmentCode}` : ''}
                </span>
              )}
            </div>
            <div className="detail-box">
              <span className="detail-label">Cliente</span>
              <strong>{detailInvoice.client.name}</strong>
              <span>{detailInvoice.client.docType} {detailInvoice.client.docNumber}</span>
              <span>{detailInvoice.client.address || 'Sin dirección registrada'}</span>
              {[detailInvoice.client.district, detailInvoice.client.city, detailInvoice.client.region].filter(Boolean).length > 0 && (
                <span>{[detailInvoice.client.district, detailInvoice.client.city, detailInvoice.client.region].filter(Boolean).join(', ')}</span>
              )}
              {detailInvoice.client.ubigeo && <span>Ubigeo {detailInvoice.client.ubigeo}</span>}
              {detailInvoice.client.email && <span>{detailInvoice.client.email}</span>}
            </div>
          </div>

          <div className="detail-grid detail-grid-three">
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Emisión</span>
              <strong>{formatDateShort(detailInvoice.issueDate)}</strong>
            </div>
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Forma de pago</span>
              <strong>{detailInvoice.paymentMethod === 'credito' ? 'Crédito' : 'Contado'}</strong>
              <span>{detailInvoice.paymentMethod === 'credito' ? `Vence ${formatDateShort(detailInvoice.dueDate)}` : 'Pagado al contado'}</span>
            </div>
            <div className="detail-box detail-box-plain">
              <span className="detail-label">Moneda</span>
              <strong>{detailInvoice.currency === 'USD' ? 'Dólares (USD)' : 'Soles (PEN)'}</strong>
              {detailInvoice.currency === 'USD' && <span>TC {Number(detailInvoice.exchangeRate).toFixed(3)}</span>}
            </div>
          </div>

          <div className="table-wrap detail-table-wrap">
            <table className="data-table detail-lines">
              <thead>
                <tr>
                  <th>Descripción</th>
                  <th className="num-col">Cant.</th>
                  <th className="num-col">V. unitario</th>
                  <th className="num-col">Valor venta</th>
                  <th className="num-col">IGV</th>
                </tr>
              </thead>
              <tbody>
                {detailInvoice.lines.map((line, index) => (
                  <tr key={`${detailInvoice.id}-line-${index}`}>
                    <td>
                      <strong>{line.description}</strong>
                      {line.affectation !== 'gravado' && (
                        <small className="line-affectation">
                          {line.affectation === 'exonerado' ? 'Operación exonerada' : 'Operación inafecta'}
                        </small>
                      )}
                    </td>
                    <td className="num-col">{line.quantity}</td>
                    <td className="num-col">{money(line.unitValue, detailInvoice.currency)}</td>
                    <td className="num-col">{money(line.base, detailInvoice.currency)}</td>
                    <td className="num-col">{money(line.igv, detailInvoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="detail-summary">
            <div className="detail-notes">
              {detailInvoice.notes ? (
                <>
                  <span className="detail-label">Observaciones</span>
                  <p>{detailInvoice.notes}</p>
                </>
              ) : (
                <p className="detail-muted">Esta factura no tiene observaciones.</p>
              )}
              <p className="detail-muted detail-meta">
                Generada el {formatDateShort(String(detailInvoice.createdAt).slice(0, 10))}
                {detailInvoice.currency === 'USD' ? ` · Equivalente en soles: ${money(detailInvoice.totalPen)}` : ''}
              </p>
            </div>
            <div className="detail-totals">
              {detailInvoice.gravadoBase > 0 && (
                <div><span>Op. gravadas</span><span>{money(detailInvoice.gravadoBase, detailInvoice.currency)}</span></div>
              )}
              {detailInvoice.exoneradoBase > 0 && (
                <div><span>Op. exoneradas</span><span>{money(detailInvoice.exoneradoBase, detailInvoice.currency)}</span></div>
              )}
              {detailInvoice.inafectoBase > 0 && (
                <div><span>Op. inafectas</span><span>{money(detailInvoice.inafectoBase, detailInvoice.currency)}</span></div>
              )}
              <div><span>IGV 18%</span><span>{money(detailInvoice.igv, detailInvoice.currency)}</span></div>
              <div className="detail-total"><span>Importe total</span><strong>{money(detailInvoice.total, detailInvoice.currency)}</strong></div>
              {detailInvoice.detraction && (
                <>
                  <div><span>Detracción SPOT 12% (cód. 022)</span><span>- {money(detailInvoice.detraction.amountPen)}</span></div>
                  <div><span>Cuenta BN</span><span>{detailInvoice.detraction.account}</span></div>
                  <div className="detail-net"><span>Neto a cobrar</span><strong>{money(detailInvoice.detraction.pendingAmount, detailInvoice.currency)}</strong></div>
                </>
              )}
            </div>
          </div>

          <Notice tone="info" className="detail-notice">
            <strong>Recuerda:</strong> el XML descargado es una base UBL 2.1 sin firma digital. Debe firmarse y
            enviarse por el SEE del contribuyente, un PSE/OSE autorizado o tu software de facturación.
          </Notice>
        </Modal>
      )}
    </div>
  );
}
