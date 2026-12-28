import {
  calcInvoice,
  calcReceipt,
  nextCorrelative,
  round2,
} from '../shared/calculations.js';

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function pad(value, length = 2) {
  return String(value).padStart(length, '0');
}

function isoDate(year, monthIndex, day) {
  const date = new Date(year, monthIndex, day, 12, 0, 0);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  return isoDate(year, month - 1, day + days);
}

function issuerSnapshot(company) {
  return {
    ruc: company.ruc,
    legalName: company.legalName,
    tradeName: company.tradeName,
    address: company.address,
    district: company.district,
    city: company.city,
    region: company.region,
    ubigeo: company.ubigeo,
    establishmentCode: company.establishmentCode || '0000',
    detractionAccount: company.detractionAccount || '',
    phone: company.phone,
    email: company.email,
  };
}

function clientSnapshot(client) {
  return {
    docType: client.docType,
    docNumber: client.docNumber,
    name: client.name,
    address: client.address,
    email: client.email,
    phone: client.phone || '',
    ubigeo: client.ubigeo || '',
    district: client.district || '',
    city: client.city || '',
    region: client.region || '',
  };
}

// Construye un libro de demostración con fechas relativas al mes actual.
export function buildSeed(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();

  function inMonth(offset, day) {
    const target = new Date(year, month + offset, 1, 12, 0, 0);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    let useDay = Math.min(day, lastDay);
    if (offset === 0) useDay = Math.min(useDay, Math.max(1, today));
    return isoDate(target.getFullYear(), target.getMonth(), useDay);
  }

  function monthLabel(offset) {
    const target = new Date(year, month + offset, 1, 12, 0, 0);
    return `${MONTHS[target.getMonth()]} de ${target.getFullYear()}`;
  }

  const companies = [
    {
      id: 'cmp-valdivia',
      ruc: '20612345679',
      legalName: 'Valdivia & Asociados Contadores S.A.C.',
      tradeName: 'Valdivia Contadores',
      address: 'Av. Javier Prado Este 2450, Of. 502',
      district: 'San Isidro',
      city: 'Lima',
      region: 'Lima',
      ubigeo: '150131',
      establishmentCode: '0000',
      detractionAccount: '00-123-456789',
      phone: '(01) 421 9080',
      email: 'contacto@valdiviacontadores.pe',
      regime: 'Régimen General',
      seriesFactura: 'F001',
      seriesRHE: 'E001',
      color: '#C7452D',
      createdAt: `${inMonth(-7, 2)}T14:00:00.000Z`,
    },
    {
      id: 'cmp-lucia',
      ruc: '10481237560',
      legalName: 'Lucía Valdivia Campos',
      tradeName: 'Lucía Valdivia · Asesoría contable',
      address: 'Calle Los Manzanos 184, Dpto. 302',
      district: 'Santiago de Surco',
      city: 'Lima',
      region: 'Lima',
      ubigeo: '150140',
      establishmentCode: '0000',
      detractionAccount: '00-456-789012',
      phone: '999 888 777',
      email: 'lucia@valdiviacontadores.pe',
      regime: 'Régimen General',
      seriesFactura: 'F001',
      seriesRHE: 'E001',
      color: '#0E6B5C',
      createdAt: `${inMonth(-7, 2)}T14:05:00.000Z`,
    },
  ];

  const clients = [
    {
      id: 'cli-andinas',
      docType: 'RUC',
      docNumber: '20547896328',
      name: 'Inversiones Andinas del Sur S.A.C.',
      address: 'Av. La Marina 1234, San Miguel, Lima',
      ubigeo: '150136',
      district: 'San Miguel',
      city: 'Lima',
      region: 'Lima',
      email: 'tesoreria@andinasdelsur.pe',
      phone: '(01) 452 8810',
      createdAt: `${inMonth(-8, 4)}T15:00:00.000Z`,
    },
    {
      id: 'cli-clinica',
      docType: 'RUC',
      docNumber: '20481237565',
      name: 'Clínica San Gabriel E.I.R.L.',
      address: 'Jr. Las Camelias 320, Jesús María, Lima',
      ubigeo: '150113',
      district: 'Jesús María',
      city: 'Lima',
      region: 'Lima',
      email: 'administracion@clinicasangabriel.pe',
      phone: '(01) 461 2045',
      createdAt: `${inMonth(-8, 4)}T15:05:00.000Z`,
    },
    {
      id: 'cli-textiles',
      docType: 'RUC',
      docNumber: '20601457891',
      name: 'Textiles Huancayo S.A.C.',
      address: 'Av. Ferrocarril 560, Huancayo, Junín',
      ubigeo: '120101',
      district: 'Huancayo',
      city: 'Huancayo',
      region: 'Junín',
      email: 'contabilidad@textileshuancayo.pe',
      phone: '(064) 421 880',
      createdAt: `${inMonth(-8, 4)}T15:10:00.000Z`,
    },
    {
      id: 'cli-cooperativa',
      docType: 'RUC',
      docNumber: '20336547891',
      name: 'Cooperativa Agraria Valle Verde',
      address: 'Carretera Central Km 28, Lurigancho, Lima',
      ubigeo: '150118',
      district: 'Lurigancho',
      city: 'Lima',
      region: 'Lima',
      email: 'administracion@valleverde.coop.pe',
      phone: '(01) 371 5590',
      createdAt: `${inMonth(-8, 4)}T15:15:00.000Z`,
    },
    {
      id: 'cli-andes-export',
      docType: 'RUC',
      docNumber: '20609876540',
      name: 'Andes Export S.A.C.',
      address: 'Av. El Derby 250, Of. 801, Santiago de Surco, Lima',
      ubigeo: '150140',
      district: 'Santiago de Surco',
      city: 'Lima',
      region: 'Lima',
      email: 'finanzas@andesexport.pe',
      phone: '(01) 615 7700',
      createdAt: `${inMonth(-8, 4)}T15:20:00.000Z`,
    },
    {
      id: 'cli-diego',
      docType: 'DNI',
      docNumber: '45678912',
      name: 'Diego Ramírez Soto',
      address: 'Av. Brasil 1120, Jesús María, Lima',
      ubigeo: '150113',
      district: 'Jesús María',
      city: 'Lima',
      region: 'Lima',
      email: 'diego.ramirez@correo.pe',
      phone: '987 654 321',
      createdAt: `${inMonth(-8, 4)}T15:25:00.000Z`,
    },
    {
      id: 'cli-mariana',
      docType: 'DNI',
      docNumber: '70123456',
      name: 'Mariana Torres Quispe',
      address: 'Calle Los Pinos 145, Pueblo Libre, Lima',
      ubigeo: '150121',
      district: 'Pueblo Libre',
      city: 'Lima',
      region: 'Lima',
      email: 'mariana.torres@correo.pe',
      phone: '998 112 233',
      createdAt: `${inMonth(-8, 4)}T15:30:00.000Z`,
    },
  ];

  const companyById = Object.fromEntries(companies.map((company) => [company.id, company]));
  const clientById = Object.fromEntries(clients.map((client) => [client.id, client]));

  const invoices = [];

  function addInvoice({
    id,
    companyId,
    clientId,
    date,
    paymentMethod = 'contado',
    creditDays = 30,
    currency = 'PEN',
    exchangeRate = 1,
    items,
    sunatStatus = 'aceptada',
    notes = '',
  }) {
    const company = companyById[companyId];
    const client = clientById[clientId];
    const series = company.seriesFactura;
    const number = nextCorrelative(invoices, companyId, series);
    const normalizedItems = (items || []).map((item) => ({ ...item, unitCode: item.unitCode || 'ZZ' }));
    const calc = calcInvoice(normalizedItems, true);
    const rate = currency === 'USD' ? exchangeRate : 1;
    const totalPen = round2(calc.total * rate);
    const igvPen = round2(calc.igv * rate);
    const basePen = round2(totalPen - igvPen);
    const fullNumber = `${series}-${number}`;
    const issueDate = inMonth(...date);
    const dueDate = paymentMethod === 'credito' ? addDays(issueDate, creditDays) : issueDate;
    const detractionAmountPen = round2(totalPen * 0.12);
    const detraction = totalPen > 700
      && calc.lines.every((line) => line.affectation === 'gravado')
      && company.detractionAccount
      ? {
        code: '022',
        percent: 12,
        amountPen: detractionAmountPen,
        account: company.detractionAccount,
        pendingAmount: round2(calc.total - detractionAmountPen / rate),
      }
      : null;

    invoices.push({
      id,
      companyId,
      clientId,
      series,
      number,
      fullNumber,
      issueDate,
      dueDate,
      currency,
      exchangeRate: rate,
      paymentMethod,
      priceIncludesIgv: true,
      items: normalizedItems,
      lines: calc.lines,
      base: calc.base,
      igv: calc.igv,
      total: calc.total,
      gravadoBase: calc.gravadoBase,
      exoneradoBase: calc.exoneradoBase,
      inafectoBase: calc.inafectoBase,
      basePen,
      igvPen,
      totalPen,
      notes,
      hasDetraction: Boolean(detraction),
      operationType: detraction ? '1001' : '0101',
      detraction,
      sunatStatus,
      sentAt: sunatStatus === 'enviada' || sunatStatus === 'aceptada' ? `${issueDate}T16:10:00.000Z` : null,
      acceptedAt: sunatStatus === 'aceptada' ? `${issueDate}T16:12:00.000Z` : null,
      issuer: issuerSnapshot(company),
      client: clientSnapshot(client),
      createdAt: `${issueDate}T15:20:00.000Z`,
    });
  }

  // Facturas de los últimos seis meses (incluido el mes actual).
  addInvoice({
    id: 'inv-1',
    companyId: 'cmp-valdivia',
    clientId: 'cli-andinas',
    date: [-5, 8],
    items: [{ description: `Servicios contables mensuales — ${monthLabel(-5)}`, quantity: 1, unitPrice: 5900, affectation: 'gravado' }],
    notes: 'Incluye revisión de declaraciones mensuales.',
  });

  addInvoice({
    id: 'inv-2',
    companyId: 'cmp-valdivia',
    clientId: 'cli-clinica',
    date: [-4, 10],
    items: [{ description: `Servicios contables mensuales — ${monthLabel(-4)}`, quantity: 1, unitPrice: 4720, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-3',
    companyId: 'cmp-valdivia',
    clientId: 'cli-textiles',
    date: [-3, 12],
    items: [{ description: `Servicios contables mensuales — ${monthLabel(-3)}`, quantity: 1, unitPrice: 8260, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-4',
    companyId: 'cmp-valdivia',
    clientId: 'cli-andinas',
    date: [-2, 5],
    paymentMethod: 'credito',
    creditDays: 30,
    items: [{ description: `Servicios contables mensuales — ${monthLabel(-2)}`, quantity: 1, unitPrice: 5900, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-5',
    companyId: 'cmp-valdivia',
    clientId: 'cli-cooperativa',
    date: [-2, 20],
    items: [{ description: 'Elaboración de estados financieros para asamblea', quantity: 1, unitPrice: 3540, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-6',
    companyId: 'cmp-valdivia',
    clientId: 'cli-clinica',
    date: [-1, 7],
    items: [{ description: `Servicios contables mensuales — ${monthLabel(-1)}`, quantity: 1, unitPrice: 6490, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-7',
    companyId: 'cmp-valdivia',
    clientId: 'cli-cooperativa',
    date: [-1, 18],
    items: [{ description: 'Asesoría tributaria y revisión de PDT mensuales', quantity: 1, unitPrice: 4720, affectation: 'gravado' }],
  });

  addInvoice({
    id: 'inv-8',
    companyId: 'cmp-valdivia',
    clientId: 'cli-andinas',
    date: [0, 5],
    paymentMethod: 'credito',
    creditDays: 30,
    items: [
      { description: `Servicios contables mensuales — ${monthLabel(0)}`, quantity: 1, unitPrice: 5900, affectation: 'gravado' },
      { description: 'Elaboración de estados financieros', quantity: 1, unitPrice: 2360, affectation: 'gravado' },
    ],
    sunatStatus: 'aceptada',
    notes: 'Incluye revisión de declaraciones mensuales y sustento de cuentas por pagar.',
  });

  addInvoice({
    id: 'inv-9',
    companyId: 'cmp-valdivia',
    clientId: 'cli-textiles',
    date: [0, 9],
    items: [{ description: 'Asesoría tributaria y revisión de PDT mensuales', quantity: 1, unitPrice: 3540, affectation: 'gravado' }],
    sunatStatus: 'enviada',
  });

  addInvoice({
    id: 'inv-10',
    companyId: 'cmp-valdivia',
    clientId: 'cli-clinica',
    date: [0, 12],
    paymentMethod: 'credito',
    creditDays: 15,
    items: [{ description: `Servicios contables mensuales — ${monthLabel(0)}`, quantity: 1, unitPrice: 6490, affectation: 'gravado' }],
    sunatStatus: 'pendiente',
  });

  addInvoice({
    id: 'inv-11',
    companyId: 'cmp-valdivia',
    clientId: 'cli-andes-export',
    date: [0, 15],
    paymentMethod: 'credito',
    creditDays: 30,
    currency: 'USD',
    exchangeRate: 3.75,
    items: [{ description: `Consultoría para apertura de mercado — ${monthLabel(0)}`, quantity: 1, unitPrice: 1200, affectation: 'gravado' }],
    sunatStatus: 'pendiente',
    notes: 'Operación pactada en dólares americanos. Tipo de cambio aplicado: S/ 3.75 por US$ 1.00.',
  });

  const receipts = [];

  function addReceipt({
    id,
    companyId,
    clientId,
    date,
    description,
    amount,
    paymentMethod = 'contado',
    creditDays = 15,
    isAgentRetention = true,
    hasSuspension = false,
    sunatStatus = 'pendiente',
  }) {
    const company = companyById[companyId];
    const client = clientById[clientId];
    const series = company.seriesRHE;
    const number = nextCorrelative(receipts, companyId, series);
    const calc = calcReceipt({ amount, isAgentRetention, hasSuspension });
    const issueDate = inMonth(...date);
    const dueDate = paymentMethod === 'credito' ? addDays(issueDate, creditDays) : issueDate;

    receipts.push({
      id,
      companyId,
      clientId,
      series,
      number,
      fullNumber: `${series}-${number}`,
      issueDate,
      dueDate,
      serviceDescription: description,
      amount: round2(amount),
      isAgentRetention,
      hasSuspension,
      retention: calc.retention,
      netAmount: calc.net,
      retentionReason: calc.reason,
      paymentMethod,
      sunatStatus,
      registeredAt: sunatStatus === 'registrado' ? `${issueDate}T17:00:00.000Z` : null,
      issuer: issuerSnapshot(company),
      client: clientSnapshot(client),
      createdAt: `${issueDate}T16:40:00.000Z`,
    });
  }

  addReceipt({
    id: 'rec-1',
    companyId: 'cmp-lucia',
    clientId: 'cli-clinica',
    date: [-2, 15],
    description: 'Auditoría de estados financieros del ejercicio anterior',
    amount: 3500,
    paymentMethod: 'credito',
    creditDays: 15,
    sunatStatus: 'registrado',
  });

  addReceipt({
    id: 'rec-2',
    companyId: 'cmp-lucia',
    clientId: 'cli-diego',
    date: [-1, 20],
    description: 'Asesoría contable para la declaración anual de renta',
    amount: 1200,
    isAgentRetention: false,
    sunatStatus: 'registrado',
  });

  addReceipt({
    id: 'rec-3',
    companyId: 'cmp-lucia',
    clientId: 'cli-andinas',
    date: [0, 18],
    description: 'Revisión de cumplimiento tributario — cierre del ejercicio',
    amount: 1800,
    paymentMethod: 'credito',
    creditDays: 15,
    sunatStatus: 'pendiente',
  });

  addReceipt({
    id: 'rec-4',
    companyId: 'cmp-lucia',
    clientId: 'cli-cooperativa',
    date: [0, 27],
    description: 'Capacitación en cierre contable para el equipo administrativo',
    amount: 1400,
    sunatStatus: 'pendiente',
  });

  const expenses = [];
  let expenseSeq = 0;

  function addExpense(companyId, offset, day, category, description, amount, creditIgv) {
    expenseSeq += 1;
    const date = inMonth(offset, day);
    const total = round2(amount);
    const base = creditIgv ? round2(total / 1.18) : total;
    const igv = creditIgv ? round2(total - base) : 0;
    expenses.push({
      id: `exp-${expenseSeq}`,
      companyId,
      date,
      category,
      description,
      amount: total,
      creditIgv: Boolean(creditIgv),
      base,
      igv,
      createdAt: `${date}T12:00:00.000Z`,
    });
  }

  // Gastos de Valdivia Contadores: los primeros meses muestran pérdida y luego utilidad.
  addExpense('cmp-valdivia', -5, 3, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', -5, 9, 'Servicios', 'Servicios básicos e internet', 590, true);
  addExpense('cmp-valdivia', -5, 25, 'Planilla', 'Planilla y beneficios del equipo', 4200, false);

  addExpense('cmp-valdivia', -4, 3, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', -4, 9, 'Servicios', 'Servicios básicos e internet', 590, true);
  addExpense('cmp-valdivia', -4, 24, 'Honorarios', 'Honorarios de apoyo contable', 1770, true);
  addExpense('cmp-valdivia', -4, 25, 'Planilla', 'Planilla y beneficios del equipo', 4200, false);

  addExpense('cmp-valdivia', -3, 3, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', -3, 9, 'Servicios', 'Servicios básicos e internet', 590, true);
  addExpense('cmp-valdivia', -3, 25, 'Planilla', 'Planilla y beneficios del equipo', 3600, false);

  addExpense('cmp-valdivia', -2, 3, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', -2, 9, 'Servicios', 'Servicios básicos e internet', 590, true);
  addExpense('cmp-valdivia', -2, 25, 'Planilla', 'Planilla y beneficios del equipo', 3600, false);

  addExpense('cmp-valdivia', -1, 3, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', -1, 9, 'Servicios', 'Servicios básicos e internet', 590, true);
  addExpense('cmp-valdivia', -1, 22, 'Honorarios', 'Honorarios de apoyo contable', 1770, true);
  addExpense('cmp-valdivia', -1, 25, 'Planilla', 'Planilla y beneficios del equipo', 3600, false);

  addExpense('cmp-valdivia', 0, 1, 'Alquiler', 'Alquiler de oficina', 2360, false);
  addExpense('cmp-valdivia', 0, 1, 'Planilla', 'Planilla y beneficios del equipo', 4200, false);
  addExpense('cmp-valdivia', 0, 3, 'Software', 'Software de facturación y contabilidad', 1003, true);
  addExpense('cmp-valdivia', 0, 6, 'Honorarios', 'Honorarios de apoyo contable', 1770, true);
  addExpense('cmp-valdivia', 0, 9, 'Servicios', 'Servicios básicos e internet', 590, true);

  // Gastos de Lucía Valdivia (perfil de recibos por honorarios).
  addExpense('cmp-lucia', -2, 12, 'Movilidad', 'Movilidad a reuniones con clientes', 180, false);
  addExpense('cmp-lucia', -1, 14, 'Movilidad', 'Movilidad a reuniones con clientes', 150, false);
  addExpense('cmp-lucia', 0, 6, 'Movilidad', 'Movilidad a visitas de clientes', 240, false);
  addExpense('cmp-lucia', 0, 10, 'Capacitación', 'Colegiatura y capacitación profesional', 450, false);

  // Actividad de ejemplo para «Últimos cambios» del panel.
  const activity = [];
  const seedMoney = (value, currency = 'PEN') => `${currency === 'USD' ? 'US$' : 'S/'} ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)}`;
  const addActivity = ({ companyId, type, title, detail, refType, refId, createdAt }) => {
    activity.push({
      id: `act-seed-${activity.length + 1}`,
      companyId,
      type,
      title,
      detail,
      refType,
      refId,
      createdAt,
    });
  };

  invoices.forEach((invoice) => {
    const amountText = seedMoney(invoice.total, invoice.currency);
    addActivity({
      companyId: invoice.companyId,
      type: 'invoice_created',
      title: `Factura ${invoice.fullNumber} generada`,
      detail: `${invoice.client.name} · ${amountText}`,
      refType: 'invoice',
      refId: invoice.id,
      createdAt: invoice.createdAt,
    });
    if (invoice.sentAt) {
      addActivity({
        companyId: invoice.companyId,
        type: 'invoice_status',
        title: `Factura ${invoice.fullNumber} marcada como enviada a SUNAT`,
        detail: `${invoice.client.name} · ${amountText}`,
        refType: 'invoice',
        refId: invoice.id,
        createdAt: invoice.sentAt,
      });
    }
    if (invoice.acceptedAt) {
      addActivity({
        companyId: invoice.companyId,
        type: 'invoice_status',
        title: `Factura ${invoice.fullNumber} aceptada por SUNAT`,
        detail: `${invoice.client.name} · ${amountText}`,
        refType: 'invoice',
        refId: invoice.id,
        createdAt: invoice.acceptedAt,
      });
    }
  });

  receipts.forEach((receipt) => {
    const amountText = seedMoney(receipt.amount);
    addActivity({
      companyId: receipt.companyId,
      type: 'receipt_created',
      title: `Recibo ${receipt.fullNumber} generado`,
      detail: `${receipt.client.name} · ${amountText} · retención ${seedMoney(receipt.retention)}`,
      refType: 'receipt',
      refId: receipt.id,
      createdAt: receipt.createdAt,
    });
    if (receipt.registeredAt) {
      addActivity({
        companyId: receipt.companyId,
        type: 'receipt_status',
        title: `Recibo ${receipt.fullNumber} marcado como registrado en SUNAT`,
        detail: `${receipt.client.name} · ${amountText}`,
        refType: 'receipt',
        refId: receipt.id,
        createdAt: receipt.registeredAt,
      });
    }
  });

  expenses.forEach((expense) => {
    addActivity({
      companyId: expense.companyId,
      type: 'expense_created',
      title: `Gasto registrado: ${expense.description}`,
      detail: `${expense.category} · ${seedMoney(expense.amount)}`,
      refType: 'expense',
      refId: expense.id,
      createdAt: expense.createdAt,
    });
  });

  activity.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return {
    version: 1,
    seeded: true,
    seededAt: new Date().toISOString(),
    companies,
    clients,
    invoices,
    receipts,
    expenses,
    activity: activity.slice(0, 80),
  };
}

export function emptyBook() {
  return {
    version: 1,
    seeded: false,
    seededAt: null,
    companies: [],
    clients: [],
    invoices: [],
    receipts: [],
    expenses: [],
    activity: [],
  };
}
