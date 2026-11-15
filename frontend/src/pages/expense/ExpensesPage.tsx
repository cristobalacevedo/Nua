import React, { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  GuardedActions,
  FilterTabs,
  Highlight,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  PageIntro,
  SectionHeader,
  Select,
  TotalLine,
  cn,
  linkClasses,
} from "../../components/ui";
import { ExpenseFormPanel } from "../../components/expense/ExpenseFormPanel";
import { ExpenseSheet } from "../../components/expense/ExpenseSheet";
import { useExpenses } from "../../hooks/useExpenses";
import { useCanWrite, useToday } from "../../hooks/useMe";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { formatShortDate, monthNameFromISO } from "../../utils/dates";
import { EXPENSE_CATEGORIES, PERIOD_LABEL, categoryLabel, periodStart, type ExpensePeriod } from "../../utils/expenses";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { capitalize, plural } from "../../utils/text";
import type { Expense, ExpenseCategory, PublicId } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

const PERIODS: ExpensePeriod[] = ["3m", "12m", "anio", "todo"];
type CategoryFilter = "todas" | ExpenseCategory;

const sum = (list: Expense[]) => list.reduce((total, e) => total + e.amount, 0);
const monthTitle = (month: string) => capitalize(`${monthNameFromISO(month)} ${month.slice(0, 4)}`);

/**
 * Gastos con el diseño "Libro" (anexos/mockup/libro/gastos.html): registro agrupado por mes con
 * subtotales, filtros por categoría y propiedad, resumen por categoría y por propiedad, ficha con
 * la boleta (?gasto=ID) y registro en el panel (?nuevo=1). El período usa el rango de fechas de B6.
 */
