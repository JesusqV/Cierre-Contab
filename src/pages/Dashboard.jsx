import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  Files,
  Landmark,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { nextCorrelative, round2 } from '../../shared/calculations.js';
import {
  compactSoles,
  currentPeriod,
  cx,
  formatActivityTime,
  formatDateShort,
  money,
  monthShort,
  periodLabel,
  shiftPeriod,
  todayISO,
} from '../lib/format.js';
import { LINKS } from '../lib/links.js';
import { EmptyState, StatusBadge } from '../components/ui.jsx';

const ACTIVITY_META = {
  invoice_created: { icon: FileText, tone: 'red' },
  invoice_status: { icon: BadgeCheck, tone: 'green' },
  receipt_created: { icon: ReceiptText, tone: 'teal' },
  receipt_status: { icon: BadgeCheck, tone: 'green' },
  expense_created: { icon: Wallet, tone: 'amber' },
  expense_deleted: { icon: Trash2, tone: 'muted' },
  client_created: { icon: UserPlus, tone: 'blue' },
  client_updated: { icon: Pencil, tone: 'blue' },
  client_deleted: { icon: Trash2, tone: 'muted' },
  company_created: { icon: Building2, tone: 'ink' },
  company_updated: { icon: Building2, tone: 'ink' },
};

function daysBetween(fromIso, toIso) {
  const [fy, fm, fd] = String(fromIso || '').split('-').map(Number);
  const [ty, tm, td] = String(toIso || '').split('-').map(Number);
  if (!fy || !ty) return 0;
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

function sum(items, getter) {
  return round2(items.reduce((total, item) => total + (Number(getter(item)) || 0), 0));
}

function niceMaxFor(value) {
  if (!(value > 0)) return 100;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  let step = 10;
  if (normalized <= 1) step = 1;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 2.5) step = 2.5;
  else if (normalized <= 5) step = 5;
  return step * magnitude;
}

function pickPeriod(data, companyId) {
  const now = currentPeriod();
  const dates = [...data.invoices, ...data.receipts, ...data.expenses]
    .filter((item) => item.companyId === companyId)
    .map((item) => String(item.issueDate || item.date || '').slice(0, 7))
    .filter(Boolean);
  if (dates.includes(now)) return now;
  if (!dates.length) return now;
  return dates.sort().reverse()[0];
}

function IncomeExpenseChart({ rows, hasUsd }) {
  const W = 760;
  const H = 292;
  const plotLeft = 62;
  const plotRight = 744;
  const plotTop = 16;
  const plotBottom = 238;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const maxValue = Math.max(1, ...rows.flatMap((row) => [row.income, row.expense]));
  const niceMax = niceMaxFor(maxValue);
  const ticks = [0, 1, 2, 3, 4].map((index) => (niceMax * index) / 4);
  const groupW = plotW / rows.length;
  const barW = 19;
  const gap = 8;
  const yFor = (value) => plotBottom - (Math.max(0, value) / niceMax) * plotH;

  return (
    <div className="chart-wrap">
      <div className="chart-scroll">
      <svg
        className="chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Gráfico de ingresos y gastos de los últimos seis meses"
      >
        {ticks.map((tick, index) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
                className={index === 0 ? 'chart-axis' : 'chart-grid'}
              />
              <text x={plotLeft - 10} y={y + 3.5} className="chart-tick" textAnchor="end">
                {compactSoles(tick)}
              </text>
            </g>
          );
        })}

        {rows.map((row, index) => {
          const center = plotLeft + groupW * (index + 0.5);
          const incomeX = center - barW - gap / 2;
          const expenseX = center + gap / 2;
          const incomeY = yFor(row.income);
          const expenseY = yFor(row.expense);
          const incomeH = Math.max(0, plotBottom - incomeY);
          const expenseH = Math.max(0, plotBottom - expenseY);
          return (
            <g key={row.period}>
              {incomeH > 0 && (
                <rect x={incomeX} y={incomeY} width={barW} height={incomeH} rx="5" className="chart-bar-income">
                  <title>{`${periodLabel(row.period)} · Ingresos netos: ${money(row.income)}`}</title>
                </rect>
              )}
              {expenseH > 0 && (
                <rect x={expenseX} y={expenseY} width={barW} height={expenseH} rx="5" className="chart-bar-expense">
                  <title>{`${periodLabel(row.period)} · Gastos netos: ${money(row.expense)}`}</title>
                </rect>
              )}
              <text x={center} y={plotBottom + 22} className="chart-label" textAnchor="middle">
                {monthShort(row.period)}
              </text>
              <text x={center} y={plotBottom + 36} className="chart-sublabel" textAnchor="middle">
                {String(row.period).slice(2, 4)}
              </text>
            </g>
          );
        })}
      </svg>
      </div>
      <p className="chart-footnote">
        {hasUsd
          ? 'Los importes en dólares se convierten a soles con el tipo de cambio registrado en cada factura. '
          : ''}
        Ingresos netos = ventas sin IGV + honorarios. Gastos netos = gastos sin IGV.
      </p>
    </div>
  );
}

