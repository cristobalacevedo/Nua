import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Cifra,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  Select,
  SidePanel,
  TextField,
  TotalLine,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { DownloadLink } from "../DownloadLink";
import { useSettlementActions, useSettlementPreview, useSettlements } from "../../hooks/useDocuments";
import { useCanWrite, useMe } from "../../hooks/useMe";
import { apiErrorMessage } from "../../utils/apiErrors";
import { addMonths, formatShortDate, monthYear } from "../../utils/dates";
import { formatMoney } from "../../utils/formatters";
import { capitalize } from "../../utils/text";
import type { IssuedDocument, Person, SettlementPreview } from "../../types/api";

/**
 * Liquidaciones de un propietario (RF08): lo cobrado en el mes menos la comisión y los gastos de sus
 * propiedades. Una emitida no cambia; para corregirla se anula, con motivo, y se emite otra.
 * Reúne todas las propiedades de la persona, así que la ve quien ve toda la cartera.
 */
export function SettlementsSection({ landlord, today }: { landlord: Person; today: string }) {
  const { data: me } = useMe();
  const { canWrite } = useCanWrite();
  const allowed = me?.permissions?.see_all_properties !== false;
  const settlements = useSettlements(landlord.id, allowed);
  const [issuing, setIssuing] = useState(false);
  if (!allowed) return null;
  const list = settlements.data ?? [];
  return (
    <section aria-labelledby="t-liquidaciones">
      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 id="t-liquidaciones" className="text-lg font-medium">
          Liquidaciones
        </h3>
        {canWrite ? (
          <button type="button" className={cn(linkClasses, "tactil text-sm")} onClick={() => setIssuing(true)}>
            Liquidar un mes
          </button>
        ) : null}
      </div>
      {settlements.isLoading ? (
        <LoadingBlock />
      ) : settlements.isError ? (
        <Alert severity="error" className="mt-3">
          No se pudieron cargar las liquidaciones. Intenta de nuevo en unos segundos.
        </Alert>
      ) : list.length ? (
        <ul className="mt-2 text-sm">
          {list.map((document) => (
            <SettlementRow key={document.id} document={document} canWrite={canWrite} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Todavía no se le ha emitido ninguna.</p>
      )}
      <SettlementPanel open={issuing} landlord={landlord} today={today} onClose={() => setIssuing(false)} />
    </section>
  );
}

function SettlementRow({ document, canWrite }: { document: IssuedDocument; canWrite: boolean }) {
  const { voidOne } = useSettlementActions();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const month = monthYear(document.month!);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) {
      setError("Escribe por qué se anula.");
      return;
    }
    try {
      await voidOne.mutateAsync({ id: document.id, reason: reason.trim() });
      toast.show(`Liquidación ${document.code} anulada.`);
      setAsking(false);
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo anular la liquidación. Intenta de nuevo."));
    }
  };

  return (
    <li className="border-b border-linea-2 py-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <span className={cn(document.void && "text-tinta-3")}>
          {capitalize(month)}
          <span className="mt-0.5 block text-xs text-tinta-3">
            <Cifra>{document.code}</Cifra>
            {document.void ? ` · anulada: ${document.void.reason}` : ""}
          </span>
        </span>
        <span className="text-right">
          <Money amount={document.total} className={cn(document.void && "text-tinta-3 line-through")} />
          <span className="mt-0.5 flex justify-end gap-3 text-xs">
            <DownloadLink
              path={`api/documents/${document.id}/pdf/`}
              filename={`liquidacion-${document.code}.pdf`}
              className="tactil"
              aria-label={`Descargar la liquidación de ${month}`}
            >
              PDF
            </DownloadLink>
            {canWrite && !document.void && !asking ? (
              <button
                type="button"
                className={cn(linkClasses, "tactil text-tinta-3")}
                aria-label={`Anular la liquidación de ${month}`}
                onClick={() => setAsking(true)}
              >
                Anular
              </button>
            ) : null}
          </span>
        </span>
      </div>
      {asking ? (
        <form className="mt-3 space-y-3" noValidate onSubmit={submit}>
          <TextField
            label="¿Por qué se anula?"
            value={reason}
            maxLength={255}
            autoFocus
            onChange={(e) => setReason(e.target.value)}
            error={Boolean(error)}
            helperText={error ?? "Queda escrito en el documento. Después puedes emitir otra del mismo mes."}
          />
          <div className="flex gap-3">
            <Button size="sm" type="submit" color="danger" loading={voidOne.isPending}>
              Anular la liquidación
            </Button>
            <Button size="sm" variant="outline" color="neutral" disabled={voidOne.isPending} onClick={() => setAsking(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

/** Este mes y los once anteriores, del más reciente al más antiguo ("AAAA-MM"). */
const lastMonths = (today: string): string[] =>
  Array.from({ length: 12 }, (_, i) => addMonths(`${today.slice(0, 7)}-01`, -i).slice(0, 7));

function SettlementPanel({
  open,
  landlord,
  today,
  onClose,
}: {
  open: boolean;
  landlord: Person;
  today: string;
  onClose: () => void;
}) {
  const months = lastMonths(today);
  const [month, setMonth] = useState(months[0]);
  const [error, setError] = useState<string | null>(null);
  const preview = useSettlementPreview(open ? landlord.id : null, month);
  const { issue } = useSettlementActions();
  const toast = useToast();
  const data = preview.data;
  const empty = data != null && !data.payments.length && !data.expenses.length;

  useEffect(() => {
    if (open) {
      setMonth(today.slice(0, 7));
      setError(null);
    }
  }, [open, today]);

  const submit = async () => {
    setError(null);
    try {
      const document = await issue.mutateAsync({ landlord: landlord.id, month });
      toast.show(`Liquidación ${document.code} emitida: ${formatMoney(document.total)}.`);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo emitir la liquidación. Intenta de nuevo."));
    }
  };

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      disableDismiss={issue.isPending}
      label="Liquidación"
      title={capitalize(monthYear(month))}
      subtitle={landlord.full_name || `${landlord.name} ${landlord.surname}`}
      footer={
        <>
          <Button onClick={submit} loading={issue.isPending} disabled={!data || empty || Boolean(data.blocked)}>
            Emitir liquidación
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={issue.isPending}>
            Cancelar
          </Button>
        </>
      }
    >
      <div className="mt-8 space-y-6">
        {error ? <Alert severity="error">{error}</Alert> : null}
        <Select label="Mes" value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>
              {capitalize(monthYear(m))}
            </option>
          ))}
        </Select>
        {preview.isLoading ? (
          <LoadingBlock />
        ) : !data ? (
          <Alert severity="error">No se pudo calcular la liquidación. Intenta de nuevo en unos segundos.</Alert>
        ) : data.blocked ? (
          <Alert severity="info">{data.blocked}</Alert>
        ) : empty ? (
          <p className="text-sm text-tinta-3">No hay pagos ni gastos por liquidar en {monthYear(month)}.</p>
        ) : (
          <PreviewDetails preview={data} />
        )}
      </div>
    </SidePanel>
  );
}

function PreviewDetails({ preview }: { preview: SettlementPreview }) {
  const { totals, account } = preview;
  return (
    <>
      {preview.payments.length ? (
        <div>
          <h3 className="text-sm font-medium">Pagos recibidos</h3>
          <ul className="mt-1 text-sm">
            {preview.payments.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2">
                <span>
                  {p.property}
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {p.tenant} · {p.installment} · pagada el <Cifra>{formatShortDate(p.date)}</Cifra>
                    {p.late_fee ? ` · con ${formatMoney(p.late_fee)} de multa` : ""}
                  </span>
                </span>
                <Money amount={p.rent + p.late_fee} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {preview.expenses.length ? (
        <div>
          <h3 className="text-sm font-medium">Gastos</h3>
          <ul className="mt-1 text-sm">
            {preview.expenses.map((e, i) => (
              <li key={i} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2">
                <span>
                  {e.description || e.category}
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {e.property} · <Cifra>{formatShortDate(e.date)}</Cifra>
                  </span>
                </span>
                <Money amount={e.amount} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <Leaders>
          <LeaderRow label="Arriendos">
            <Money amount={totals.rent} />
          </LeaderRow>
          {totals.late_fees ? (
            <LeaderRow label="Multas por atraso">
              <Money amount={totals.late_fees} />
            </LeaderRow>
          ) : null}
          <LeaderRow label="Comisión de administración">
            <Money amount={-totals.commission} />
          </LeaderRow>
          <LeaderRow label="Gastos">
            <Money amount={-totals.expenses} />
          </LeaderRow>
        </Leaders>
        <TotalLine label={preview.total < 0 ? "Saldo en contra" : "Total a transferir"} value={<Money amount={preview.total} />} />
      </div>
      <p className="text-xs leading-relaxed text-tinta-3">
        Se transfiere a {account.bank}, {account.type.toLowerCase()} terminada en <Cifra>{account.last_digits}</Cifra>. Al emitirla,
        sus pagos y gastos ya no se pueden cambiar; lo que se registre después de este mes entra en la siguiente.
      </p>
    </>
  );
}
