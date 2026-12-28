import { isValidRuc } from '../../shared/calculations.js';
import { REGIME_OPTIONS } from '../lib/format.js';
import { Field } from './ui.jsx';

export function emptyCompany() {
  return {
    legalName: '',
    tradeName: '',
    ruc: '',
    address: '',
    district: '',
    city: '',
    region: '',
    ubigeo: '',
    establishmentCode: '0000',
    detractionAccount: '',
    phone: '',
    email: '',
    regime: 'Régimen General',
    seriesFactura: 'F001',
    seriesRHE: 'E001',
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCompanyForm(values, companies = [], editingId = null) {
  const errors = {};
  const legalName = String(values.legalName || '').trim();
  if (legalName.length < 2) errors.legalName = 'Ingresa la razón social o el nombre de la empresa.';

  const ruc = String(values.ruc || '').replace(/\s/g, '');
  if (!isValidRuc(ruc)) {
    errors.ruc = 'RUC inválido. Debe tener 11 dígitos y el dígito verificador correcto.';
  } else if (companies.some((company) => company.ruc === ruc && company.id !== editingId)) {
    errors.ruc = 'Ya existe una empresa con ese RUC en tu libro.';
  }

  if (String(values.address || '').trim().length < 5) {
    errors.address = 'Ingresa el domicilio fiscal.';
  }
  if (!String(values.district || '').trim()) errors.district = 'Indica el distrito.';
  if (!String(values.city || '').trim()) errors.city = 'Indica la provincia.';
  if (!String(values.region || '').trim()) errors.region = 'Indica el departamento.';
  if (!/^\d{6}$/.test(String(values.ubigeo || '').trim())) {
    errors.ubigeo = 'Ingresa el ubigeo de 6 dígitos (por ejemplo, 150131).';
  }
  const establishmentCode = String(values.establishmentCode || '').trim() || '0000';
  if (!/^\d{4}$/.test(establishmentCode)) {
    errors.establishmentCode = 'Usa 4 dígitos. Para el local principal, 0000.';
  }
  const detractionAccount = String(values.detractionAccount || '').trim();
  if (detractionAccount && !/^[0-9][0-9\-\s]{5,29}$/.test(detractionAccount)) {
    errors.detractionAccount = 'Revisa el número de cuenta del Banco de la Nación.';
  }

  const email = String(values.email || '').trim();
  if (email && !EMAIL_RE.test(email)) errors.email = 'Revisa el formato del correo.';

  const seriesFactura = String(values.seriesFactura || '').trim().toUpperCase();
  if (!/^F[0-9A-Z]{3}$/.test(seriesFactura)) {
    errors.seriesFactura = 'Usa 4 caracteres y empieza con F (ejemplo: F001).';
  }
  const seriesRHE = String(values.seriesRHE || '').trim().toUpperCase();
  if (!/^E[0-9A-Z]{3}$/.test(seriesRHE)) {
    errors.seriesRHE = 'Usa 4 caracteres y empieza con E (ejemplo: E001).';
  }
  return errors;
}

export function cleanCompanyPayload(values) {
  return {
    ...values,
    ruc: String(values.ruc || '').replace(/\s/g, ''),
    seriesFactura: String(values.seriesFactura || '').trim().toUpperCase(),
    seriesRHE: String(values.seriesRHE || '').trim().toUpperCase(),
  };
}

export default function CompanyFields({ value, onChange, errors = {} }) {
  return (
    <div className="form-grid">
      <Field label="Razón social o nombre completo" required error={errors.legalName} className="field-span-2">
        <input
          type="text"
          value={value.legalName}
          onChange={(event) => onChange('legalName', event.target.value)}
          placeholder="Ej.: Estudio Contable Pérez S.A.C."
          autoComplete="organization"
          aria-invalid={Boolean(errors.legalName)}
        />
      </Field>

      <Field
        label="Nombre comercial"
        hint="Es el nombre con el que atiendes a tus clientes. Si lo dejas vacío, usamos la razón social."
        error={errors.tradeName}
        className="field-span-2"
      >
        <input
          type="text"
          value={value.tradeName}
          onChange={(event) => onChange('tradeName', event.target.value)}
          placeholder="Ej.: Pérez Contadores"
          autoComplete="off"
        />
      </Field>

      <Field
        label="RUC"
        required
        error={errors.ruc}
        hint="11 dígitos. Para recibos por honorarios usa un RUC de persona natural que empiece en 10."
      >
        <input
          type="text"
          inputMode="numeric"
          value={value.ruc}
          onChange={(event) => onChange('ruc', event.target.value.replace(/[^\d]/g, '').slice(0, 11))}
          placeholder="20123456789"
          autoComplete="off"
          aria-invalid={Boolean(errors.ruc)}
        />
      </Field>

      <Field label="Régimen tributario" error={errors.regime}>
        <select value={value.regime} onChange={(event) => onChange('regime', event.target.value)}>
          {REGIME_OPTIONS.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </Field>

      <Field label="Domicilio fiscal" required error={errors.address} className="field-span-2">
        <input
          type="text"
          value={value.address}
          onChange={(event) => onChange('address', event.target.value)}
          placeholder="Av. / Jr. / Calle, número, departamento u oficina"
          autoComplete="street-address"
          aria-invalid={Boolean(errors.address)}
        />
      </Field>

      <Field label="Distrito" required error={errors.district}>
        <input
          type="text"
          value={value.district}
          onChange={(event) => onChange('district', event.target.value)}
          placeholder="Ej.: San Isidro"
          aria-invalid={Boolean(errors.district)}
        />
      </Field>

      <Field label="Provincia" required error={errors.city}>
        <input
          type="text"
          value={value.city}
          onChange={(event) => onChange('city', event.target.value)}
          placeholder="Ej.: Lima"
          aria-invalid={Boolean(errors.city)}
        />
      </Field>

      <Field label="Departamento" required error={errors.region}>
        <input
          type="text"
          value={value.region}
          onChange={(event) => onChange('region', event.target.value)}
          placeholder="Ej.: Lima"
          aria-invalid={Boolean(errors.region)}
        />
      </Field>

      <Field
        label="Ubigeo"
        required
        error={errors.ubigeo}
        hint="6 dígitos del distrito. Ej.: 150131 (San Isidro)."
      >
        <input
          type="text"
          inputMode="numeric"
          value={value.ubigeo}
          onChange={(event) => onChange('ubigeo', event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          placeholder="150131"
          autoComplete="off"
          aria-invalid={Boolean(errors.ubigeo)}
        />
      </Field>

      <Field
        label="Código de establecimiento"
        required
        error={errors.establishmentCode}
        hint="4 dígitos. El local principal es 0000."
      >
        <input
          type="text"
          inputMode="numeric"
          value={value.establishmentCode}
          onChange={(event) => onChange('establishmentCode', event.target.value.replace(/[^\d]/g, '').slice(0, 4))}
          placeholder="0000"
          autoComplete="off"
          aria-invalid={Boolean(errors.establishmentCode)}
        />
      </Field>

      <Field label="Teléfono" error={errors.phone}>
        <input
          type="text"
          value={value.phone}
          onChange={(event) => onChange('phone', event.target.value)}
          placeholder="Ej.: (01) 421 9080"
          autoComplete="tel"
        />
      </Field>

      <Field label="Correo electrónico" error={errors.email} className="field-span-2">
        <input
          type="email"
          value={value.email}
          onChange={(event) => onChange('email', event.target.value)}
          placeholder="contacto@tuestudio.pe"
          autoComplete="email"
          aria-invalid={Boolean(errors.email)}
        />
      </Field>

      <Field
        label="Cuenta de detracciones (Banco de la Nación)"
        error={errors.detractionAccount}
        hint="Opcional. Se usa en facturas con detracción SPOT (código 022) cuando el total supera S/ 700."
        className="field-span-2"
      >
        <input
          type="text"
          value={value.detractionAccount}
          onChange={(event) => onChange('detractionAccount', event.target.value)}
          placeholder="00-123-456789"
          autoComplete="off"
          aria-invalid={Boolean(errors.detractionAccount)}
        />
      </Field>

      <Field
        label="Serie de facturas"
        required
        error={errors.seriesFactura}
        hint="4 caracteres, empieza con F. SUNAT sugiere F001."
      >
        <input
          type="text"
          value={value.seriesFactura}
          onChange={(event) => onChange('seriesFactura', event.target.value.toUpperCase().slice(0, 4))}
          placeholder="F001"
          autoComplete="off"
          aria-invalid={Boolean(errors.seriesFactura)}
        />
      </Field>

      <Field
        label="Serie de recibos (RHE)"
        required
        error={errors.seriesRHE}
        hint="4 caracteres, empieza con E. Ejemplo: E001."
      >
        <input
          type="text"
          value={value.seriesRHE}
          onChange={(event) => onChange('seriesRHE', event.target.value.toUpperCase().slice(0, 4))}
          placeholder="E001"
          autoComplete="off"
          aria-invalid={Boolean(errors.seriesRHE)}
        />
      </Field>
    </div>
  );
}
