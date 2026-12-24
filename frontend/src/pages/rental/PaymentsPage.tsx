import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Alert,
  Button,
  FilterTabs,
  Highlight,
  LoadingBlock,
  Money,
  MonthRuler,
  PageIntro,
  SectionHeader,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableEmptyRow,
  TotalLine,
  cn,
  linkClasses,
  signalLinkClasses,
} from "../../components/ui";
import { DownloadLink } from "../../components/DownloadLink";
import { RegisterPaymentPanel } from "../../components/payment/RegisterPaymentPanel";
import { RentalSheet, rentalAddress } from "../../components/rental/RentalSheet";
import { useCanWrite, useMe, useToday } from "../../hooks/useMe";
import { useMonthPayments, useRentalPayments } from "../../hooks/usePayments";
import { useRental } from "../../hooks/useRental";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { RentAmount } from "../../components/rental/RentAmount";
import { addMonths, daysBetween, dueLabel, formatMediumDate, formatShortDate, monthNameFromISO, monthYear } from "../../utils/dates";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { paymentStatus, type InstallmentStatus } from "../../utils/installments";
import { scrollToSection } from "../../utils/motion";
import { capitalize, countWords, numberWord, plural } from "../../utils/text";
import type { Payment, PublicId, Rental } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

type Filter = "todas" | "cobrar" | "atrasadas" | "pagadas";
const FILTERS: Filter[] = ["todas", "cobrar", "atrasadas", "pagadas"];
const FILTER_LABEL: Record<Filter, string> = { todas: "Todas", cobrar: "Por cobrar", atrasadas: "Atrasadas", pagadas: "Pagadas" };
const TOTAL_LABEL: Record<Filter, string> = {
  todas: "Total",
  cobrar: "Total por cobrar",
  atrasadas: "Total atrasado",
  pagadas: "Total recaudado",
};
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const shiftMonth = (month: string, delta: number) => addMonths(`${month}-01`, delta).slice(0, 7);

/**
 * Pagos con el diseño "Libro" (anexos/mockup/libro/pagos.html). En /dashboard/pagos muestra las
 * cuotas vigentes de un mes (?mes=AAAA-MM, B1) con navegación entre meses; en
 * /dashboard/arriendos/:id/pagos, todas las cuotas de un contrato. Desde la tabla se registra el pago.
 */
export default function PaymentsPage(): React.ReactElement {
  const { id } = useParams();
  if (id === undefined) return <MonthPayments />;
  // El contrato va por su identificador público (UUID); un enlace con otro valor, como un id numérico
  // antiguo, no llega a consultar la API.
  const rentalId = parsePublicId(id);
  return rentalId != null ? <RentalPayments rentalId={rentalId} /> : <RentalNotFound />;
}

/** Mismo aviso para un enlace mal formado, un contrato eliminado o uno de otra corredora. */
function RentalNotFound() {
  return (
    <Alert severity="error" title="No se encontró el contrato">
      Puede que se haya eliminado o que el enlace no sea válido.{" "}
      <Link to="/dashboard/arriendos" className={linkClasses}>
        Volver a Arriendos
      </Link>
    </Alert>
  );
}