export default function ExpensesPage(): React.ReactElement {
  const today = useToday();
  const { canWrite, reason } = useCanWrite();
  const [, setSearchParams] = useSearchParams();
  const [periodParam] = useUrlState("periodo", "3m");
  const period: ExpensePeriod = PERIODS.includes(periodParam as ExpensePeriod) ? (periodParam as ExpensePeriod) : "3m";
  const [categoryParam, setCategory] = useUrlState("categoria", "todas");
  const category: CategoryFilter = EXPENSE_CATEGORIES.some((c) => c.value === categoryParam)
    ? (categoryParam as ExpenseCategory)
    : "todas";
  const [propertyParam, setProperty] = useUrlState("propiedad", "");
  const propertyFilter = parsePublicId(propertyParam);
  const [expenseParam, openExpense, closeExpense] = useUrlPanel("gasto");
  const [newParam, openNew, closeNew] = useUrlPanel("nuevo");
  const expenseId = parsePublicId(expenseParam);

  const from = periodStart(period, today);
  const expenses = useExpenses({ from, to: today });
  const all = useMemo(() => expenses.data ?? [], [expenses.data]);

  const byProperty = all.filter((e) => propertyFilter == null || e.property === propertyFilter);
  const rows = byProperty.filter((e) => category === "todas" || e.category === category);
  const months = [...new Set(rows.map((e) => e.date.slice(0, 7)))];
  const propertyOptions = useMemo(() => {
    const seen = new Map<PublicId, string>();
    all.forEach((e) => seen.set(e.property, formatAddress(e.property_detail)));
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [all]);

  const changePeriod = (value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "3m") next.delete("periodo");
        else next.set("periodo", value);
        return next;
      },
      { replace: true },
    );

  // Al registrar, el formulario se cambia por la ficha del gasto en la misma entrada del historial.
  const showSaved = (id: PublicId) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("nuevo");
        next.set("gasto", String(id));
        return next;
      },
      { replace: true },
    );

  return (
    <>
      <PageIntro
        eyebrow="Mantenciones, reparaciones y otros egresos"
        title="Gastos"
        titleId="t-gastos"
        actions={
          <GuardedActions reason={reason}>
            <Button onClick={() => openNew("1")} disabled={!canWrite}>
              Registrar gasto
            </Button>
          </GuardedActions>
        }
      >
        {expenses.data ? <ExpensesSentence expenses={all} today={today} from={from} /> : null}
      </PageIntro>

      <div className="mt-14 grid gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="min-w-0 lg:col-span-8" aria-labelledby="t-registro">
          <SectionHeader
            id="t-registro"
            title="Registro"
            aside={
              <FilterTabs<CategoryFilter>
                aria-label="Filtrar por categoría"
                value={category}
                onChange={(value) => setCategory(value)}
                options={[
                  { value: "todas", label: "Todas", count: byProperty.length },
                  ...EXPENSE_CATEGORIES.map((c) => ({
                    value: c.value as CategoryFilter,
                    label: c.label,
                    count: byProperty.filter((e) => e.category === c.value).length,
                  })),
                ]}
              />
            }
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <div className="w-full sm:w-80">
              <Select aria-label="Propiedad" value={propertyParam} onChange={(e) => setProperty(e.target.value)}>
                <option value="">Todas las propiedades</option>
                {propertyOptions.map(([id, address]) => (
                  <option key={id} value={id}>
                    {address}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:w-52">
              <Select aria-label="Período" value={period} onChange={(e) => changePeriod(e.target.value)}>
                {PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {PERIOD_LABEL[p]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {expenses.isError ? (
            <Alert severity="error" className="my-6">
              No se pudieron cargar los gastos. Intenta de nuevo en unos segundos.
            </Alert>
          ) : expenses.isLoading ? (
            <LoadingBlock />
          ) : rows.length ? (
            <div className={cn(expenses.isPlaceholderData && "opacity-60")}>
              {months.map((month) => {
                const ofMonth = rows.filter((e) => e.date.startsWith(month));
                return (
                  <section key={month} aria-label={monthTitle(month)}>
                    <div className="mt-8 flex items-baseline justify-between border-b border-linea pb-2">
                      <h3 className="font-medium">{monthTitle(month)}</h3>
                      <span className="text-sm text-tinta-3">
                        {plural(ofMonth.length, "1 gasto", `${ofMonth.length} gastos`)} ·{" "}
                        <Money amount={sum(ofMonth)} className="text-tinta" />
                      </span>
                    </div>
                    <ol>
                      {ofMonth.map((e) => (
                        <ExpenseRow key={e.id} expense={e} onOpen={() => openExpense(e.id)} />
                      ))}
                    </ol>
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-tinta-3">
              {all.length ? "No hay gastos con estos filtros." : "No hay gastos registrados en este período."}
            </p>
          )}
          <TotalLine className="mt-5" label="Total" value={<Money amount={sum(rows)} />} />
        </section>

        <aside className="space-y-14 lg:col-span-4">
          <CategoryBreakdown expenses={byProperty} from={from} today={today} />
          <PropertyBreakdown expenses={all} />
        </aside>
      </div>

      <ExpenseSheet expenseId={expenseId} onClose={closeExpense} />
      <ExpenseFormPanel
        open={newParam !== ""}
        onClose={closeNew}
        onSaved={showSaved}
        today={today}
        initialPropertyId={propertyFilter}
      />
    </>
  );
}

/** "En noviembre van $X en gastos. Desde septiembre suman $Y; la mayor parte, 42 %, se fue en reparaciones." */
function ExpensesSentence({ expenses, today, from }: { expenses: Expense[]; today: string; from: string | null }) {
  const month = today.slice(0, 7);
  const thisMonth = sum(expenses.filter((e) => e.date.startsWith(month)));
  const total = sum(expenses);
  if (!expenses.length) return <>No hay gastos registrados en este período.</>;
  const top = EXPENSE_CATEGORIES.map((c) => ({ ...c, amount: sum(expenses.filter((e) => e.category === c.value)) })).sort(
    (a, b) => b.amount - a.amount,
  )[0];
  return (
    <>
      En {monthNameFromISO(month)} van <Highlight>{formatMoney(thisMonth)}</Highlight> en gastos.{" "}
      {from ? `Desde ${monthNameFromISO(from)}` : "En total"} suman <Highlight>{formatMoney(total)}</Highlight>; la mayor parte,{" "}
      {Math.round((top.amount / total) * 100)}&nbsp;%, se fue en {top.label.toLowerCase()}.
    </>
  );
}

function ExpenseRow({ expense: e, onOpen }: { expense: Expense; onOpen: () => void }) {
  return (
    <li
      className="grid cursor-pointer grid-cols-[3.75rem_1fr_auto] gap-x-4 border-b border-linea-2 py-3 text-sm transition-colors hover:bg-tinta/[0.03] md:grid-cols-[3.75rem_1fr_8.5rem_4.5rem_6.5rem]"
      onClick={onOpen}
    >
      <span className="cifra text-tinta-3">{formatShortDate(e.date)}</span>
      <div className="min-w-0">
        {/* El botón da acceso con teclado; su clic sube hasta la fila. */}
        <button
          type="button"
          className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
        >
          {e.description}
        </button>
        <div className="mt-0.5 text-xs text-tinta-3">
          {formatAddress(e.property_detail)}
          <span className="md:hidden"> · {categoryLabel(e.category)}</span>
        </div>
      </div>
      <span className="hidden text-tinta-2 md:block">{categoryLabel(e.category)}</span>
      <span className="hidden text-xs md:block">
        {e.invoice_image ? <span className="text-tinta-2">Boleta</span> : <span className="text-tinta-3">Sin boleta</span>}
      </span>
      <Money amount={e.amount} className="text-right" />
    </li>
  );
}

function CategoryBreakdown({ expenses, from, today }: { expenses: Expense[]; from: string | null; today: string }) {
  const totals = EXPENSE_CATEGORIES.map((c) => ({ ...c, amount: sum(expenses.filter((e) => e.category === c.value)) })).sort(
    (a, b) => b.amount - a.amount,
  );
  const max = totals[0]?.amount || 1;
  const range = from ? `${monthNameFromISO(from).slice(0, 3)} – ${monthNameFromISO(today).slice(0, 3)}` : "todo el registro";
  return (
    <section aria-labelledby="t-categorias">
      <SectionHeader id="t-categorias" title="Por categoría" aside={<span className="text-xs text-tinta-3">{range}</span>} />
      <ul className="mt-4 space-y-4 text-sm">
        {totals.map((c) => (
          <li key={c.value}>
            <div className="flex items-baseline justify-between gap-4">
              <span>{c.label}</span>
              <Money amount={c.amount} />
            </div>
            <div className="mt-1.5 h-[3px] bg-linea-2" aria-hidden="true">
              <div className="h-full bg-tinta-2" style={{ width: `${((c.amount / max) * 100).toFixed(1)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PropertyBreakdown({ expenses }: { expenses: Expense[] }) {
  const totals = new Map<PublicId, { address: string; amount: number }>();
  expenses.forEach((e) => {
    const current = totals.get(e.property) ?? { address: e.property_detail.address, amount: 0 };
    totals.set(e.property, { ...current, amount: current.amount + e.amount });
  });
  const top = [...totals.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 5);
  return (
    <section aria-labelledby="t-por-propiedad">
      <SectionHeader
        id="t-por-propiedad"
        title="Por propiedad"
        aside={<span className="text-xs text-tinta-3">las cinco con más gasto</span>}
      />
      {top.length ? (
        <Leaders className="mt-4">
          {top.map(([id, { address, amount }]) => (
            <LeaderRow
              key={id}
              label={
                <Link to={`/dashboard/propiedades?propiedad=${id}`} className={cn(linkClasses, "text-tinta")}>
                  {address}
                </Link>
              }
              mono
            >
              {formatMoney(amount)}
            </LeaderRow>
          ))}
        </Leaders>
      ) : (
        <p className="mt-4 text-sm text-tinta-3">Sin gastos en el período.</p>
      )}
    </section>
  );
}
