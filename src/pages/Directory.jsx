import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { validateDocument } from '../../shared/calculations.js';
import { api } from '../lib/api.js';
import { LINKS } from '../lib/links.js';
import { formatDateShort, initialsOf } from '../lib/format.js';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  Notice,
} from '../components/ui.jsx';

function emptyForm() {
  return {
    docType: 'RUC',
    docNumber: '',
    name: '',
    address: '',
    email: '',
    phone: '',
    ubigeo: '',
    district: '',
    city: '',
    region: '',
  };
}

function ClientModal({ client, clients, companyId, onClose, onSaved, notify }) {
  const editing = Boolean(client);
  const [form, setForm] = useState(() => (client ? {
    docType: client.docType,
    docNumber: client.docNumber,
    name: client.name,
    address: client.address || '',
    email: client.email || '',
    phone: client.phone || '',
    ubigeo: client.ubigeo || '',
    district: client.district || '',
    city: client.city || '',
    region: client.region || '',
  } : emptyForm()));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const isComplete = form.docType === 'RUC' ? form.docNumber.length === 11 : form.docNumber.length === 8;
  const docError = errors.docNumber
    || (isComplete && !validateDocument(form.docType, form.docNumber)
      ? (form.docType === 'RUC' ? 'RUC inválido. Revisa los 11 dígitos.' : 'El DNI debe tener 8 dígitos.')
      : '');

  const update = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: '', form: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!validateDocument(form.docType, form.docNumber)) {
      nextErrors.docNumber = form.docType === 'RUC' ? 'RUC inválido. Revisa los 11 dígitos.' : 'El DNI debe tener 8 dígitos.';
    }
    if (form.name.trim().length < 2) nextErrors.name = 'Ingresa el nombre o la razón social.';
    const duplicate = clients.some((item) => item.id !== client?.id && item.docType === form.docType && item.docNumber === form.docNumber);
    if (!nextErrors.docNumber && duplicate) nextErrors.docNumber = `Ya existe un contacto con ${form.docType} ${form.docNumber}.`;
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = 'Revisa el formato del correo.';
    if (form.ubigeo.trim() && !/^\d{6}$/.test(form.ubigeo.trim())) nextErrors.ubigeo = 'El ubigeo debe tener 6 dígitos (por ejemplo, 150131).';
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const payload = {
        docType: form.docType,
        docNumber: form.docNumber,
        name: form.name,
        address: form.address,
        email: form.email,
        phone: form.phone,
        ubigeo: form.ubigeo,
        district: form.district,
        city: form.city,
        region: form.region,
        companyId,
      };
      if (editing) await api.updateClient(client.id, payload);
      else await api.createClient(payload);
      await onSaved();
      notify(editing ? 'Contacto actualizado.' : 'Contacto agregado al directorio.');
      onClose();
    } catch (error) {
      setErrors({ form: error.message });
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? 'Editar contacto' : 'Nuevo contacto'}
      subtitle="Los cambios se usan en los próximos comprobantes. Los ya generados conservan sus datos."
      onClose={saving ? undefined : onClose}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate className="modal-form">
        {errors.form && <Notice tone="warn">{errors.form}</Notice>}
        <div className="form-grid">
          <Field label="Tipo de documento" required>
            <select
              value={form.docType}
              onChange={(event) => {
                update('docType', event.target.value);
                update('docNumber', '');
              }}
            >
              <option value="RUC">RUC</option>
              <option value="DNI">DNI</option>
            </select>
          </Field>
          <Field label="Número de documento" required error={docError}>
            <input
              type="text"
              inputMode="numeric"
              value={form.docNumber}
              onChange={(event) => update('docNumber', event.target.value.replace(/[^\d]/g, '').slice(0, form.docType === 'RUC' ? 11 : 8))}
              placeholder={form.docType === 'RUC' ? '20123456789' : '45678912'}
              aria-invalid={Boolean(docError)}
            />
          </Field>
          {form.docType === 'RUC' && (
            <div className="field-span-2 field-link-row">
              <a className="text-link" href={LINKS.consultaRuc} target="_blank" rel="noreferrer">
                Verificar RUC en SUNAT <ExternalLink size={13} />
              </a>
              <span>La consulta oficial te muestra razón social, estado y domicilio.</span>
            </div>
          )}
          <Field label="Nombre o razón social" required error={errors.name} className="field-span-2">
            <input
              type="text"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Ej.: Inversiones del Pacífico S.A.C."
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label="Correo electrónico" error={errors.email}>
            <input
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="contacto@empresa.pe"
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
          <Field label="Teléfono">
            <input
              type="text"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="Ej.: (01) 421 9080"
            />
          </Field>
          <Field
            label="Dirección fiscal"
            hint="Opcional. Si la registras, se incluye en el XML de la factura."
            className="field-span-2"
          >
            <input
              type="text"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              placeholder="Av. / Jr. / Calle, número, distrito, ciudad"
            />
          </Field>
          <Field
            label="Ubigeo"
            hint="Opcional. 6 dígitos del distrito. Ej.: 150136 (San Miguel)."
            error={errors.ubigeo}
          >
            <input
              type="text"
              inputMode="numeric"
              value={form.ubigeo}
              onChange={(event) => update('ubigeo', event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              placeholder="150136"
              autoComplete="off"
              aria-invalid={Boolean(errors.ubigeo)}
            />
          </Field>
          <Field label="Distrito" hint="Opcional.">
            <input
              type="text"
              value={form.district}
              onChange={(event) => update('district', event.target.value)}
              placeholder="Ej.: San Miguel"
            />
          </Field>
          <Field label="Provincia" hint="Opcional.">
            <input
              type="text"
              value={form.city}
              onChange={(event) => update('city', event.target.value)}
              placeholder="Ej.: Lima"
            />
          </Field>
          <Field label="Departamento" hint="Opcional.">
            <input
              type="text"
              value={form.region}
              onChange={(event) => update('region', event.target.value)}
              placeholder="Ej.: Lima"
            />
          </Field>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : null}
            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Agregar contacto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Directory({ data, company, onRefresh, notify, route, onActionConsumed }) {
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (route.action?.type === 'new-client') {
      setModal({ client: null });
      onActionConsumed();
    }
    // La acción se consume una sola vez por cada navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.nonce]);

  const usage = useMemo(() => {
    const counts = {};
    data.invoices.forEach((invoice) => {
      counts[invoice.clientId] = (counts[invoice.clientId] || 0) + 1;
    });
    data.receipts.forEach((receipt) => {
      counts[receipt.clientId] = (counts[receipt.clientId] || 0) + 1;
    });
    return counts;
  }, [data.invoices, data.receipts]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return data.clients
      .filter((client) => !term
        || client.name.toLowerCase().includes(term)
        || client.docNumber.includes(term)
        || (client.email || '').toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [data.clients, search]);

  const requestDelete = (client) => {
    const used = usage[client.id] || 0;
    if (used > 0) {
      notify(`No se puede eliminar: ${client.name} tiene ${used} ${used === 1 ? 'comprobante asociado' : 'comprobantes asociados'}.`, 'error');
      return;
    }
    setDeleting(client);
  };

  const handleDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api.deleteClient(deleting.id, company.id);
      await onRefresh();
      setDeleting(null);
      notify('Contacto eliminado del directorio.');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">Clientes y proveedores</span>
          <h1>Directorio</h1>
          <p className="page-subtitle">
            Guarda tus contactos una vez y reutilízalos en facturas y recibos. Valida su RUC o DNI antes de emitir.
          </p>
        </div>
        <div className="heading-actions">
          <button type="button" className="btn btn-primary" onClick={() => setModal({ client: null })}>
            <Plus size={17} /> Nuevo contacto
          </button>
        </div>
      </header>

      <section className="card list-card">
        <div className="list-toolbar">
          <div className="search-box">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre, RUC, DNI o correo…"
              aria-label="Buscar contactos"
            />
          </div>
          <span className="toolbar-hint"><Users size={15} /> {data.clients.length} contactos</span>
        </div>

        {data.clients.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Tu directorio está vacío"
            text="Agrega a tus clientes y proveedores para emitir comprobantes más rápido."
            action={(
              <button type="button" className="btn btn-primary" onClick={() => setModal({ client: null })}>
                <Plus size={17} /> Nuevo contacto
              </button>
            )}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            compact
            icon={Search}
            title="No encontramos contactos"
            text="Prueba con otro nombre, documento o correo."
            action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setSearch('')}>Limpiar búsqueda</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table list-table directory-table">
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Nombre o razón social</th>
                  <th>Contacto</th>
                  <th>Dirección</th>
                  <th>Uso</th>
                  <th className="actions-col"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client) => {
                  const used = usage[client.id] || 0;
                  return (
                    <tr key={client.id} className="clickable-row" onClick={() => setModal({ client })}>
                      <td>
                        <span className={client.docType === 'RUC' ? 'tag tag-navy' : 'tag tag-teal'}>{client.docType}</span>
                        <span className="doc-number">{client.docNumber}</span>
                      </td>
                      <td>
                        <div className="doc-cell">
                          <span className="client-avatar" aria-hidden="true">{initialsOf(client.name)}</span>
                          <div>
                            <strong>{client.name}</strong>
                            <small>Desde {formatDateShort(String(client.createdAt).slice(0, 10))}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="party-name">
                          {client.email ? <strong className="contact-value">{client.email}</strong> : <small>Sin correo</small>}
                          <small>{client.phone || 'Sin teléfono'}</small>
                        </div>
                      </td>
                      <td className="address-cell">{client.address || <span className="muted-text">Sin dirección</span>}</td>
                      <td>
                        <span className={used > 0 ? 'usage-pill' : 'usage-pill is-empty'}>
                          {used > 0 ? `${used} ${used === 1 ? 'comprobante' : 'comprobantes'}` : 'Sin uso'}
                        </span>
                      </td>
                      <td className="actions-col">
                        <div className="row-actions">
                          {client.docType === 'RUC' && (
                            <a
                              className="icon-btn sm"
                              href={LINKS.consultaRuc}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(event) => event.stopPropagation()}
                              aria-label={`Consultar RUC de ${client.name} en SUNAT`}
                              title="Consultar RUC en SUNAT"
                            >
                              <ExternalLink size={15} />
                            </a>
                          )}
                          <button
                            type="button"
                            className="icon-btn sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              setModal({ client });
                            }}
                            aria-label={`Editar ${client.name}`}
                            title="Editar contacto"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className={used > 0 ? 'icon-btn sm is-locked' : 'icon-btn sm danger'}
                            onClick={(event) => {
                              event.stopPropagation();
                              requestDelete(client);
                            }}
                            aria-label={`Eliminar ${client.name}`}
                            title={used > 0 ? 'Tiene comprobantes asociados' : 'Eliminar contacto'}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <ClientModal
          client={modal.client}
          clients={data.clients}
          companyId={company.id}
          onClose={() => setModal(null)}
          onSaved={onRefresh}
          notify={notify}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="¿Eliminar este contacto?"
          confirmLabel="Eliminar contacto"
          onCancel={() => (deleteBusy ? null : setDeleting(null))}
          onConfirm={handleDelete}
          loading={deleteBusy}
        >
          <p>
            Se quitará a <strong>{deleting.name}</strong> ({deleting.docType} {deleting.docNumber}) del directorio.
          </p>
          <p className="confirm-muted">Solo se puede eliminar si no tiene comprobantes asociados.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