export default function Dashboard({ data, company, onNavigate, onOpenGuide }) {
  const companyId = company.id;
  const [period, setPeriod] = useState(() => pickPeriod(data, companyId));

  useEffect(() => {
    setPeriod(pickPeriod(data, companyId));
    // Solo cambia cuando cambia la empresa activa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const invoicesAll = useMemo(
    () => data.invoices.filter((invoice) => invoice.companyId === companyId),
    [data.invoices, companyId],
  );
  const receiptsAll = useMemo(
    () => data.receipts.filter((receipt) => receipt.companyId === companyId),
    [data.receipts, companyId],
  );
  const expensesAll = useMemo(
    () => data.expenses.filter((expense) => expense.companyId === companyId),
    [data.expenses, companyId],
  );

  const invoicesMonth = invoicesAll.filter((invoice) => invoice.issueDate.startsWith(period));
  const receiptsMonth = receiptsAll.filter((receipt) => receipt.issueDate.startsWith(period));
  const expensesMonth = expensesAll.filter((expense) => expense.date.startsWith(period));

  const salesNet = sum(invoicesMonth, (invoice) => invoice.basePen);
  const honorarios = sum(receiptsMonth, (receipt) => receipt.amount);
  const incomeNet = round2(salesNet + honorarios);
  const totalFacturado = sum(invoicesMonth, (invoice) => invoice.totalPen);
  const expensesNet = sum(expensesMonth, (expense) => expense.base);
  const expensesGross = sum(expensesMonth, (expense) => expense.amount);
  const result = round2(incomeNet - expensesNet);
  const isProfit = result >= 0;
  const margin = incomeNet > 0 ? (result / incomeNet) * 100 : null;
  const expenseRatio = incomeNet > 0
    ? (expensesNet / incomeNet) * 100
    : (expensesNet > 0 ? 100 : null);

  const igvVentas = sum(invoicesMonth, (invoice) => invoice.igvPen);
  const igvCompras = sum(expensesMonth, (expense) => expense.igv);
  const igvResult = round2(igvVentas - igvCompras);

  const pendingInvoices = invoicesMonth.filter((invoice) => invoice.sunatStatus === 'pendiente').length;
  const pendingReceipts = receiptsMonth.filter((receipt) => receipt.sunatStatus === 'pendiente').length;
  const pendingMonth = pendingInvoices + pendingReceipts;
  const inTransitMonth = invoicesMonth.filter((invoice) => invoice.sunatStatus === 'enviada').length;
  const docsMonth = invoicesMonth.length + receiptsMonth.length;

  const nextInvoiceNumber = `${company.seriesFactura}-${nextCorrelative(data.invoices, companyId, company.seriesFactura)}`;

  const today = todayISO();
  const todos = [];
  invoicesAll.forEach((invoice) => {
    if (invoice.sunatStatus === 'pendiente') {
      const remaining = 3 - daysBetween(invoice.issueDate, today);
      const label = remaining < 0
        ? `Plazo vencido (${Math.abs(remaining)} d)`
        : remaining === 0 ? 'Vence hoy' : `Vence en ${remaining} d`;
      todos.push({
        kind: 'invoice',
        id: invoice.id,
        title: `Factura ${invoice.fullNumber} · ${label}`,
        detail: `${invoice.client.name} · ${money(invoice.totalPen)} · por enviar a SUNAT`,
        urgency: remaining < 0 ? 'late' : remaining <= 1 ? 'urgent' : 'warn',
        order: remaining,
      });
    } else if (invoice.sunatStatus === 'enviada') {
      todos.push({
        kind: 'invoice',
        id: invoice.id,
        title: `Factura ${invoice.fullNumber} · espera CDR`,
        detail: `${invoice.client.name} · ${money(invoice.totalPen)} · enviada a SUNAT`,
        urgency: 'info',
        order: 50,
      });
    }
  });
  receiptsAll.forEach((receipt) => {
    if (receipt.sunatStatus === 'pendiente') {
      todos.push({
        kind: 'receipt',
        id: receipt.id,
        title: `Recibo ${receipt.fullNumber} · por registrar`,
        detail: `${receipt.client.name} · ${money(receipt.amount)} · regístralo en SUNAT SOL`,
        urgency: 'warn',
        order: 20,
      });
    }
  });
  todos.sort((a, b) => a.order - b.order);
  const visibleTodos = todos.slice(0, 3);

  const recentActivity = useMemo(
    () => (data.activity || [])
      .filter((item) => item.companyId === companyId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 6),
    [data.activity, companyId],
  );

  const chartRows = [-5, -4, -3, -2, -1, 0].map((offset) => {
    const monthPeriod = shiftPeriod(period, offset);
    const monthInvoices = invoicesAll.filter((invoice) => invoice.issueDate.startsWith(monthPeriod));
    const monthReceipts = receiptsAll.filter((receipt) => receipt.issueDate.startsWith(monthPeriod));
    const monthExpenses = expensesAll.filter((expense) => expense.date.startsWith(monthPeriod));
    return {
      period: monthPeriod,
      income: round2(sum(monthInvoices, (invoice) => invoice.basePen) + sum(monthReceipts, (receipt) => receipt.amount)),
      expense: sum(monthExpenses, (expense) => expense.base),
    };
  });
  const hasChartData = chartRows.some((row) => row.income > 0 || row.expense > 0);
  const hasUsd = [...invoicesAll, ...receiptsAll].length > 0 && invoicesAll.some((invoice) => invoice.currency === 'USD');

  const recent = [
    ...invoicesAll.map((invoice) => ({
      kind: 'invoice',
      id: invoice.id,
      fullNumber: invoice.fullNumber,
      party: invoice.client.name,
      date: invoice.issueDate,
      total: invoice.totalPen,
      status: invoice.sunatStatus,
      createdAt: invoice.createdAt,
    })),
    ...receiptsAll.map((receipt) => ({
      kind: 'receipt',
      id: receipt.id,
      fullNumber: receipt.fullNumber,
      party: receipt.client.name,
      date: receipt.issueDate,
      total: receipt.amount,
      status: receipt.sunatStatus,
      createdAt: receipt.createdAt,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);

  let incomeHelper = 'Sin ventas registradas en el periodo';
  if (salesNet > 0 && honorarios > 0) {
    incomeHelper = `Facturas ${money(salesNet)} + honorarios ${money(honorarios)}`;
  } else if (honorarios > 0) {
    incomeHelper = `Recibos por honorarios · ${money(honorarios)}`;
  } else if (totalFacturado > 0) {
    incomeHelper = `Ventas sin IGV · facturado ${money(totalFacturado)}`;
  }

  let docsHelper = 'Sin comprobantes en el periodo';
  if (pendingMonth > 0) {
    docsHelper = `${pendingMonth} por enviar o registrar en SUNAT`;
  } else if (inTransitMonth > 0) {
    docsHelper = `${inTransitMonth} en espera de CDR`;
  } else if (docsMonth > 0) {
    docsHelper = 'Sin pendientes en SUNAT';
  }

  let igvHelper = 'Sin IGV en el periodo';
  if (igvVentas > 0 || igvCompras > 0) {
    igvHelper = `Débito fiscal ${money(igvVentas)} · Crédito fiscal ${money(igvCompras)}`;
  }

  const openRecent = (item) => {
    if (item.kind === 'invoice') onNavigate('facturas', { type: 'view-invoice', id: item.id });
    else onNavigate('recibos', { type: 'view-receipt', id: item.id });
  };

  const openActivity = (item) => {
    if (item.refType === 'invoice' && item.refId) onNavigate('facturas', { type: 'view-invoice', id: item.refId });
    else if (item.refType === 'receipt' && item.refId) onNavigate('recibos', { type: 'view-receipt', id: item.refId });
    else if (item.refType === 'expense') onNavigate('gastos');
    else if (item.refType === 'client') onNavigate('directorio');
    else onNavigate('configuracion');
  };

  const meterWidth = expenseRatio === null ? 0 : Math.min(100, Math.max(0, expenseRatio));

  return (
    <div className="page-stack dashboard-page">
      <header className="page-heading dashboard-heading">
        <div>
          <span className="eyebrow">{periodLabel(period)} · {company.tradeName || company.legalName}</span>
          <h1>Tu estudio, en orden.</h1>
          <p className="page-subtitle">Lo que ingresó, lo que gastaste y lo que te queda este mes.</p>
        </div>
        <div className="heading-actions">
          <label className="period-picker">
            <CalendarDays size={16} aria-hidden="true" />
            <span className="sr-only">Periodo</span>
            <input
              type="month"
              value={period}
              onChange={(event) => setPeriod(event.target.value || currentPeriod())}
              aria-label="Seleccionar periodo"
            />
          </label>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('gastos', { type: 'new-expense' })}>
            <Wallet size={16} />
            Registrar gasto
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('facturas', { type: 'new-invoice' })}>
            <Plus size={17} />
            Nueva factura
          </button>
        </div>
      </header>

      <section className="kpi-grid" aria-label="Indicadores del mes">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon kpi-navy"><TrendingUp size={18} /></span>
            <span className="kpi-label">Ingresos netos</span>
          </div>
          <strong className="kpi-value">{money(incomeNet)}</strong>
          <p className="kpi-helper">{incomeHelper}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon kpi-rose"><TrendingDown size={18} /></span>
            <span className="kpi-label">Gastos netos</span>
          </div>
          <strong className="kpi-value">{money(expensesNet)}</strong>
          <p className="kpi-helper">
            {expensesMonth.length
              ? `Sin IGV · pagado ${money(expensesGross)}`
              : 'Sin gastos registrados en el periodo'}
          </p>
        </article>
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon kpi-teal"><Landmark size={18} /></span>
            <span className="kpi-label">{igvResult < 0 ? 'Saldo a favor de IGV' : 'IGV a pagar'}</span>
          </div>
          <strong className="kpi-value">{money(Math.abs(igvResult))}</strong>
          <p className="kpi-helper">{igvHelper}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon kpi-amber"><Files size={18} /></span>
            <span className="kpi-label">Documentos del mes</span>
          </div>
          <strong className="kpi-value">{docsMonth}</strong>
          <p className="kpi-helper">{docsHelper}</p>
        </article>
      </section>

      <section className="dash-grid">
        <article className="card chart-card">
          <div className="card-head chart-head">
            <div>
              <h2>Ingresos y gastos</h2>
              <p>Últimos 6 meses · importes netos en soles</p>
            </div>
            <div className="chart-legend" aria-hidden="true">
              <span><i className="legend-dot legend-income" />Ingresos</span>
              <span><i className="legend-dot legend-expense" />Gastos</span>
            </div>
          </div>
          {hasChartData ? (
            <IncomeExpenseChart rows={chartRows} hasUsd={hasUsd} />
          ) : (
            <EmptyState
              compact
              icon={BarChart3}
              title="Aún no hay movimientos"
              text="Cuando generes tu primera factura o registres un gasto, verás aquí la evolución de los últimos seis meses."
              action={(
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('facturas', { type: 'new-invoice' })}>
                  <Plus size={15} /> Nueva factura
                </button>
              )}
            />
          )}
        </article>

        <article className={cx('result-card', isProfit ? 'is-profit' : 'is-loss')}>
          <div className="result-top">
            <span className="eyebrow eyebrow-light">Resultado del mes</span>
            <span className="result-chip">
              {isProfit ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {isProfit ? 'Utilidad' : 'Pérdida'}
            </span>
          </div>
          <strong className="result-value">{money(result)}</strong>
          <p className="result-copy">
            {isProfit
              ? 'Lo que queda después de descontar tus gastos netos.'
              : 'Tus gastos netos superaron a tus ingresos netos este mes.'}
          </p>

          <div className="result-meter-block">
            <div className="result-meter-label">
              <span>Gastos sobre ingresos</span>
              <strong>{expenseRatio === null ? '—' : `${expenseRatio.toFixed(0)}%`}</strong>
            </div>
            <div className="result-meter" aria-hidden="true">
              <span style={{ width: `${meterWidth}%` }} />
            </div>
          </div>

          <dl className="result-rows">
            <div>
              <dt>Ingresos netos</dt>
              <dd>{money(incomeNet)}</dd>
            </div>
            <div>
              <dt>Gastos netos</dt>
              <dd>-{money(expensesNet)}</dd>
            </div>
            <div>
              <dt>Margen</dt>
              <dd>{margin === null ? '—' : `${margin.toFixed(1)}%`}</dd>
            </div>
          </dl>
          <p className="result-note">
            Utilidad = ingresos netos − gastos netos. Si el resultado es negativo, es pérdida del periodo.
          </p>
        </article>

        <article className="card recent-card">
          <div className="card-head">
            <div>
              <h2>Movimientos recientes</h2>
              <p>Facturas y recibos de {company.tradeName || company.legalName}</p>
            </div>
            <div className="card-head-links">
              <button type="button" className="text-link" onClick={() => onNavigate('facturas')}>Facturas</button>
              <button type="button" className="text-link" onClick={() => onNavigate('recibos')}>Recibos</button>
            </div>
          </div>
          {recent.length ? (
            <div className="table-wrap">
              <table className="data-table recent-table">
                <colgroup>
                  <col style={{ width: '26%' }} />
                  <col style={{ width: '27%' }} />
                  <col style={{ width: '16%' }} />
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '16%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Comprobante</th>
                    <th>Cliente</th>
                    <th>Fecha</th>
                    <th className="num-col">Total</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((item) => (
                    <tr
                      key={`${item.kind}-${item.id}`}
                      className="clickable-row"
                      onClick={() => openRecent(item)}
                    >
                      <td>
                        <div className="doc-cell">
                          <span className={cx('doc-icon', item.kind === 'invoice' ? 'doc-icon-red' : 'doc-icon-green')}>
                            {item.kind === 'invoice' ? <FileText size={15} /> : <ReceiptText size={15} />}
                          </span>
                          <div>
                            <strong>{item.fullNumber}</strong>
                            <small>{item.kind === 'invoice' ? 'Factura electrónica' : 'Recibo por honorarios'}</small>
                          </div>
                        </div>
                      </td>
                      <td className="party-cell">{item.party}</td>
                      <td className="nowrap">{formatDateShort(item.date)}</td>
                      <td className="num-col"><strong>{money(item.total)}</strong></td>
                      <td>
                        <StatusBadge kind={item.kind} status={item.status} size="sm" short />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              compact
              icon={FileText}
              title="Tu libro está en blanco"
              text="Genera tu primera factura o registra un recibo para empezar a ver movimientos."
              action={(
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('facturas', { type: 'new-invoice' })}>
                  <Plus size={15} /> Nueva factura
                </button>
              )}
            />
          )}
        </article>

        <article className="sunat-card">
          <div className="sunat-head">
            <span className="sunat-icon" aria-hidden="true"><ShieldCheck size={21} /></span>
            <div>
              <span className="eyebrow eyebrow-light">Ruta SUNAT</span>
              <h2>Para tener en orden</h2>
            </div>
          </div>
          <ul className="sunat-list">
            {visibleTodos.length ? visibleTodos.map((todo) => {
              const bulletTone = todo.urgency === 'late' || todo.urgency === 'urgent'
                ? 'is-late'
                : todo.urgency === 'warn' ? 'is-warn' : '';
              return (
                <li key={`${todo.kind}-${todo.id}`}>
                  <button type="button" className="sunat-todo" onClick={() => openRecent(todo)}>
                    <span className={cx('sunat-bullet', bulletTone)}>
                      {todo.kind === 'invoice' ? <FileText size={15} /> : <ReceiptText size={15} />}
                    </span>
                    <span className="sunat-todo-copy">
                      <strong>{todo.title}</strong>
                      <small>{todo.detail}</small>
                    </span>
                    <ChevronRight size={15} className="sunat-todo-arrow" aria-hidden="true" />
                  </button>
                </li>
              );
            }) : (
              <li>
                <span className="sunat-bullet"><Clock3 size={15} /></span>
                <div>
                  <strong>Todo al día</strong>
                  <p>No tienes facturas por enviar ni recibos por registrar. Las facturas se envían hasta 3 días calendario después de la emisión.</p>
                </div>
              </li>
            )}
            <li>
              <span className="sunat-bullet"><FileText size={15} /></span>
              <div>
                <strong>Próximo correlativo de factura</strong>
                <p><code className="inline-code">{nextInvoiceNumber}</code> · se asigna solo al generar.</p>
              </div>
            </li>
            <li>
              <span className="sunat-bullet"><ShieldCheck size={15} /></span>
              <div>
                <strong>Modo preparación</strong>
                <p>Descargas PDF y XML listos para tu PSE, OSE o el SEE del contribuyente.</p>
              </div>
            </li>
          </ul>
          <div className="sunat-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={onOpenGuide}>
              Abrir guía SUNAT <ArrowUpRight size={15} />
            </button>
            <a className="text-link" href={LINKS.consultaRuc} target="_blank" rel="noreferrer">
              Consultar RUC <ExternalLink size={13} />
            </a>
          </div>
        </article>
      </section>

      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>Últimos cambios</h2>
            <p>Actividad reciente de {company.tradeName || company.legalName}</p>
          </div>
        </div>
        {recentActivity.length ? (
          <div className="activity-grid">
            {recentActivity.map((item) => {
              const meta = ACTIVITY_META[item.type] || { icon: Pencil, tone: 'muted' };
              const Icon = meta.icon;
              return (
                <button type="button" className="activity-item" key={item.id} onClick={() => openActivity(item)}>
                  <span className={cx('activity-icon', `activity-${meta.tone}`)} aria-hidden="true">
                    <Icon size={15} />
                  </span>
                  <span className="activity-copy">
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                  <span className="activity-time">{formatActivityTime(item.createdAt)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="activity-empty">Los cambios que hagas en esta empresa aparecerán aquí.</p>
        )}
      </section>

      <button
        type="button"
        className="dashboard-foot-link"
        onClick={() => onNavigate('configuracion')}
      >
        {company.legalName} · RUC {company.ruc} · {company.seriesFactura}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
