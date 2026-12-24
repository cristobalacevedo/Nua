import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Button,
  FilterTabs,
  GuardedActions,
  Highlight,
  LoadingBlock,
  Money,
  PageIntro,
  Pagination,
  SectionHeader,
  cn,
  linkClasses,
  useToast,
} from "../../components/ui";
import { AssignPanel } from "../../components/reconciliation/AssignPanel";
import { UploadStatementPanel } from "../../components/reconciliation/UploadStatementPanel";
import { useCanWrite, useMe } from "../../hooks/useMe";
import {
  MOVEMENTS_PAGE_SIZE,
  useConfirmExact,
  useDeleteStatement,
  useMovementAction,
  useMovements,
  useStatement,
  useStatements,
  type MovementAction,
} from "../../hooks/useReconciliation";
import { useUrlState } from "../../hooks/useUrlState";
import { apiErrorMessage } from "../../utils/apiErrors";
import { formatMediumDate, formatShortDate } from "../../utils/dates";
import { formatMoney } from "../../utils/formatters";
import { parsePublicId } from "../../utils/publicId";
import {
  RULE_LABEL,
  STATUSES,
  STATUS_LABEL,
  installmentPlace,
  feeNote,
  installmentsLabel,
} from "../../utils/reconciliation";
import { capitalize, countWords, numberWord } from "../../utils/text";
import type { BankMovement, BankStatement, MovementStatus, Suggestion } from "../../types/api";

/** Estados en la URL (?estado=), en español. */
const STATUS_PARAM: Record<MovementStatus, string> = {
  suggested: "por-confirmar",
  unmatched: "sin-coincidencia",
  reconciled: "conciliados",
  discarded: "descartados",
};
const statusFromParam = (value: string): MovementStatus =>
  STATUSES.find((status) => STATUS_PARAM[status] === value) ?? "suggested";

const period = (statement: BankStatement) =>
  statement.first_date && statement.last_date
    ? statement.first_date === statement.last_date
      ? formatMediumDate(statement.first_date)
      : `${formatShortDate(statement.first_date)} – ${formatMediumDate(statement.last_date)}`
    : "";

/**
 * Conciliación por cartola (RF07): se sube la cartola del banco, Nua sugiere qué cuota paga cada abono
 * (por código de pago, RUT o monto y fecha) y el corredor confirma, asigna a mano o descarta. Ningún pago se
 * registra sin su clic. Es de toda la cartera: un Corredor que ve solo sus propiedades no entra.
 */
export default function ReconciliationPage(): React.ReactElement {
  const me = useMe();
  const { canWrite, reason } = useCanWrite();
  const seesAll = me.data?.permissions?.see_all_properties !== false;
  const statements = useStatements();
  const [statementParam, setStatement] = useUrlState("cartola", "");
  const [statusParam, setStatusParam] = useUrlState("estado", "");
  const [uploadParam, setUpload] = useUrlState("subir", "");
  const [page, setPage] = useState(0);
  const status = statusFromParam(statusParam);
  const statementId = parsePublicId(statementParam) ?? statements.data?.[0]?.id ?? null;
  const statement = useStatement(statementId);

  const setStatus = (next: MovementStatus) => {
    setStatusParam(next === "suggested" ? null : STATUS_PARAM[next]);
    setPage(0);
  };
  const openStatement = (id: string) => {
    setStatement(id);
    setStatusParam(null);
    setPage(0);
  };

  const actions = (
    <div className="flex flex-wrap items-center gap-5 text-sm">
      <Link to="/dashboard/pagos" className={cn(linkClasses, "tactil text-tinta-2")}>
        Volver a Pagos
      </Link>
      {seesAll ? (
        <GuardedActions reason={reason}>
          <Button onClick={() => setUpload("1")} disabled={!canWrite}>
            Subir cartola
          </Button>
        </GuardedActions>
      ) : null}
    </div>
  );

  return (
    <>
      <PageIntro eyebrow="Pagos" title="Conciliación" titleId="t-conciliacion" actions={actions}>
        {!seesAll ? null : statement.data ? (
          <StatementSentence statement={statement.data} />
        ) : statements.data && statements.data.length === 0 ? (
          <>
            Sube la cartola del banco o el detalle de transferencias recibidas: Nua sugiere qué cuota paga cada abono y tú
            confirmas con un clic.
          </>
        ) : null}
      </PageIntro>

      {!seesAll ? (
        <Alert severity="info" className="mt-10">
          La conciliación abarca toda la cartera de la corredora y tu cuenta ve solo las propiedades a tu cargo. Pídele a un
          administrador que concilie la cartola.
        </Alert>
      ) : statements.isError ? (
        <Alert severity="error" className="mt-10">
          No se pudieron cargar las cartolas. Intenta de nuevo en unos segundos.
        </Alert>
      ) : statements.isLoading ? (
        <LoadingBlock />
      ) : (
        <>
          {statements.data && statements.data.length > 0 ? (
            <StatementList statements={statements.data} selected={statementId} onSelect={openStatement} />
          ) : null}
          {statement.data ? (
            <Movements
              statement={statement.data}
              status={status}
              onStatus={setStatus}
              page={page}
              onPage={setPage}
              canWrite={canWrite}
              onDeleted={() => setStatement(null)}
            />
          ) : statement.isError ? (
            <Alert severity="error" className="mt-10">
              No se encontró la cartola: puede que se haya eliminado.
            </Alert>
          ) : null}
        </>
      )}

      <UploadStatementPanel
        open={uploadParam === "1" && seesAll}
        onClose={() => setUpload(null)}
        onUploaded={(uploaded) => {
          setUpload(null);
          openStatement(uploaded.id);
        }}
      />
    </>
  );
}

