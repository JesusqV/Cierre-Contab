import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { initialsOf } from '../lib/format.js';
import {
  ConfirmDialog,
  Field,
  Modal,
  Notice,
} from '../components/ui.jsx';
import RecoveryCodes from '../components/RecoveryCodes.jsx';
import CompanyFields, {
  cleanCompanyPayload,
  emptyCompany,
  validateCompanyForm,
} from '../components/CompanyFields.jsx';

function toForm(company) {
  return {
    legalName: company.legalName || '',
    tradeName: company.tradeName || '',
    ruc: company.ruc || '',
    address: company.address || '',
    district: company.district || '',
    city: company.city || '',
    region: company.region || '',
    ubigeo: company.ubigeo || '',
    establishmentCode: company.establishmentCode || '0000',
    detractionAccount: company.detractionAccount || '',
    phone: company.phone || '',
    email: company.email || '',
    regime: company.regime || 'Régimen General',
    seriesFactura: company.seriesFactura || 'F001',
    seriesRHE: company.seriesRHE || 'E001',
  };
}

export default function Settings({
  data,
  activeCompany,
  onSelectCompany,
  onRefresh,
  notify,
  onResetBook,
  onOpenGuide,
  route,
  onActionConsumed,
}) {
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState(activeCompany.id);
  const [form, setForm] = useState(() => toForm(activeCompany));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [codesOpen, setCodesOpen] = useState(false);
  const [codesList, setCodesList] = useState([]);
  const [codesBusy, setCodesBusy] = useState(false);

  useEffect(() => {
    setCreating(false);
    setSelectedId(activeCompany.id);
    setForm(toForm(activeCompany));
    setErrors({});
    setServerError('');
  }, [activeCompany.id]);

  const selectedCompany = creating ? null : data.companies.find((company) => company.id === selectedId) || activeCompany;

  const handleChange = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setServerError('');
  };

  const startNew = () => {
    setCreating(true);
    setSelectedId('');
    setForm(emptyCompany());
    setErrors({});
    setServerError('');
  };

  useEffect(() => {
    if (route?.action?.type === 'new-company') {
      startNew();
      onActionConsumed();
    }
    // La acción se consume una sola vez por cada navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.nonce]);

  const selectForEdit = (company) => {
    setCreating(false);
    setSelectedId(company.id);
    setForm(toForm(company));
    setErrors({});
    setServerError('');
  };

  const discardChanges = () => {
    setForm(toForm(selectedCompany || activeCompany));
    setErrors({});
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setServerError('');
    const editingId = creating ? null : selectedId;
    const nextErrors = validateCompanyForm(form, data.companies, editingId);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      const payload = cleanCompanyPayload(form);
      if (creating) {
        const saved = await api.createCompany(payload);
        await onRefresh();
        onSelectCompany(saved.id);
        setCreating(false);
        setSelectedId(saved.id);
        setForm(toForm(saved));
        notify('Empresa creada y seleccionada como activa.');
      } else {
        const saved = await api.updateCompany(editingId, payload);
        await onRefresh();
        setForm(toForm(saved));
        notify('Datos de la empresa actualizados. Los comprobantes ya generados conservan su versión original.');
      }
    } catch (error) {
      setServerError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmReset = async () => {
    if (resetText.trim().toUpperCase() !== 'REINICIAR' || resetBusy) return;
    setResetBusy(true);
    setResetError('');
    try {
      await onResetBook();
    } catch (error) {
      setResetError(error.message);
      setResetBusy(false);
    }
  };

  const handleGenerateCodes = async () => {
    if (codesBusy) return;
    setCodesBusy(true);
    try {
      const result = await api.regenerateRecoveryCodes();
      setCodesList(result.recoveryCodes || []);
      setCodesOpen(true);
      onRefresh().catch(() => {});
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setCodesBusy(false);
    }
  };

  const remainingCodes = data.user?.recoveryCodesRemaining ?? 0;

  const dirty = selectedCompany && !creating
    ? JSON.stringify(toForm(selectedCompany)) !== JSON.stringify(form)
    : false;

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">Organización</span>
          <h1>Configuración</h1>
          <p className="page-subtitle">
            Datos de tus empresas, series de comprobantes y seguridad de tu cuenta.
          </p>
        </div>
        <div className="heading-actions">
          <button type="button" className="btn btn-secondary" onClick={startNew}>
            <Plus size={17} /> Nueva empresa
          </button>
        </div>
      </header>

      <div className="settings-layout">
        <aside className="settings-aside">
          <section className="card company-list-card">
            <div className="card-head">
              <div>
                <h2>Empresas en tu libro</h2>
                <p>Cambia de empresa desde aquí o desde la barra superior.</p>
              </div>
            </div>
            <div className="company-list">
              {data.companies.map((company) => {
                const isActive = company.id === activeCompany.id;
                const isSelected = !creating && company.id === selectedId;
                return (
                  <button
                    key={company.id}
                    type="button"
                    className={isSelected ? 'company-list-item is-selected' : 'company-list-item'}
                    onClick={() => selectForEdit(company)}
                    aria-pressed={isSelected}
                  >
                    <span className="company-avatar" style={{ backgroundColor: company.color || '#14263D' }} aria-hidden="true">
                      {initialsOf(company.tradeName || company.legalName)}
                    </span>
                    <span className="company-list-copy">
                      <strong>{company.tradeName || company.legalName}</strong>
                      <small>RUC {company.ruc}</small>
                      <span className="company-tags">
                        <span>{company.seriesFactura}</span>
                        {String(company.ruc).startsWith('10') && <span className="tag-rhe">Emite RHE</span>}
                      </span>
                    </span>
                    {isActive && <span className="active-pill">Activa</span>}
                  </button>
                );
              })}
              <button
                type="button"
                className={creating ? 'company-add is-selected' : 'company-add'}
                onClick={startNew}
              >
                <span className="company-add-icon" aria-hidden="true"><Plus size={17} /></span>
                <span>
                  <strong>Agregar otra empresa</strong>
                  <small>Facturas para otra sociedad o un perfil profesional para RHE.</small>
                </span>
              </button>
            </div>
          </section>

          <section className="settings-note-card">
            <span className="settings-note-icon" aria-hidden="true"><ShieldCheck size={19} /></span>
            <div>
              <strong>Tus datos viven en tu cuenta</strong>
              <p>
                Cada cuenta tiene su propio libro guardado en el programa. Los cambios se guardan solos:
                al volver a entrar verás tus empresas, contactos, facturas, borradores, recibos y gastos.
              </p>
            </div>
          </section>

          <button type="button" className="card guide-promo" onClick={onOpenGuide}>
            <span className="guide-promo-icon" aria-hidden="true"><BookOpen size={19} /></span>
            <span>
              <strong>Guía SUNAT</strong>
              <small>Requisitos, plazos y enlaces oficiales para emitir sin dudas.</small>
            </span>
            <span className="guide-promo-arrow" aria-hidden="true">→</span>
          </button>
        </aside>

        <div className="settings-main">
          <section className="card settings-form-card">
            <div className="card-head">
              <div className="settings-form-title">
                <span className="settings-form-icon" aria-hidden="true"><Building2 size={19} /></span>
                <div>
                  <h2>{creating ? 'Nueva empresa' : 'Datos de la empresa'}</h2>
                  <p>
                    {creating
                      ? 'Completa los datos. Podrás cambiarlos cuando quieras.'
                      : `Editando ${selectedCompany?.tradeName || selectedCompany?.legalName}`}
                  </p>
                </div>
              </div>
              {!creating && selectedCompany && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onSelectCompany(selectedCompany.id)}
                  disabled={selectedCompany.id === activeCompany.id}
                >
                  {selectedCompany.id === activeCompany.id ? 'Empresa activa' : 'Usar como activa'}
                </button>
              )}
            </div>

            {serverError && <Notice tone="warn">{serverError}</Notice>}

            <form onSubmit={handleSubmit} noValidate>
              <CompanyFields value={form} onChange={handleChange} errors={errors} />

              <div className="settings-form-actions">
                <div className="settings-form-buttons">
                  {creating ? (
                    <button type="button" className="btn btn-ghost" onClick={() => selectForEdit(activeCompany)} disabled={saving}>
                      Cancelar
                    </button>
                  ) : (
                    <button type="button" className="btn btn-ghost" onClick={discardChanges} disabled={!dirty || saving}>
                      Descartar cambios
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary" disabled={saving || (!creating && !dirty)}>
                    {saving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                    {saving ? 'Guardando…' : creating ? 'Crear empresa' : 'Guardar cambios'}
                  </button>
                </div>
                <p className="settings-form-hint">
                  {creating
                    ? 'Las series sugeridas son F001 para facturas y E001 para recibos.'
                    : 'Los cambios aplican a los próximos comprobantes; los ya generados no se alteran.'}
                </p>
              </div>
            </form>
          </section>

          <section className="card settings-security-card">
            <div className="danger-copy">
              <span className="danger-icon" aria-hidden="true"><KeyRound size={19} /></span>
              <div>
                <h2>Seguridad de tu cuenta</h2>
                <p>
                  Cuenta: <strong>{data.user?.email}</strong>.{' '}
                  {remainingCodes > 0
                    ? `Te quedan ${remainingCodes} ${remainingCodes === 1 ? 'código de recuperación sin usar' : 'códigos de recuperación sin usar'}.`
                    : 'No te quedan códigos de recuperación disponibles.'}
                  {' '}Si olvidas tu contraseña, puedes entrar con un código o recuperarla por correo.
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-secondary" onClick={handleGenerateCodes} disabled={codesBusy}>
              {codesBusy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />}
              {codesBusy ? 'Generando…' : 'Generar códigos nuevos'}
            </button>
          </section>

          <section className="card danger-card">
            <div className="danger-copy">
              <span className="danger-icon" aria-hidden="true"><AlertTriangle size={19} /></span>
              <div>
                <h2>Reiniciar el libro</h2>
                <p>
                  Borra de tu cuenta todas las empresas, contactos, facturas, borradores, recibos y gastos.
                  Úsalo solo si quieres empezar de cero o si cargaste los datos de ejemplo y ya no los necesitas.
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-danger-outline" onClick={() => { setResetOpen(true); setResetText(''); setResetError(''); }}>
              <RotateCcw size={16} /> Reiniciar todo…
            </button>
          </section>
        </div>
      </div>

      {codesOpen && (
        <Modal
          title="Tus nuevos códigos de recuperación"
          subtitle="Reemplazan a los códigos anteriores. Guarda esta lista: no volveremos a mostrarla."
          onClose={() => setCodesOpen(false)}
          footer={(
            <button type="button" className="btn btn-primary" onClick={() => setCodesOpen(false)}>
              Listo, ya los guardé
            </button>
          )}
        >
          <RecoveryCodes codes={codesList} />
        </Modal>
      )}

      {resetOpen && (
        <ConfirmDialog
          title="Reiniciar el libro completo"
          confirmLabel="Borrar todo y reiniciar"
          onCancel={() => (resetBusy ? null : setResetOpen(false))}
          onConfirm={confirmReset}
          loading={resetBusy}
          confirmDisabled={resetText.trim().toUpperCase() !== 'REINICIAR'}
        >
          <p>
            Se borrarán <strong>todas las empresas, contactos, facturas, borradores, recibos y gastos</strong> guardados
            en tu cuenta. Esta acción no se puede deshacer.
          </p>
          {resetError && <Notice tone="warn">{resetError}</Notice>}
          <Field label="Escribe REINICIAR para confirmar" required>
            <input
              type="text"
              value={resetText}
              onChange={(event) => setResetText(event.target.value)}
              placeholder="REINICIAR"
              autoComplete="off"
              disabled={resetBusy}
            />
          </Field>
          <p className="confirm-muted">
            Después podrás crear tu primera empresa o cargar los datos de ejemplo desde la pantalla de inicio.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
