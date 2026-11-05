import React, { useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  IconButton,
  Alert,
  Button,
  Snackbar,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  TablePagination,
  Grid,
} from "@mui/material";
import { MoreHoriz, Add as AddIcon, ReceiptLong as ReceiptLongIcon, Delete as DeleteIcon } from "@mui/icons-material";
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

  return (
    <Box sx={{ p: 3, width: '100%', boxSizing: 'border-box' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4">Lista de Arriendos</Typography>
        <Button
          variant="contained"
          color="primary"
          startIcon={<AddIcon />}
          component={Link}
          to="/dashboard/arriendos/nuevo"
        >
          Nuevo Arriendo
        </Button>
      </Box>

      {isError && <Alert severity="error" sx={{ mb: 2 }}>Error al cargar los arriendos</Alert>}

      <TableContainer component={Paper}>
        <Table>
          <TableHead sx={{ bgcolor: 'action.hover' }}>
            <TableRow>
              <TableCell><strong>ID</strong></TableCell>
              <TableCell><strong>Arrendatario</strong></TableCell>
              <TableCell><strong>Propiedad</strong></TableCell>
              <TableCell><strong>Valor Mensual</strong></TableCell>
              <TableCell><strong>Duración</strong></TableCell>
              <TableCell align="center"><strong>Estado</strong></TableCell>
              <TableCell align="center"><strong>Acciones</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}><CircularProgress size={30} /></TableCell></TableRow>
            ) : rentals.length === 0 ? (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}>No hay contratos de arriendo registrados</TableCell></TableRow>
            ) : (
              rentals.map((rental) => (
                <TableRow key={rental.id} hover>
                  <TableCell>{rental.id}</TableCell>
                  <TableCell>{rental.tenant_detail?.full_name || 'N/A'}</TableCell>
                  <TableCell>{rental.property_detail?.street_name} {rental.property_detail?.num1}</TableCell>
                  <TableCell>${rental.price_clp.toLocaleString("es-CL")}</TableCell>
                  <TableCell>{rental.duration_months} meses</TableCell>
                  <TableCell align="center">
                    <Chip 
                      label={rental.active ? "ACTIVO" : "FINALIZADO"} 
                      color={rental.active ? "success" : "default"}
                      size="small"
                    />
                  </TableCell>
                  <TableCell align="center">
                    <IconButton 
                      color="secondary" 
                      component={Link} 
                      to={`${rental.id}/pagos`}
                      title="Ver Pagos"
                    >
                        <ReceiptLongIcon />
                    </IconButton>
                    <IconButton color="primary" onClick={() => { setSelectedRental(rental); setDialogOpen(true); }}>
                        <MoreHoriz />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <TablePagination
          rowsPerPageOptions={[10]}
          component="div"
          count={totalCount}
          rowsPerPage={rowsPerPage}
          page={page}
          onPageChange={handleChangePage}
          labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
        />
      </TableContainer>

      {/* Details Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ bgcolor: 'primary.main', color: 'white' }}>
            Ficha de Arriendo: #{selectedRental?.id}
        </DialogTitle>
        <DialogContent>
            {selectedRental && (
                <Box sx={{ mt: 2 }}>
                    <Typography variant="subtitle1" color="primary" fontWeight="bold">Detalles del Contrato</Typography>
                    <Divider sx={{ mb: 2 }} />
                    <Grid container spacing={2}>
                        <Grid size={{ xs: 6 }}>
                            <Typography variant="body2"><strong>Arrendatario:</strong> {selectedRental.tenant_detail?.full_name}</Typography>
                            <Typography variant="body2"><strong>RUT:</strong> {selectedRental.tenant_detail?.rut}</Typography>
                        </Grid>
                        <Grid size={{ xs: 6 }}>
                            <Typography variant="body2"><strong>Propiedad:</strong> {selectedRental.property_detail?.street_name} {selectedRental.property_detail?.num1}</Typography>
                            <Typography variant="body2"><strong>Comuna:</strong> {selectedRental.property_detail?.town_name}</Typography>
                        </Grid>
                        <Grid size={{ xs: 6 }}>
                            <Typography variant="body2"><strong>Monto Mensual:</strong> ${selectedRental.price_clp.toLocaleString("es-CL")}</Typography>
                            <Typography variant="body2"><strong>Duración:</strong> {selectedRental.duration_months} meses</Typography>
                        </Grid>
                        <Grid size={{ xs: 6 }}>
                            <Typography variant="body2"><strong>Fecha Inicio:</strong> {new Date(selectedRental.start_date + 'T12:00:00').toLocaleDateString("es-CL")}</Typography>
                            <Typography variant="body2"><strong>Fecha Término:</strong> {calculateEndDate(selectedRental.start_date, selectedRental.duration_months)}</Typography>
                        </Grid>
                    </Grid>
                    
                    <Box sx={{ mt: 3, p: 2, bgcolor: 'action.hover', borderRadius: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box>
                            <Typography variant="subtitle2">Estado del Arriendo</Typography>
                            <Chip 
                                label={selectedRental.active ? "ACTIVO / VIGENTE" : "FINALIZADO"} 
                                color={selectedRental.active ? "success" : "default"}
                                sx={{ mt: 1 }}
                            />
                        </Box>
                        <Box sx={{ display: 'flex', gap: 1 }}>
                            {selectedRental.active && (
                                <Button 
                                    variant="outlined" 
                                    color="warning" 
                                    onClick={handleToggleClick}
                                >
                                    Finalizar Arriendo
                                </Button>
                            )}
                            <Button 
                                variant="outlined" 
                                color="error" 
                                startIcon={<DeleteIcon />}
                                onClick={() => setDeleteConfirmOpen(true)}
                            >
                                Eliminar
                            </Button>
                        </Box>
                    </Box>
                </Box>
            )}
        </DialogContent>
        <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Confirmation Dialog for Toggle Active */}
      <Dialog open={confirmDialogOpen} onClose={() => setConfirmDialogOpen(false)}>
        <DialogTitle>¿Confirmar finalización de arriendo?</DialogTitle>
        <DialogContent>
            <Typography variant="body2">
                Esta acción marcará el contrato como finalizado y la propiedad quedará disponible para un nuevo arriendo. 
                Los pagos pendientes seguirán registrados en el sistema.
            </Typography>
        </DialogContent>
        <DialogActions>
            <Button onClick={() => setConfirmDialogOpen(false)}>Cancelar</Button>
            <Button onClick={confirmToggle} color="warning" variant="contained">Confirmar</Button>
        </DialogActions>
      </Dialog>

      {/* Delete Rental Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onClose={() => !deleteRentalMutation.isPending && setDeleteConfirmOpen(false)}>
        <DialogTitle>¿Eliminar contrato de arriendo?</DialogTitle>
        <DialogContent>
            <Typography variant="body2">
                Esta acción eliminará el contrato de arriendo #{selectedRental?.id} permanentemente, junto con sus cuotas pendientes. La propiedad quedará disponible para un nuevo arriendo. Si el contrato ya tiene pagos registrados no se podrá eliminar: en ese caso, finalízalo para conservar el historial de pagos.
            </Typography>
        </DialogContent>
        <DialogActions>
            <Button onClick={() => setDeleteConfirmOpen(false)} disabled={deleteRentalMutation.isPending}>Cancelar</Button>
            <Button 
                onClick={confirmDelete} 
                color="error" 
                variant="contained"
                disabled={deleteRentalMutation.isPending}
            >
                {deleteRentalMutation.isPending ? "Eliminando..." : "Eliminar Definitivamente"}
            </Button>
        </DialogActions>
      </Dialog>

      <Snackbar 
        open={snackbar.open} 
        autoHideDuration={6000} 
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default RentalList;
