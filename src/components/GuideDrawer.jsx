import { useEffect } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  Clock3,
  ExternalLink,
  FileText,
  Landmark,
  ReceiptText,
  ShieldCheck,
  X,
} from 'lucide-react';
import { LINKS } from '../lib/links.js';

function GuideLink({ href, title, detail }) {
  return (
    <a className="guide-link" href={href} target="_blank" rel="noreferrer">
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <ExternalLink size={15} aria-hidden="true" />
    </a>
  );
}

function GuideStep({ children }) {
  return (
    <li className="guide-check">
      <span className="guide-check-icon" aria-hidden="true">
        <BadgeCheck size={15} />
      </span>
      <span>{children}</span>
    </li>
  );
}

export default function GuideDrawer({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="drawer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="guide-drawer" role="dialog" aria-modal="true" aria-label="Guía SUNAT">
        <header className="guide-head">
          <div className="guide-head-title">
            <span className="guide-head-icon" aria-hidden="true">
              <ShieldCheck size={22} />
            </span>
            <div>
              <span className="eyebrow">Hecho para Perú</span>
              <h2>Guía SUNAT</h2>
              <p>Lo que debes revisar antes de emitir y enviar.</p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar guía SUNAT">
            <X size={19} />
          </button>
        </header>

        <div className="guide-scroll">
          <div className="guide-intro">
            <strong>Cierre prepara. SUNAT valida.</strong>
            <p>
              Esta app calcula, numera y genera tu PDF y tu XML UBL 2.1. La validez tributaria nace
              cuando el comprobante se firma con tu certificado digital y se envía por el canal oficial:
              SEE del contribuyente, SUNAT SOL o un PSE/OSE autorizado.
            </p>
          </div>

          <section className="guide-section">
            <div className="guide-section-title">
              <span className="guide-number">1</span>
              <div>
                <h3>Antes de emitir</h3>
                <p>Requisitos que debes tener listos como emisor electrónico.</p>
              </div>
            </div>
            <ul className="guide-list">
              <GuideStep>RUC activo y con domicilio fiscal <strong>habido</strong>.</GuideStep>
              <GuideStep>Para facturar: afecto a Renta de tercera categoría (Régimen General, RER o MYPE Tributario).</GuideStep>
              <GuideStep>Correo electrónico y <strong>certificado digital</strong>, o vinculación con un PSE autorizado, registrados en SUNAT Operaciones en Línea.</GuideStep>
              <GuideStep>Serie de factura de 4 caracteres que empieza con <strong>F</strong> (por ejemplo, F001) y correlativo desde 1.</GuideStep>
            </ul>
            <div className="guide-links">
              <GuideLink href={LINKS.seeContribuyente} title="SEE del contribuyente" detail="Cómo obtener la calidad de emisor electrónico." />
              <GuideLink href={LINKS.certificado} title="Certificado digital tributario" detail="Información oficial de SUNAT." />
              <GuideLink href={LINKS.pse} title="Proveedores de Servicios Electrónicos" detail="Alternativa para firmar y enviar sin desarrollar tu propio sistema." />
            </div>
          </section>

          <section className="guide-section">
            <div className="guide-section-title">
              <span className="guide-number">2</span>
              <div>
                <h3>Factura electrónica</h3>
                <p>Qué pide SUNAT y cuánto tiempo tienes para enviarla.</p>
              </div>
            </div>
            <ul className="guide-list">
              <GuideStep>Se emite a nombre de un adquirente con <strong>RUC</strong>. No uses factura para un cliente con DNI.</GuideStep>
              <GuideStep>El XML sigue el estándar <strong>UBL 2.1</strong> y debe llevar firma digital del emisor.</GuideStep>
              <GuideStep>Se envía en la fecha de emisión o, como máximo, dentro de los <strong>3 días calendario</strong> siguientes. Lo que cuenta es la fecha de emisión consignada.</GuideStep>
              <GuideStep>La SUNAT responde con una <strong>Constancia de Recepción (CDR)</strong>: aceptada, aceptada con observación o rechazada. Guarda el CDR.</GuideStep>
              <GuideStep>Indica la forma de pago: <strong>contado</strong> o <strong>crédito</strong> con su vencimiento. El IGV general es 18%.</GuideStep>
              <GuideStep>En servicios empresariales (contabilidad, asesoría, auditoría) cuyo total supera <strong>S/ 700</strong>, corresponde la detracción SPOT del <strong>12% · código 022</strong>. El depósito se hace en tu cuenta del Banco de la Nación.</GuideStep>
            </ul>
            <div className="guide-links">
              <GuideLink href={LINKS.guiasCpe} title="Guías y manuales CPE" detail="Estructura XML UBL 2.1 de factura, boleta y notas." />
              <GuideLink href={LINKS.validez} title="Consulta de validez del CPE" detail="Verifica si un comprobante está registrado o informado a SUNAT." />
            </div>
          </section>

          <section className="guide-section">
            <div className="guide-section-title">
              <span className="guide-number">3</span>
              <div>
                <h3>Recibo por honorarios</h3>
                <p>Para personas naturales por servicios independientes de cuarta categoría.</p>
              </div>
            </div>
            <ul className="guide-list">
              <GuideStep>Lo emite una persona natural con RUC que empieza en <strong>10</strong>, desde SUNAT SOL o la APP Personas.</GuideStep>
              <GuideStep>La serie y numeración las asigna SUNAT (por ejemplo, <strong>E001</strong>). En Cierre generas un borrador de control y tu PDF de trabajo.</GuideStep>
              <GuideStep>Si el pagador es agente de retención y el recibo supera <strong>S/ 1,500</strong>, se retiene el <strong>8%</strong> de Rentas de cuarta categoría. Con S/ 1,500 o menos no hay retención.</GuideStep>
              <GuideStep>Tampoco se retiene si el emisor tiene <strong>suspensión vigente</strong> y no supera el límite anual. Para 2026: S/ 48,125 (S/ 38,500 si recibes dietas de directorio o similares).</GuideStep>
            </ul>
            <div className="guide-links">
              <GuideLink href={LINKS.rhe} title="Emitir recibo por honorarios en SUNAT" detail="Acceso directo al sistema oficial con Clave SOL." />
              <GuideLink href={LINKS.rentaCuarta} title="Declaración, retenciones y suspensión" detail="Reglas de cuarta categoría explicadas por SUNAT Personas." />
            </div>
          </section>

          <section className="guide-section">
            <div className="guide-section-title">
              <span className="guide-number">4</span>
              <div>
                <h3>Cómo usar Cierre</h3>
                <p>El paso a paso dentro de esta aplicación.</p>
              </div>
            </div>
            <div className="guide-steps">
              <div>
                <span className="guide-step-icon"><Landmark size={17} /></span>
                <div>
                  <strong>1. Configura tu empresa</strong>
                  <p>Revisa razón social, RUC, domicilio fiscal con ubigeo, cuenta de detracciones y series. Para recibos, crea un perfil con RUC de persona natural (empieza en 10).</p>
                </div>
              </div>
              <div>
                <span className="guide-step-icon"><FileText size={17} /></span>
                <div>
                  <strong>2. Genera y descarga</strong>
                  <p>Las facturas se numeran solas, calculan IGV y salen en PDF y XML. Los recibos calculan la retención del 8% y salen en PDF.</p>
                </div>
              </div>
              <div>
                <span className="guide-step-icon"><Clock3 size={17} /></span>
                <div>
                  <strong>3. Envía y marca el estado</strong>
                  <p>Envía el XML por tu PSE/OSE o SUNAT, guarda el CDR y marca la factura como enviada y luego aceptada. Para el RHE, emítelo en SOL o APP Personas y márcalo como registrado.</p>
                </div>
              </div>
            </div>
          </section>

          <section className="guide-section guide-section-last">
            <div className="guide-section-title">
              <span className="guide-number">5</span>
              <div>
                <h3>Enlaces útiles</h3>
                <p>Todo lo que conviene tener a mano.</p>
              </div>
            </div>
            <div className="guide-links">
              <GuideLink href={LINKS.consultaRuc} title="Consulta RUC" detail="Verifica RUC, razón social, estado y domicilio fiscal." />
              <GuideLink href={LINKS.calendario} title="Cronograma de obligaciones mensuales 2026" detail="Vencimientos según el último dígito de tu RUC." />
              <GuideLink href={LINKS.guiasCpe} title="Guías y manuales de comprobantes electrónicos" detail="Anexos, catálogos y ejemplos publicados por SUNAT." />
            </div>
          </section>

          <p className="guide-foot">
            Información preparada con base en las páginas oficiales de SUNAT consultadas en diciembre de 2026.
            Las reglas pueden cambiar: revisa siempre la norma vigente antes de emitir.
          </p>
        </div>

        <footer className="guide-footer">
          <span><ShieldCheck size={15} /> Cierre no envía comprobantes a SUNAT.</span>
          <a href={LINKS.guiasCpe} target="_blank" rel="noreferrer">
            Ir a SUNAT <ArrowUpRight size={14} />
          </a>
        </footer>
      </aside>
    </div>
  );
}
