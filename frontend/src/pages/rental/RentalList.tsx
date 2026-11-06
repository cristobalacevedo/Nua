import React, { useState } from "react";
import {
  AddIcon,
  Alert,
  Button,
  Chip,
  DeleteIcon,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MoreHorizIcon,
  PageHeader,
  Pagination,
  ReceiptLongIcon,
  Snackbar,
  Spinner,
  TableContainer,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableEmptyRow,
  WarningAmberRoundedIcon,
  buttonClasses,
  iconButtonClasses,
} from "../../components/ui";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, PaginatedResponse } from "../../utils/api";

interface Rental {
  id: number;
  tenant_detail?: {
    id: number;
    full_name: string;
    rut: string;
  };
  property_detail?: {
    id: number;
    street_name: string;
    num1: string;
    town_name: string;
  };
  price_clp: number;
  duration_months: number;
  start_date: string;
  active: boolean;
}

const RentalList: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedRental, setSelectedRental] = useState<Rental | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(10);

  const [snackbar, setSnackbar] = useState({ 
    open: false, 
    message: "", 
    severity: "success" as "success" | "error" | "info" | "warning" 
  });

  const { data, isLoading, isError } = useQuery<PaginatedResponse<Rental>>({
    queryKey: ['rentals', page],
    queryFn: async () => {
      const res = await api.get(`api/rentals/?page=${page + 1}`);
      return res.data;
    },
    placeholderData: (prev) => prev,
  });

  const rentals = data?.results || [];
  const totalCount = data?.count || 0;

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, active }: { id: number, active: boolean }) => {
      await api.patch(`api/rentals/${id}/`, { active });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['available-properties'] });
      queryClient.invalidateQueries({ queryKey: ['properties'] });
      queryClient.invalidateQueries({ queryKey: ['properties-all'] });

      if (selectedRental) {
        setSelectedRental({ ...selectedRental, active: variables.active });
      }
      setSnackbar({
        open: true,
        message: `Arriendo ${variables.active ? 'activado' : 'finalizado'} con éxito. La propiedad vuelve a estar disponible.`,
        severity: "success"
      });
      setConfirmDialogOpen(false);
    },
    onError: (err: any) => {
      const data = err.response?.data;
      setSnackbar({
        open: true,
        message: [data?.detail, data?.active].flat().filter(Boolean).join(" ") || "Error al actualizar el estado del arriendo",
        severity: "error"
      });
      setConfirmDialogOpen(false);
    }
  });

  const handleToggleClick = () => {
    if (selectedRental?.active) {
      setConfirmDialogOpen(true);
    }
  };

  const confirmToggle = () => {
    if (selectedRental) {
      toggleActiveMutation.mutate({ id: selectedRental.id, active: false });
    }
  };

  const deleteRentalMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`api/rentals/${id}/`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['available-properties'] });
      queryClient.invalidateQueries({ queryKey: ['properties'] });
      queryClient.invalidateQueries({ queryKey: ['properties-all'] });
      setSnackbar({
        open: true,
        message: "Arriendo eliminado exitosamente. La propiedad vuelve a estar disponible.",
        severity: "success"
      });
      setDeleteConfirmOpen(false);
      setDialogOpen(false);
      setSelectedRental(null);
    },
    onError: (err: any) => {
      setSnackbar({
        open: true,
        message: err.response?.data?.detail || "Error al eliminar el arriendo",
        severity: "error"
      });
      setDeleteConfirmOpen(false);
    }
  });

  const confirmDelete = () => {
    if (selectedRental) {
      deleteRentalMutation.mutate(selectedRental.id);
    }
  };

  const calculateEndDate = (startDate: string, durationMonths: number) => {
    if (!startDate) return "";
    const start = new Date(startDate + 'T12:00:00');
    if (isNaN(start.getTime())) return "";
    const end = new Date(start);
    end.setMonth(end.getMonth() + durationMonths);
    end.setDate(end.getDate() - 1);
    return end.toLocaleDateString("es-CL", { year: 'numeric', month: '2-digit', day: '2-digit' });
  };

  const detailRow = (label: string, value: React.ReactNode) => (
    <p className="text-sm text-slate-700 dark:text-slate-300">
      <span className="font-semibold text-slate-900 dark:text-white">{label}:</span> {value}
    </p>
  );

  return (
    <div className="w-full">
      <PageHeader
        title="Lista de Arriendos"
        subtitle="Contratos vigentes y finalizados, con acceso a su calendario de pagos."
        actions={
          <Link to="/dashboard/arriendos/nuevo" className={buttonClasses()}>
            <AddIcon />
            Nuevo Arriendo
          </Link>
        }
      />

      {isError && <Alert severity="error" className="mb-4">Error al cargar los arriendos</Alert>}

      <TableContainer>
        <Table>
          <THead>
            <tr>
              <TH>ID</TH>
              <TH>Arrendatario</TH>
              <TH>Propiedad</TH>
              <TH>Valor Mensual</TH>
              <TH>Duración</TH>
              <TH align="center">Estado</TH>
              <TH align="center">Acciones</TH>
            </tr>
          </THead>
          <TBody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-10">
                  <div className="flex justify-center"><Spinner /></div>
                </td>
              </tr>
            ) : rentals.length === 0 ? (
              <TableEmptyRow colSpan={7}>No hay contratos de arriendo registrados</TableEmptyRow>
            ) : (
              rentals.map((rental) => (
                <TR key={rental.id}>
                  <TD className="font-mono text-xs text-slate-500">#{rental.id}</TD>
                  <TD className="font-medium text-slate-900 dark:text-white">{rental.tenant_detail?.full_name || 'N/A'}</TD>
                  <TD>{rental.property_detail?.street_name} {rental.property_detail?.num1}</TD>
                  <TD className="tabular-nums">${rental.price_clp.toLocaleString("es-CL")}</TD>
                  <TD>{rental.duration_months} meses</TD>
                  <TD align="center">
                    <Chip
                      label={rental.active ? "ACTIVO" : "FINALIZADO"}
                      color={rental.active ? "success" : "default"}
                    />
                  </TD>
                  <TD align="center">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        to={`${rental.id}/pagos`}
                        aria-label={`Ver pagos del arriendo ${rental.id}`}
                        title="Ver Pagos"
                        className={iconButtonClasses({ color: "secondary", size: "sm" })}
                      >
                        <ReceiptLongIcon />
                      </Link>
                      <IconButton
                        label={`Ver ficha del arriendo ${rental.id}`}
                        color="primary"
                        size="sm"
                        onClick={() => { setSelectedRental(rental); setDialogOpen(true); }}
                      >
                        <MoreHorizIcon />
                      </IconButton>
                    </div>
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <Pagination page={page} count={totalCount} rowsPerPage={rowsPerPage} onPageChange={(p) => handleChangePage(null, p)} />
      </TableContainer>

      {/* Details Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} size="sm">
        <DialogTitle showClose>Ficha de Arriendo: #{selectedRental?.id}</DialogTitle>
        <DialogContent>
            {selectedRental && (
                <div>
                    <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400">Detalles del Contrato</h3>
                    <Divider className="mb-3 mt-1" />
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                        <div className="space-y-1">
                            {detailRow("Arrendatario", selectedRental.tenant_detail?.full_name)}
                            {detailRow("RUT", selectedRental.tenant_detail?.rut)}
                        </div>
                        <div className="space-y-1">
                            {detailRow("Propiedad", `${selectedRental.property_detail?.street_name ?? ""} ${selectedRental.property_detail?.num1 ?? ""}`)}
                            {detailRow("Comuna", selectedRental.property_detail?.town_name)}
                        </div>
                        <div className="space-y-1">
                            {detailRow("Monto Mensual", `$${selectedRental.price_clp.toLocaleString("es-CL")}`)}
                            {detailRow("Duración", `${selectedRental.duration_months} meses`)}
                        </div>
                        <div className="space-y-1">
                            {detailRow("Fecha Inicio", new Date(selectedRental.start_date + 'T12:00:00').toLocaleDateString("es-CL"))}
                            {detailRow("Fecha Término", calculateEndDate(selectedRental.start_date, selectedRental.duration_months))}
                        </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                        <div>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Estado del Arriendo</p>
                            <Chip
                                size="md"
                                className="mt-1.5"
                                label={selectedRental.active ? "ACTIVO / VIGENTE" : "FINALIZADO"}
                                color={selectedRental.active ? "success" : "default"}
                            />
                        </div>
                        <div className="flex gap-2">
                            {selectedRental.active && (
                                <Button variant="outline" color="warning" size="sm" onClick={handleToggleClick}>
                                    Finalizar Arriendo
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                color="danger"
                                size="sm"
                                startIcon={<DeleteIcon />}
                                onClick={() => setDeleteConfirmOpen(true)}
                            >
                                Eliminar
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </DialogContent>
        <DialogActions>
            <Button variant="ghost" color="neutral" onClick={() => setDialogOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Confirmation Dialog for Toggle Active */}
      <Dialog open={confirmDialogOpen} onClose={() => setConfirmDialogOpen(false)} size="xs">
        <DialogTitle icon={<WarningAmberRoundedIcon />}>¿Confirmar finalización de arriendo?</DialogTitle>
        <DialogContent>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Esta acción marcará el contrato como finalizado y la propiedad quedará disponible para un nuevo arriendo.
                Los pagos pendientes seguirán registrados en el sistema.
            </p>
        </DialogContent>
        <DialogActions>
            <Button variant="ghost" color="neutral" onClick={() => setConfirmDialogOpen(false)}>Cancelar</Button>
            <Button onClick={confirmToggle} color="warning" loading={toggleActiveMutation.isPending}>Confirmar</Button>
        </DialogActions>
      </Dialog>

      {/* Delete Rental Confirmation Dialog */}
      <Dialog
        open={deleteConfirmOpen}
        onClose={() => !deleteRentalMutation.isPending && setDeleteConfirmOpen(false)}
        disableDismiss={deleteRentalMutation.isPending}
        size="xs"
      >
        <DialogTitle icon={<DeleteIcon />}>¿Eliminar contrato de arriendo?</DialogTitle>
        <DialogContent>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Esta acción eliminará el contrato de arriendo #{selectedRental?.id} permanentemente, junto con sus cuotas pendientes. La propiedad quedará disponible para un nuevo arriendo. Si el contrato ya tiene pagos registrados no se podrá eliminar: en ese caso, finalízalo para conservar el historial de pagos.
            </p>
        </DialogContent>
        <DialogActions>
            <Button variant="ghost" color="neutral" onClick={() => setDeleteConfirmOpen(false)} disabled={deleteRentalMutation.isPending}>Cancelar</Button>
            <Button onClick={confirmDelete} color="danger" loading={deleteRentalMutation.isPending}>
                {deleteRentalMutation.isPending ? "Eliminando..." : "Eliminar Definitivamente"}
            </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        severity={snackbar.severity}
        message={snackbar.message}
      />
    </div>
  );
};

export default RentalList;