function MonthPayments() {
  const today = useToday();
  const currentMonth = today.slice(0, 7);
  const [monthParam, setMonth] = useUrlState("mes", "");
  const month = MONTH_RE.test(monthParam) ? monthParam : currentMonth;
  const payments = useMonthPayments(month);
  const [rentalParam, openRental, closeRental] = useUrlPanel("arriendo");
  const rentalId = parsePublicId(rentalParam);
  const seesAll = useMe().data?.permissions?.see_all_properties === true;

  const goTo =(next: string) => setMonth(next === currentMonth ? null : next);
  const nav = (
    <nav className="flex items-baseline gap-5 text-sm" aria-label="Cambiar de mes">
      <button type="button" className={cn(linkClasses, "tactil text-tinta-2")} onClick={() => goTo(shiftMonth(month, -1))}>
        ‹ {monthNameFromISO(shiftMonth(month, -1))}
      </button>
      <span className="font-medium" aria-current="date">
        {capitalize(monthYear(month))}
      </span>
      <button type="button" className={cn(linkClasses, "tactil text-tinta-2")} onClick={() => goTo(shiftMonth(month, 1))}>
        {monthNameFromISO(shiftMonth(month, 1))} ›
      </button>
      {month !== currentMonth ? (
        <button type="button" className={cn(linkClasses, "text-tinta-3")} onClick={() => goTo(currentMonth)}>
          Volver a {monthNameFromISO(currentMonth)}
        </button>
      ) : null}
    </nav>
  );
  // La conciliación por cartola (RF07) es de toda la cartera: no la ve un Corredor de "solo las propias".
  const actions = (
    <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
      {nav}
      {seesAll ? (
        <Link to="/dashboard/pagos/conciliacion" className={cn(linkClasses, "tactil text-sm")}>
          Conciliar cartola
        </Link>
      ) : null}
    </div>
  );

  return (
    <PaymentsView
      eyebrow="Cuotas y pagos recibidos"
      nav={actions}
      payments={payments.data}
      isLoading={payments.isLoading}
      isError={payments.isError}
      today={today}
      mode="month"
      sentence={(state) => <MonthSentence month={month} currentMonth={currentMonth} state={state} />}
      onOpenRental={openRental}
      footer={<RentalSheet rentalId={rentalId} onClose={closeRental} today={today} />}
    />
  );
}

function RentalPayments({ rentalId }: { rentalId: PublicId }) {
  const today = useToday();
  const rental = useRental(rentalId);
  const payments = useRentalPayments(rentalId);
  const [sheetOpen, setSheetOpen] = useState(false);

  if (rental.isError) return <RentalNotFound />;

  const nav = (
    <div className="flex flex-wrap items-center gap-5 text-sm">
      <Link to="/dashboard/pagos" className={cn(linkClasses, "tactil text-tinta-2")}>
        Todos los pagos
      </Link>
      <Button variant="outline" color="neutral" onClick={() => setSheetOpen(true)} disabled={!rental.data}>
        Ficha del arriendo
      </Button>
    </div>
  );

  return (
    <PaymentsView
      eyebrow="Pagos del contrato"
      nav={nav}
      payments={payments.data}
      isLoading={payments.isLoading || rental.isLoading}
      isError={payments.isError}
      today={today}
      mode="rental"
      sentence={(state) => (rental.data ? <RentalSentence rental={rental.data} state={state} /> : null)}
      footer={<RentalSheet rentalId={sheetOpen ? rentalId : null} onClose={() => setSheetOpen(false)} today={today} />}
    />
  );
}

/** Totales de las cuotas mostradas, para la frase y la regla. */
interface ViewState {
  count: number;
  expected: number;
  collected: number;
  overdueAmount: number;
  overdueCount: number;
  paidCount: number;
  lateCount: number;
  pendingCount: number;
  showOverdue: () => void;
}

interface PaymentsViewProps {
  eyebrow: string;
  nav: React.ReactNode;
  payments?: Payment[];
  isLoading: boolean;
  isError: boolean;
  today: string;
  mode: "month" | "rental";
  sentence: (state: ViewState) => React.ReactNode;
  onOpenRental?: (id: PublicId) => void;
  footer?: React.ReactNode;
}

