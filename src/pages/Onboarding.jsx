import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  ReceiptText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { Notice } from '../components/ui.jsx';
import CompanyFields, {
  cleanCompanyPayload,
  emptyCompany,
  validateCompanyForm,
} from '../components/CompanyFields.jsx';

export default function Onboarding({ onCreated, onLoadDemo }) {
  const [values, setValues] = useState(emptyCompany);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const handleChange = (field, value) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError('');
    const nextErrors = validateCompanyForm(values, []);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      const company = await api.createCompany(cleanCompanyPayload(values));
      await onCreated(company);
    } catch (error) {
      setServerError(error.message);
      setSaving(false);
    }
  };

  const handleDemo = async () => {
    setServerError('');
    setLoadingDemo(true);
    try {
      await onLoadDemo();
    } catch (error) {
      setServerError(error.message);
      setLoadingDemo(false);
    }
  };

  return (
    <div className="onboarding">
      <section className="onboarding-side">
        <div className="onboarding-brand">
          <span className="brand-mark brand-mark-light">C<i>.</i></span>
          <div>
            <strong>Cierre</strong>
            <span>contabilidad · perú</span>
          </div>
        </div>

        <div className="onboarding-pitch">
          <span className="eyebrow eyebrow-light">Tu libro contable, sin enredos</span>
          <h1>Empieza con la empresa que vas a llevar.</h1>
          <p>
            Facturas, recibos por honorarios, gastos e IGV en un solo lugar.
            Tú generas y descargas; Cierre se encarga de las cuentas.
          </p>
          <ul className="onboarding-benefits">
            <li>
              <span><FileText size={18} /></span>
              <div>
                <strong>Facturas listas para descargar</strong>
                <p>Numeración automática, IGV 18%, PDF profesional y XML UBL 2.1.</p>
              </div>
            </li>
            <li>
              <span><ReceiptText size={18} /></span>
              <div>
                <strong>Recibos con retención del 8%</strong>
                <p>Calcula el neto a recibir según el monto y la suspensión vigente.</p>
              </div>
            </li>
            <li>
              <span><ShieldCheck size={18} /></span>
              <div>
                <strong>Guía SUNAT incorporada</strong>
                <p>Revisa requisitos, plazos y enlaces oficiales sin salir de la app.</p>
              </div>
            </li>
          </ul>
        </div>

        <p className="onboarding-quote">
          “Las cuentas claras también se ven bonitas.”
        </p>
      </section>

      <section className="onboarding-main">
        <div className="onboarding-card">
          <span className="eyebrow">Primer paso</span>
          <h2>Registra tu primera empresa</h2>
          <p className="onboarding-lead">
            Usaremos estos datos en tus comprobantes. Puedes cambiarlos o agregar más empresas después.
          </p>

          {serverError && <Notice tone="warn">{serverError}</Notice>}

          <form onSubmit={handleSubmit} noValidate>
            <CompanyFields value={values} onChange={handleChange} errors={errors} />
            <div className="onboarding-actions">
              <span className="onboarding-note">
                <CheckCircle2 size={15} /> Tus datos quedan guardados en tu cuenta.
              </span>
              <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                {saving ? <Loader2 size={18} className="spin" /> : null}
                {saving ? 'Creando tu libro…' : 'Crear mi libro'}
                {!saving && <ArrowRight size={17} />}
              </button>
            </div>
          </form>

          <div className="onboarding-demo">
            <div>
              <strong>¿Prefieres verlo primero con ejemplos?</strong>
              <p>Carga un estudio contable de muestra con facturas, recibos y gastos.</p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={handleDemo} disabled={loadingDemo}>
              {loadingDemo ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {loadingDemo ? 'Cargando…' : 'Ver datos de ejemplo'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
