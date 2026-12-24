import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, LeaderRow, Leaders, LoadingBlock, Money, SidePanel, linkClasses, useToast } from "../ui";
import { PrivateImage, PrivateImageLink } from "../PrivateFile";
import { useExpense, useExpenseActions } from "../../hooks/useExpenses";
import { useCanWrite } from "../../hooks/useMe";
import { apiErrorMessage, sheetLoadError } from "../../utils/apiErrors";
import { formatLongDate, formatMediumDate } from "../../utils/dates";
import { categoryLabel } from "../../utils/expenses";
import { formatAddress } from "../../utils/formatters";
import type { PublicId } from "../../types/api";

/**
 * Ficha de un gasto (anexos/mockup/libro/gastos.html): propiedad, propietario, categoría, fecha,
 * monto y la boleta adjunta. Un gasto no se edita: si está mal, se elimina y se registra de nuevo.
 */
export function ExpenseSheet({ expenseId, onClose }: { expenseId: PublicId | null; onClose: () => void }) {
  const expense = useExpense(expenseId);
  const { remove } = useExpenseActions();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const data = expense.data;

  useEffect(() => setConfirm(false), [expenseId]);

  const doRemove = async () => {
    if (!data) return;
    try {
      await remove.mutateAsync(data.id);
      toast.show("Gasto eliminado.");
      onClose();
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo eliminar el gasto."), { tone: "signal" });
      setConfirm(false);
    }
  };

  const { canWrite, reason } = useCanWrite();
  const footer = !data ? null : !canWrite ? (
    <p className="w-full text-xs text-tinta-3">{reason}</p>
  ) : (
      confirm ? (
        <>
          <p className="w-full text-sm">¿Eliminar este gasto? No se puede deshacer.</p>
          <Button color="danger" loading={remove.isPending} onClick={doRemove} autoFocus>
            Eliminar
          </Button>
          <Button variant="outline" color="neutral" disabled={remove.isPending} onClick={() => setConfirm(false)}>
            Cancelar
          </Button>
        </>
      ) : (
        <Button variant="outline" color="danger" onClick={() => setConfirm(true)}>
          Eliminar gasto
        </Button>
      )
    );

  return (
    <SidePanel
      open={expenseId != null}
      onClose={onClose}
      disableDismiss={remove.isPending}
      label="Gasto"
      title={data ? data.description : expense.isError ? "Gasto" : "Cargando…"}
      subtitle={data ? `${categoryLabel(data.category)} · ${formatLongDate(data.date)}` : null}
      footer={footer}
    >
      {expense.isLoading ? (
        <LoadingBlock />
      ) : expense.isError || !data ? (
        <Alert severity="error">{sheetLoadError(expense.error, "el gasto")}</Alert>
      ) : (
        <>
          <Leaders className="mt-8">
            <LeaderRow label="Propiedad">
              <Link to={`/dashboard/propiedades?propiedad=${data.property}`} className={linkClasses}>
                {formatAddress(data.property_detail)}
              </Link>
            </LeaderRow>
            <LeaderRow label="Propietario">{data.property_detail.landlord?.full_name ?? "—"}</LeaderRow>
            <LeaderRow label="Categoría">{categoryLabel(data.category)}</LeaderRow>
            <LeaderRow label="Fecha" mono>
              {formatMediumDate(data.date)}
            </LeaderRow>
            <LeaderRow label="Monto" valueClassName="font-medium">
              <Money amount={data.amount} />
            </LeaderRow>
          </Leaders>
          <h3 className="mt-10 text-lg font-medium">Boleta o factura</h3>
          {data.invoice_image ? (
            <PrivateImageLink src={data.invoice_image} className="mt-3 block">
              <PrivateImage
                src={data.invoice_image}
                alt={`Boleta de ${data.description}`}
                className="max-h-96 w-full rounded-sm border border-linea object-contain"
              />
              <span className={`${linkClasses} mt-2 inline-block text-xs text-tinta-2`}>Abrir en otra pestaña</span>
            </PrivateImageLink>
          ) : (
            <p className="mt-3 text-sm text-tinta-3">No se adjuntó boleta.</p>
          )}
        </>
      )}
    </SidePanel>
  );
}
