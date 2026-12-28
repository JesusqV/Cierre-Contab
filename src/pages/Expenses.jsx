import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Landmark,
  Loader2,
  Plus,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { round2 } from '../../shared/calculations.js';
import { api } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  currentPeriod,
  cx,
  formatDateShort,
  money,
  periodLabel,
  todayISO,
} from '../lib/format.js';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  Notice,
  Switch,
} from '../components/ui.jsx';

function pickPeriod(data, companyId) {
  const now = currentPeriod();
  const dates = data.expenses
    .filter((expense) => expense.companyId === companyId)
    .map((expense) => String(expense.date || '').slice(0, 7))
    .filter(Boolean);
  if (dates.includes(now)) return now;
  if (!dates.length) return now;
  return dates.sort().reverse()[0];
}

function sum(items, getter) {
  return items.reduce((total, item) => total + (Number(getter(item)) || 0), 0);
}

function ExpenseModal({ company, period, onClose, onCreated, notify }) {
  const monthDate = `${period}-15`;
  const defaultDate = todayISO().startsWith(period) ? todayISO() : monthDate;
  const [date, setDate] = useState(defaultDate);
  const [category, setCategory] = useState('Servicios');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [creditIgv, setCreditIgv] = useState(true);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const numericAmount = Number(amount) || 0;
  const base = creditIgv ? round2(numericAmount / 1.18) : numericAmount;
  const igv = creditIgv ? round2(numericAmount - base) : 0;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!date) nextErrors.date = 'Indica la fecha del gasto.';
    if (description.trim().length < 2) nextErrors.description = 'Describe el gasto.';
    if (!(Number(amount) > 0)) nextErrors.amount = 'Ingresa un importe mayor a cero.';
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await api.createExpense({
        companyId: company.id,
        date,
        category,
        description,
        amount: Number(amount),
        creditIgv,
      });
      await onCreated();
      notify('Gasto registrado. Ya se refleja en el resultado del mes.');
      onClose();
    } catch (error) {
      setErrors({ form: error.message });
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Nuevo gasto"
      subtitle={`Se registrará en ${company.tradeName || company.legalName}`}
      onClose={saving ? undefined : onClose}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate className="modal-form">
        {errors.form && <Notice tone="warn">{errors.form}</Notice>}

        <div className="form-grid">
          <Field label="Fecha" required error={errors.date}>
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setErrors((previous) => ({ ...previous, date: '' }));
              }}
              aria-invalid={Boolean(errors.date)}
            />
          </Field>
          <Field label="Categoría" required>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Descripción" required error={errors.description} className="field-span-2">
            <input
              type="text"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                setErrors((previous) => ({ ...previous, description: '' }));
              }}
              maxLength={200}
              placeholder="Ej.: Alquiler de oficina, servicios básicos, planilla…"
              aria-invalid={Boolean(errors.description)}
            />
          </Field>
          <Field
            label="Importe total pagado (S/)"
            required
            error={errors.amount}
            hint={creditIgv ? 'Incluye IGV. El gasto neto y el crédito fiscal se calculan solos.' : 'Sin IGV. Se toma completo como gasto neto.'}
          >
            <div className={errors.amount ? 'price-input has-error' : 'price-input'}>
              <span aria-hidden="true">S/</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setErrors((previous) => ({ ...previous, amount: '' }));
                }}
                placeholder="0.00"
                aria-label="Importe total del gasto en soles"
                aria-invalid={Boolean(errors.amount)}
              />
            </div>
          </Field>
          <div className="expense-switch-wrap">
            <Switch
              checked={creditIgv}
              onChange={setCreditIgv}
              label="Da derecho a crédito fiscal"
              helper="Actívalo si la factura de compra tiene IGV que usarás como crédito."
            />
          </div>
        </div>

        <div className="expense-calc" aria-live="polite">
          <div><span>Gasto neto</span><strong>{money(base)}</strong></div>
          <div><span>IGV crédito fiscal</span><strong>{money(igv)}</strong></div>
          <div className="expense-calc-total"><span>Total pagado</span><strong>{money(numericAmount)}</strong></div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
            {saving ? 'Guardando…' : 'Registrar gasto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Expenses({ data, company, onRefresh, notify, route, onActionConsumed }) {
  const [period, setPeriod] = useState(() => pickPeriod(data, company.id));
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    setPeriod(pickPeriod(data, company.id));
    setFormOpen(false);
    setDeleting(null);
    // Solo cambia cuando cambia la empresa activa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id]);

  useEffect(() => {
    if (route.action?.type === 'new-expense') {
      setFormOpen(true);
      onActionConsumed();
    }
    // La acción se consume una sola vez por cada navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.nonce]);

  const expenses = useMemo(
    () => data.expenses
      .filter((expense) => expense.companyId === company.id && expense.date.startsWith(period))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt))),
    [data.expenses, company.id, period],
  );

  const totalPaid = sum(expenses, (expense) => expense.amount);
  const totalBase = sum(expenses, (expense) => expense.base);
  const totalIgv = sum(expenses, (expense) => expense.igv);

  const handleDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api.deleteExpense(deleting.id);
      await onRefresh();
      setDeleting(null);
      notify('Gasto eliminado. El resultado del mes se actualizó.');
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
          <span className="eyebrow">Costos y gastos</span>
          <h1>Gastos</h1>
          <p className="page-subtitle">
            Registra lo que pagaste para saber cuánto te queda y cuánto IGV puedes usar como crédito fiscal.
          </p>
        </div>
        <div className="heading-actions">
          <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}>
            <Plus size={17} /> Nuevo gasto
          </button>
        </div>
      </header>

      <section className="list-summary list-summary-four">
        <div>
          <span className="summary-label">Gastos del periodo</span>
          <strong>{money(totalPaid)}</strong>
          <small>{periodLabel(period)} · {expenses.length} {expenses.length === 1 ? 'registro' : 'registros'}</small>
        </div>
        <div className="summary-divider" aria-hidden="true" />
        <div>
          <span className="summary-label">Gasto neto</span>
          <strong>{money(totalBase)}</strong>
          <small>Lo que resta en el resultado del mes</small>
        </div>
        <div className="summary-divider" aria-hidden="true" />
        <div>
          <span className="summary-label">IGV crédito fiscal</span>
          <strong>{money(totalIgv)}</strong>
          <small>Solo de gastos con comprobante que da derecho a crédito</small>
        </div>
        <div className="summary-note">
          <Landmark size={17} />
          <span>IGV a pagar = IGV de tus ventas − IGV de tus compras con crédito fiscal.</span>
        </div>
      </section>

      <section className="card list-card">
        <div className="list-toolbar">
          <label className="period-picker">
            <CalendarDays size={16} aria-hidden="true" />
            <span className="sr-only">Periodo de gastos</span>
            <input
              type="month"
              value={period}
              onChange={(event) => setPeriod(event.target.value || currentPeriod())}
              aria-label="Seleccionar periodo de gastos"
            />
          </label>
          <span className="toolbar-hint">
            <TrendingDown size={15} /> {periodLabel(period)}
          </span>
        </div>

        {expenses.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={`Sin gastos en ${periodLabel(period, { lower: true })}`}
            text="Registra alquileres, planilla, servicios o cualquier costo del mes. Si el comprobante tiene IGV, márcalo para aprovechar el crédito fiscal."
            action={(
              <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}>
                <Plus size={17} /> Registrar gasto
              </button>
            )}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table list-table expenses-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Descripción</th>
                  <th>Categoría</th>
                  <th className="num-col">Gasto neto</th>
                  <th className="num-col">IGV</th>
                  <th className="num-col">Total</th>
                  <th className="actions-col"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((expense) => (
                  <tr key={expense.id}>
                    <td className="nowrap">{formatDateShort(expense.date)}</td>
                    <td>
                      <div className="party-name">
                        <strong>{expense.description}</strong>
                        <small>{expense.creditIgv ? 'Con crédito fiscal' : 'Sin crédito fiscal'}</small>
                      </div>
                    </td>
                    <td><span className="category-tag">{expense.category}</span></td>
                    <td className="num-col">{money(expense.base)}</td>
                    <td className="num-col">{expense.igv > 0 ? money(expense.igv) : <span className="muted-text">—</span>}</td>
                    <td className="num-col"><strong>{money(expense.amount)}</strong></td>
                    <td className="actions-col">
                      <button
                        type="button"
                        className="icon-btn sm danger"
                        onClick={() => setDeleting(expense)}
                        aria-label={`Eliminar gasto ${expense.description}`}
                        title="Eliminar gasto"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {formOpen && (
        <ExpenseModal
          company={company}
          period={period}
          onClose={() => setFormOpen(false)}
          onCreated={onRefresh}
          notify={notify}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="¿Eliminar este gasto?"
          confirmLabel="Eliminar gasto"
          onCancel={() => (deleteBusy ? null : setDeleting(null))}
          onConfirm={handleDelete}
          loading={deleteBusy}
        >
          <p>
            Se quitará <strong>{deleting.description}</strong> por {money(deleting.amount)} del libro.
            El resultado del mes y el IGV crédito fiscal se recalcularán.
          </p>
          <p className="confirm-muted">Esta acción no se puede deshacer.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