function StatementSentence({ statement }: { statement: BankStatement }) {
  const { counts } = statement;
  const pending = counts.suggested + counts.unmatched;
  return (
    <>
      La cartola {period(statement) ? <>del {period(statement)} </> : null}trae{" "}
      <Highlight>{countWords(statement.movements_count, "abono", "abonos")}</Highlight>.{" "}
      {pending ? (
        <>
          {counts.suggested ? <>{capitalize(numberWord(counts.suggested, { pronoun: true }))} por confirmar</> : null}
          {counts.suggested && counts.unmatched ? " y " : null}
          {counts.unmatched ? (
            <>
              {counts.suggested ? numberWord(counts.unmatched, { pronoun: true }) : capitalize(numberWord(counts.unmatched, { pronoun: true }))}{" "}
              sin coincidencia
            </>
          ) : null}
          .
        </>
      ) : (
        <>Todos están conciliados o descartados.</>
      )}
    </>
  );
}

function StatementList({
  statements,
  selected,
  onSelect,
}: {
  statements: BankStatement[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="mt-12" aria-labelledby="t-cartolas">
      <SectionHeader id="t-cartolas" title="Cartolas subidas" />
      <ul className="mt-3 divide-y divide-linea border-b border-linea">
        {statements.map((s) => {
          const current = s.id === selected;
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => onSelect(s.id)}
                className={cn(
                  "tactil flex w-full flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-left text-sm",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento",
                  current ? "text-tinta" : "text-tinta-2 hover:text-tinta",
                )}
              >
                <span className={cn("min-w-0 break-words", current && "font-medium underline decoration-acento-vivo underline-offset-4")}>
                  {s.original_name}
                  <span className="ml-2 text-xs text-tinta-3">{period(s)}</span>
                </span>
                <span className="text-xs text-tinta-3">
                  {countWords(s.movements_count, "abono", "abonos")} ·{" "}
                  {countWords(s.counts.reconciled, "conciliado", "conciliados")} ·{" "}
                  {numberWord(s.counts.suggested + s.counts.unmatched, { pronoun: true })} por revisar
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface MovementsProps {
  statement: BankStatement;
  status: MovementStatus;
  onStatus: (status: MovementStatus) => void;
  page: number;
  onPage: (page: number) => void;
  canWrite: boolean;
  onDeleted: () => void;
}

function Movements({ statement, status, onStatus, page, onPage, canWrite, onDeleted }: MovementsProps) {
  const movements = useMovements(statement.id, status, page + 1);
  const confirmExact = useConfirmExact();
  const remove = useDeleteStatement();
  const toast = useToast();
  const [assigning, setAssigning] = useState<BankMovement | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { counts } = statement;

  const runExact = async () => {
    setError(null);
    try {
      const { confirmed } = await confirmExact.mutateAsync(statement.id);
      toast.show(`${countWords(confirmed, "pago registrado", "pagos registrados")} por código o RUT.`);
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudieron confirmar las sugerencias."));
    }
  };

  const runDelete = async () => {
    setError(null);
    try {
      await remove.mutateAsync(statement.id);
      toast.show(`Cartola eliminada: ${statement.original_name}`);
      onDeleted();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo eliminar la cartola."));
    } finally {
      setConfirmingDelete(false);
    }
  };

  return (
    <section className="mt-14" aria-labelledby="t-abonos">
      <SectionHeader
        id="t-abonos"
        title="Abonos"
        aside={
          <FilterTabs<MovementStatus>
            aria-label="Filtrar abonos"
            value={status}
            onChange={onStatus}
            options={STATUSES.map((value) => ({ value, label: STATUS_LABEL[value], count: counts[value] }))}
          />
        }
      />
      {canWrite ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
          {counts.exact > 0 ? (
            <Button onClick={runExact} loading={confirmExact.isPending}>
              {counts.exact === 1 ? "Confirmar la sugerencia" : `Confirmar las ${counts.exact} sugerencias`} por código o RUT
            </Button>
          ) : null}
          {counts.reconciled === 0 ? (
            confirmingDelete ? (
              <span className="flex flex-wrap items-center gap-3">
                <span>¿Eliminar la cartola y sus abonos?</span>
                <Button color="danger" onClick={runDelete} loading={remove.isPending} autoFocus>
                  Eliminar
                </Button>
                <Button variant="outline" color="neutral" onClick={() => setConfirmingDelete(false)}>
                  Cancelar
                </Button>
              </span>
            ) : (
              <button type="button" className={cn(linkClasses, "tactil text-tinta-3")} onClick={() => setConfirmingDelete(true)}>
                Eliminar cartola
              </button>
            )
          ) : null}
        </div>
      ) : null}
      {error ? (
        <Alert severity="error" className="mt-4">
          {error}
        </Alert>
      ) : null}

      <div className="mt-3">
        {movements.isError ? (
          <Alert severity="error" className="my-6">
            No se pudieron cargar los abonos. Intenta de nuevo en unos segundos.
          </Alert>
        ) : movements.isLoading ? (
          <LoadingBlock />
        ) : movements.data && movements.data.results.length ? (
          <>
            <ul className="divide-y divide-linea border-b border-linea" aria-label={`Abonos: ${STATUS_LABEL[status]}`}>
              {movements.data.results.map((m) => (
                <MovementItem key={m.id} movement={m} canWrite={canWrite} onAssign={() => setAssigning(m)} />
              ))}
            </ul>
            {movements.data.count > MOVEMENTS_PAGE_SIZE ? (
              <Pagination page={page} count={movements.data.count} rowsPerPage={MOVEMENTS_PAGE_SIZE} onPageChange={onPage} />
            ) : null}
          </>
        ) : (
          <p className="border-b border-linea py-6 text-sm text-tinta-3">No hay abonos en este filtro.</p>
        )}
      </div>

      <StatementNotes statement={statement} />
      <AssignPanel movement={assigning} onClose={() => setAssigning(null)} />
    </section>
  );
}

function StatementNotes({ statement }: { statement: BankStatement }) {
  const notes: string[] = [];
  if (statement.debits_skipped) notes.push(`${countWords(statement.debits_skipped, "cargo omitido", "cargos omitidos")}`);
  if (statement.duplicates_skipped)
    notes.push(`${countWords(statement.duplicates_skipped, "abono ya importado", "abonos ya importados")} en otra cartola`);
  return (
    <div className="mt-8 max-w-[70ch] space-y-3 text-xs leading-relaxed text-tinta-3">
      {notes.length ? <p>Al leer la cartola: {notes.join(" y ")}.</p> : null}
      {statement.row_errors_count ? (
        <Alert severity="warning">
          {capitalize(countWords(statement.row_errors_count, "fila no se pudo leer", "filas no se pudieron leer", { feminine: true }))}:{" "}
          {statement.row_errors.map((e) => `fila ${e.row} (${e.message.replace(/\.$/, "")})`).join("; ")}
          {statement.row_errors_count > statement.row_errors.length ? "…" : "."}
        </Alert>
      ) : null}
      <p>
        Confirmar registra el pago de la cuota con la fecha del abono, como transferencia: desde ese momento no se puede borrar.
        &ldquo;Deshacer&rdquo; anula ese registro y deja el abono por conciliar.
      </p>
    </div>
  );
}

function MovementItem({ movement, canWrite, onAssign }: { movement: BankMovement; canWrite: boolean; onAssign: () => void }) {
  const action = useMovementAction();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const open = movement.status === "suggested" || movement.status === "unmatched";

  const run = async (name: MovementAction, suggestion?: Suggestion) => {
    setError(null);
    try {
      await action.mutateAsync({ id: movement.id, action: name, payments: suggestion?.installments.map((i) => i.id) });
      const messages: Record<MovementAction, string> = {
        confirm: `Pago registrado: ${formatMoney(movement.amount)}${suggestion ? ` · ${installmentPlace(suggestion.installments[0])}` : ""}`,
        discard: "Abono descartado.",
        restore: "Abono restaurado: vuelve a revisarse.",
        undo: "Conciliación deshecha: se anuló el registro del pago.",
      };
      toast.show(messages[name]);
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo completar la acción. Intenta de nuevo."));
    } finally {
      setConfirmingUndo(false);
    }
  };

  const details = [movement.rut ? `RUT ${movement.rut}` : "", movement.reference ? `Op. ${movement.reference}` : "", `fila ${movement.row}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
      <div className="cifra text-sm text-tinta-2">{formatShortDate(movement.date)}</div>
      <div className="min-w-0">
        <p className="break-words text-sm">{movement.description || "Sin glosa"}</p>
        <p className="mt-0.5 break-words text-xs text-tinta-3">{details}</p>

        {movement.status === "suggested"
          ? movement.suggestions.map((s) => (
              <div key={s.installments.map((i) => i.id).join()} className="mt-3 border-l-2 border-acento-vivo pl-3">
                <p className="text-sm">
                  {installmentsLabel(s.installments)} · {installmentPlace(s.installments[0])}
                </p>
                <p className="mt-0.5 text-xs text-tinta-3">
                  Sugerida {RULE_LABEL[s.rule]} · {s.installments[0].rental.payment_code}
                  {feeNote(s.installments)}
                </p>
                {canWrite ? (
                  <Button size="sm" className="mt-2" onClick={() => run("confirm", s)} loading={action.isPending}>
                    Confirmar
                  </Button>
                ) : null}
              </div>
            ))
          : null}
        {movement.status === "unmatched" ? (
          <p className="mt-2 text-xs text-tinta-3">Ninguna cuota pendiente calza con este abono.</p>
        ) : null}
        {movement.status === "reconciled" && movement.payments.length ? (
          <p className="mt-2 text-sm">
            Pagó {installmentsLabel(movement.payments).replace(/^C/, "c")} · {installmentPlace(movement.payments[0])}
            <span className="block text-xs text-tinta-3">
              Conciliado {movement.rule ? RULE_LABEL[movement.rule] : ""}
              {feeNote(movement.payments)}
              {movement.reconciled_by_name ? ` por ${movement.reconciled_by_name}` : ""}
            </span>
          </p>
        ) : null}
        {error ? (
          <Alert severity="error" className="mt-3">
            {error}
          </Alert>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 sm:flex-col sm:items-end">
        <Money amount={movement.amount} className="font-medium" />
        {canWrite && open ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <button type="button" className={cn(linkClasses, "tactil")} onClick={onAssign}>
              Asignar a mano
            </button>
            <button type="button" className={cn(linkClasses, "tactil text-tinta-3")} onClick={() => run("discard")}>
              Descartar
            </button>
          </span>
        ) : null}
        {canWrite && movement.status === "discarded" ? (
          <button type="button" className={cn(linkClasses, "tactil text-xs")} onClick={() => run("restore")}>
            Restaurar
          </button>
        ) : null}
        {canWrite && movement.status === "reconciled" ? (
          confirmingUndo ? (
            <span className="flex flex-wrap items-center gap-2 text-xs">
              <span>¿Anular el registro del pago?</span>
              <Button size="sm" color="danger" onClick={() => run("undo")} loading={action.isPending} autoFocus>
                Deshacer
              </Button>
              <Button size="sm" variant="outline" color="neutral" onClick={() => setConfirmingUndo(false)}>
                No
              </Button>
            </span>
          ) : (
            <button type="button" className={cn(linkClasses, "tactil text-xs text-tinta-3")} onClick={() => setConfirmingUndo(true)}>
              Deshacer
            </button>
          )
        ) : null}
      </div>
    </li>
  );
}
