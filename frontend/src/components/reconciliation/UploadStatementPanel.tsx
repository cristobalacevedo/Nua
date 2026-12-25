import React, { useState } from "react";
import { Alert, Button, SidePanel } from "../ui";
import { useUploadStatement } from "../../hooks/useReconciliation";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { STATEMENT_ACCEPT, statementFileProblem } from "../../utils/reconciliation";
import type { BankStatement } from "../../types/api";

interface UploadStatementPanelProps {
  open: boolean;
  onClose: () => void;
  /** La cartola recién importada: la página la abre. */
  onUploaded: (statement: BankStatement) => void;
}

/** Subir una cartola o el detalle de transferencias recibidas (.pdf, .xlsx o .csv). */
export function UploadStatementPanel({ open, onClose, onUploaded }: UploadStatementPanelProps) {
  const upload = useUploadStatement();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setFile(null);
    setError(null);
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = statementFileProblem(file);
    if (problem || !file) {
      setError(problem);
      return;
    }
    try {
      const statement = await upload.mutateAsync(file);
      setFile(null);
      setError(null);
      onUploaded(statement);
    } catch (err) {
      setError(apiFieldErrors(err).file ?? apiErrorMessage(err, "No se pudo leer la cartola. Intenta de nuevo."));
    }
  };

  return (
    <SidePanel
      open={open}
      onClose={close}
      disableDismiss={upload.isPending}
      label="Conciliación"
      title="Subir cartola"
      subtitle="Cartola del banco o detalle de transferencias recibidas"
      footer={
        <>
          <Button type="submit" form="form-cartola" loading={upload.isPending}>
            Subir y revisar
          </Button>
          <Button variant="outline" color="neutral" onClick={close} disabled={upload.isPending}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-cartola" className="mt-8 space-y-6" noValidate onSubmit={submit}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        <label className="block text-sm">
          <span className="mb-1.5 block text-xs text-tinta-3">Archivo .pdf, .xlsx o .csv, hasta 5 MB</span>
          <input
            type="file"
            accept={STATEMENT_ACCEPT}
            aria-label="Archivo de la cartola"
            className="block w-full pt-2 text-xs text-tinta-2 file:mr-3 file:rounded-sm file:border file:border-linea file:bg-papel file:px-3 file:py-1.5 file:text-xs file:text-tinta"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
          />
        </label>
        <div className="space-y-3 text-xs leading-relaxed text-tinta-2">
          <p>
            Nua busca la fila de encabezados y lee <strong className="font-medium text-tinta">Fecha</strong> y{" "}
            <strong className="font-medium text-tinta">Monto</strong> (o <strong className="font-medium text-tinta">Abono</strong>{" "}
            y Cargo). Si están, usa también la glosa o descripción, el RUT y el número de operación.
          </p>
          <p>
            El PDF debe ser el que descargas del banco: una cartola escaneada, una foto o un PDF con clave no se pueden leer.
          </p>
          <p>
            Solo los abonos se revisan. Para cada uno se sugiere la cuota que paga: por el código de pago del contrato en el
            comentario, por el RUT del arrendatario o, si no hay ninguno, por el monto exacto con vencimiento a 3 días hábiles.
            Ningún pago se registra hasta que lo confirmes.
          </p>
          <p className="text-tinta-3">
            Un abono que ya venía en una cartola anterior no se importa de nuevo. El archivo cuenta para el almacenamiento de tu
            plan.
          </p>
        </div>
      </form>
    </SidePanel>
  );
}