function PaymentsView({
  eyebrow,
  nav,
  payments,
  isLoading,
  isError,
  today,
  mode,
  sentence,
  onOpenRental,
  footer,
}: PaymentsViewProps) {
  const [filterParam, setFilter] = useUrlState("filtro", "todas");
  const filter: Filter = FILTERS.includes(filterParam as Filter) ? (filterParam as Filter) : "todas";
  const [registering, setRegistering] = useState<Payment | null>(null);
  const { canWrite } = useCanWrite();

  const all = payments ?? [];
  const statusOf = (p: Payment) => paymentStatus(p, today);
  const matches: Record<Filter, (p: Payment) => boolean> = {
    todas: () => true,
    cobrar: (p) => ["overdue", "pending"].includes(statusOf(p)),
    atrasadas: (p) => statusOf(p) === "overdue",
    pagadas: (p) => Boolean(p.payment_date),
  };
  const inForce = all.filter((p) => !p.voided);
  const sum = (list: Payment[]) => list.reduce((total, p) => total + p.amount, 0);
  const overdue = all.filter(matches.atrasadas);
  const paid = all.filter(matches.pagadas);
  const state: ViewState = {
    count: inForce.length,
    expected: sum(inForce),
    collected: sum(paid),
    overdueAmount: sum(overdue),
    overdueCount: overdue.length,
    paidCount: paid.length,
    lateCount: all.filter((p) => statusOf(p) === "late").length,
    pendingCount: all.filter((p) => statusOf(p) === "pending").length,
    showOverdue: () => {
      setFilter("atrasadas");
      scrollToSection("t-cuotas");
    },
  };
  const rows = all.filter(matches[filter]);
  const columns = 5; // N° o Propiedad, Vence, Estado, Monto y Acción

  return (
    <>
      <PageIntro eyebrow={eyebrow} title="Pagos" titleId="t-pagos" actions={nav}>
        {payments ? sentence(state) : null}
      </PageIntro>
      {payments ? (
        <MonthRuler className="mt-9" expected={state.expected} collected={state.collected} overdue={state.overdueAmount} />
      ) : null}

      <section className="mt-14" aria-labelledby="t-cuotas">
        <SectionHeader
          id="t-cuotas"
          title="Cuotas"
          aside={
            <FilterTabs<Filter>
              aria-label="Filtrar cuotas"
              value={filter}
              onChange={setFilter}
              options={FILTERS.map((value) => ({ value, label: FILTER_LABEL[value], count: all.filter(matches[value]).length }))}
            />
          }
        />
        <div className="mt-3">
          {isError ? (
            <Alert severity="error" className="my-6">
              No se pudieron cargar las cuotas. Intenta de nuevo en unos segundos.
            </Alert>
          ) : isLoading ? (
            <LoadingBlock />
          ) : (
            <Table>
              <caption className="sr-only">
                {mode === "month"
                  ? "Cuotas del mes. Selecciona una fila para ver la ficha del arriendo."
                  : "Cuotas del contrato."}
              </caption>
              <THead>
                <tr className="text-left">
                  {mode === "rental" ? <TH className="w-12">N°</TH> : null}
                  <TH>Vence</TH>
                  {mode === "month" ? <TH>Propiedad</TH> : null}
                  <TH className="hidden sm:table-cell">Estado</TH>
                  <TH align="right">Monto</TH>
                  <TH align="right" className="w-px">
                    <span className="sr-only">Acción</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((p) => (
                    <PaymentRow
                      key={p.id}
                      payment={p}
                      status={statusOf(p)}
                      today={today}
                      mode={mode}
                      onOpen={onOpenRental ? () => onOpenRental(p.rental) : undefined}
                      onRegister={canWrite ? () => setRegistering(p) : undefined}
                    />
                  ))
                ) : (
                  <TableEmptyRow colSpan={columns}>
                    {all.length
                      ? "No hay cuotas en este filtro."
                      : mode === "month"
                        ? "No vence ninguna cuota este mes."
                        : "Este contrato no tiene cuotas."}
                  </TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        <TotalLine label={TOTAL_LABEL[filter]} value={<Money amount={sum(rows.filter((p) => !p.voided))} />} />
        <p className="mt-10 max-w-[60ch] text-xs leading-relaxed text-tinta-3">
          El monto de cada cuota se fija al crear el contrato. Registrar un pago guarda la fecha y el método; desde ese momento el
          pago no se puede borrar.
        </p>
      </section>

      <RegisterPaymentPanel payment={registering} onClose={() => setRegistering(null)} today={today} />
      {footer}
    </>
  );
}

function PaymentRow({
  payment,
  status,
  today,
  mode,
  onOpen,
  onRegister,
}: {
  payment: Payment;
  status: InstallmentStatus;
  today: string;
  mode: "month" | "rental";
  onOpen?: () => void;
  /** Sin onRegister (el Invitado solo consulta), la fila no ofrece registrar el pago. */
  onRegister?: () => void;
}) {
  const late = status === "overdue";
  const muted = Boolean(payment.payment_date) || status === "voided";
  const place = payment.rental_detail.property;
  const shortStatus = late
    ? dueLabel(payment.due_date, today)
    : payment.payment_date
      ? "pagada"
      : status === "voided"
        ? "sin efecto"
        : dueLabel(payment.due_date, today);
  return (
    <TR onClick={onOpen} hover={Boolean(onOpen)}>
      {mode === "rental" ? <TD className="cifra text-tinta-3">{String(payment.number ?? "").padStart(2, "0")}</TD> : null}
      <TD className="whitespace-nowrap">
        <span className={cn("cifra", late ? "text-ladrillo" : muted && "text-tinta-3")}>
          {mode === "rental" ? formatMediumDate(payment.due_date) : formatShortDate(payment.due_date)}
        </span>
        <div className={cn("mt-0.5 text-xs sm:hidden", late ? "text-ladrillo" : "text-tinta-3")}>{shortStatus}</div>
      </TD>
      {mode === "month" ? (
        <TD className={cn(payment.payment_date && "text-tinta-2")}>
          {formatAddress(place)}
          <div className="mt-0.5 text-xs text-tinta-3">
            {place.town} · {payment.rental_detail.tenant.full_name}
          </div>
        </TD>
      ) : null}
      <TD className="hidden whitespace-nowrap sm:table-cell">
        <PaymentStatusCell payment={payment} status={status} today={today} />
      </TD>
      <TD
        align="right"
        className={cn("whitespace-nowrap", muted && "text-tinta-2", status === "voided" && "text-tinta-3 line-through")}
      >
        <RentAmount amount={payment.amount} uf={payment.amount_uf} estimated={payment.estimated} />
        {payment.late_fee || payment.late_fee_due ? (
          <div className="mt-0.5 text-xs text-tinta-3">+ {formatMoney(payment.late_fee || payment.late_fee_due)} de multa</div>
        ) : null}
      </TD>
      <TD align="right">
        {payment.payment_date ? (
          <DownloadLink
            path={`api/payments/${payment.id}/receipt/`}
            filename={`comprobante-${payment.due_date}.pdf`}
            className="hidden whitespace-nowrap text-xs text-tinta-2 sm:inline"
          >
            Comprobante
          </DownloadLink>
        ) : status === "voided" || !onRegister ? null : (
          <Button
            size="sm"
            variant="outline"
            color="neutral"
            onClick={(e) => {
              e.stopPropagation();
              onRegister();
            }}
          >
            {/* El botón es flex con gap: el espacio lo da el gap. */}
            Registrar<span className="hidden sm:inline">pago</span>
          </Button>
        )}
      </TD>
    </TR>
  );
}

function PaymentStatusCell({ payment, status, today }: { payment: Payment; status: InstallmentStatus; today: string }) {
  const detail = (text: string) => <div className="mt-0.5 text-xs text-tinta-3">{text}</div>;
  if (status === "ok" || status === "late") {
    const days = daysBetween(payment.due_date, payment.payment_date!);
    return (
      <>
        <span className="text-tinta-2">
          Pagada el <span className="cifra">{formatShortDate(payment.payment_date!)}</span>
        </span>
        {detail(
          [status === "late" ? `${days} ${plural(days, "día", "días")} tarde` : "", payment.payment_method ?? ""]
            .filter(Boolean)
            .join(" · "),
        )}
      </>
    );
  }
  if (status === "voided") {
    return (
      <>
        <span className="text-tinta-3">Sin efecto</span>
        {detail(
          payment.rental_detail.ended_on
            ? `contrato finalizado el ${formatMediumDate(payment.rental_detail.ended_on)}`
            : "contrato finalizado",
        )}
      </>
    );
  }
  if (status === "overdue") {
    return (
      <>
        <span className="text-ladrillo">{capitalize(dueLabel(payment.due_date, today))}</span>
        {detail("sin pago registrado")}
      </>
    );
  }
  return (
    <>
      <span>Vence {dueLabel(payment.due_date, today)}</span>
      {detail(payment.rental_detail.payment_method)}
    </>
  );
}

function MonthSentence({ month, currentMonth, state }: { month: string; currentMonth: string; state: ViewState }) {
  const cuotas = countWords(state.count, "cuota", "cuotas", { feminine: true });
  if (state.count === 0) return <>No vence ninguna cuota en {monthYear(month)}.</>;
  if (month < currentMonth) {
    return (
      <>
        En {monthYear(month)} vencieron {cuotas} por <Highlight>{formatMoney(state.expected)}</Highlight>.{" "}
        {state.overdueCount ? (
          <>
            Quedan{" "}
            <button type="button" className={signalLinkClasses} onClick={state.showOverdue}>
              {countWords(state.overdueCount, "impaga", "impagas", { feminine: true })}
            </button>
            .
          </>
        ) : (
          <>
            {state.paidCount === state.count ? "Todas están pagadas" : "No quedan cuotas impagas"}
            {state.lateCount ? `, ${countWords(state.lateCount, "con atraso", "con atraso", { feminine: true })}` : ""}.
          </>
        )}
      </>
    );
  }
  if (month > currentMonth) {
    return (
      <>
        En {monthYear(month)} vencen {cuotas} por <Highlight>{formatMoney(state.expected)}</Highlight>.
      </>
    );
  }
  return (
    <>
      En {monthNameFromISO(month)} se esperan <Highlight>{formatMoney(state.expected)}</Highlight> en {cuotas}. Llevas{" "}
      <Highlight>{formatMoney(state.collected)}</Highlight> recaudado
      {state.expected > state.collected ? ` y faltan ${formatMoney(state.expected - state.collected)}` : ", todo lo esperado"}
      {state.overdueCount ? (
        <>
          ;{" "}
          <button type="button" className={signalLinkClasses} onClick={state.showOverdue}>
            {state.overdueCount === 1
              ? "una cuota ya está atrasada"
              : `${numberWord(state.overdueCount, { feminine: true })} cuotas ya están atrasadas`}
          </button>
        </>
      ) : null}
      .
    </>
  );
}

/** "Av. Italia 1420, arrendado a Camila Rojas. De 12 cuotas hay dos pagadas, una atrasada y nueve por vencer." */
function RentalSentence({ rental, state }: { rental: Rental; state: ViewState }) {
  const { voided } = rental.installments;
  // Solo las partes con cuotas: nada de "cero por vencer".
  const parts: React.ReactNode[] = [];
  if (state.paidCount) parts.push(countWords(state.paidCount, "pagada", "pagadas", { feminine: true }));
  if (state.overdueCount) {
    parts.push(
      <button type="button" className={signalLinkClasses} onClick={state.showOverdue}>
        {countWords(state.overdueCount, "atrasada", "atrasadas", { feminine: true })}
      </button>,
    );
  }
  if (state.pendingCount) parts.push(countWords(state.pendingCount, "por vencer", "por vencer", { feminine: true }));
  return (
    <>
      <Highlight>{rentalAddress(rental)}</Highlight>, arrendado a {rental.tenant_detail?.full_name ?? "—"}. De {state.count}{" "}
      {plural(state.count, "cuota", "cuotas")} hay{" "}
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 ? (i === parts.length - 1 ? " y " : ", ") : null}
          {part}
        </React.Fragment>
      ))}
      .
      {voided
        ? ` ${capitalize(countWords(voided, "quedó", "quedaron", { feminine: true }))} sin efecto al finalizar el contrato.`
        : ""}
    </>
  );
}
