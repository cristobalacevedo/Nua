import { useState, useEffect } from "react";
import {
  Alert,
  Box,
  Typography,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Button,
  Snackbar,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  TablePagination,
  IconButton,
  Paper,
  TableContainer,
  Skeleton,
} from "@mui/material";
import { api, PaginatedResponse } from "../../utils/api.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DownloadIcon from '@mui/icons-material/Download';
import { useParams, Link } from "react-router-dom";
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';

interface Payment {
  id: number;
  rental: number;
  due_date: string;
  payment_date: string | null;
  amount: number;
  payment_method: string | null;
  receipt_pdf: string | null;
}

interface Rental {
  id: number;
  price_clp: number;
  tenant_detail?: {
    full_name: string;
    rut: string;
  };
  property_detail?: {
    street_name: string;
    num1: string;
    town_name: string;
  };
}

const PAYMENT_METHODS = [
    { value: 'Transferencia', label: 'Transferencia Bancaria' },
    { value: 'Efectivo', label: 'Efectivo' },
    { value: 'Cheque', label: 'Cheque' },
    { value: 'Otro', label: 'Otro' },
];

const PaymentList: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [rentals, setRentals] = useState<Record<number, Rental>>({});
  const [loading, setLoading] = useState(true);
  
  // Pagination state
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const rowsPerPage = 10;

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" as any });
  const [payDialogOpen, setPayDialogOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  // "Hoy" en la zona horaria configurada por el usuario (Configuración > Preferencias).
  const userTimeZone = useAuthStore((state) => state.user?.timezone);
  const [paymentDate, setPaymentDate] = useState(() => toLocalISODate(new Date(), userTimeZone));
  const [paymentMethod, setPaymentMethod] = useState('Transferencia');

  const fetchData = async (currentPage: number) => {
    setLoading(true);
    try {
      const url = id 
        ? `api/payments/?rental=${id}&page=${currentPage + 1}` 
        : `api/payments/?page=${currentPage + 1}`;
      
      const [pRes, rRes] = await Promise.all([
        api.get<PaginatedResponse<Payment>>(url),
        api.get<PaginatedResponse<Rental>>("api/rentals/?page_size=1000") // Get all for mapping
      ]);
      
      setPayments(pRes.data.results.sort((a: Payment, b: Payment) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime()));
      setTotalCount(pRes.data.count);
      
      const rentalMap: Record<number, Rental> = {};
      const rData = rRes.data.results || [];
      rData.forEach((r: Rental) => {
        rentalMap[r.id] = r;
      });
      setRentals(rentalMap);
    } catch (err) {
      console.error(err);
      setSnackbar({ open: true, message: "Error al cargar pagos", severity: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(page);
  }, [id, page]);

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleOpenPay = (payment: Payment) => {
    setSelectedPayment(payment);
    setPaymentDate(toLocalISODate(new Date(), userTimeZone));
    setPaymentMethod('Transferencia');
    setPayDialogOpen(true);
  };

  const handleConfirmPayment = async () => {
    if (!selectedPayment) return;
    try {
      await api.patch(`api/payments/${selectedPayment.id}/`, {
        payment_date: paymentDate,
        payment_method: paymentMethod,
      });
      setSnackbar({ open: true, message: "Pago registrado exitosamente", severity: "success" });
      setPayDialogOpen(false);
      fetchData(page);
    } catch (err: any) {
      const data = err?.response?.data;
      const detail = [data?.detail, data?.payment_date, data?.payment_method].flat().filter(Boolean).join(" ");
      setSnackbar({
        open: true,
        message: detail ? `Error al registrar pago: ${detail}` : "Error al registrar pago",
        severity: "error",
      });
    }
  };

  const handleDownloadReceipt = (payment: Payment) => {
    if (payment.receipt_pdf) {
      window.open(payment.receipt_pdf, '_blank');
    }
  };

  const currentRental = id ? rentals[Number(id)] : null;

  return (
    <Box p={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, gap: 2 }}>
        <Button component={Link} to="/dashboard/arriendos" startIcon={<ArrowBackRoundedIcon />}>
            Volver
        </Button>
        <Typography variant="h4" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <ReceiptLongIcon fontSize="large" color="primary" />
          {id ? `Pagos de Arriendo #${id}` : "Todos los Pagos"}
        </Typography>
      </Box>

      {loading ? (
        <Skeleton variant="rectangular" width="100%" height={80} sx={{ mb: 3, borderRadius: 1 }} />
      ) : currentRental ? (
          <Paper sx={{ p: 2, mb: 3, bgcolor: 'action.hover' }}>
              <Typography variant="subtitle1"><strong>Arrendatario:</strong> {currentRental.tenant_detail?.full_name}</Typography>
              <Typography variant="subtitle1"><strong>Propiedad:</strong> {currentRental.property_detail?.street_name} {currentRental.property_detail?.num1}</Typography>
          </Paper>
      ) : null}

      <TableContainer component={Paper}>
        <Table>
          <TableHead sx={{ bgcolor: 'action.hover' }}>
            <TableRow>
              {!id && <TableCell><strong>ID Arriendo</strong></TableCell>}
              <TableCell><strong>Fecha Vencimiento</strong></TableCell>
              <TableCell><strong>Monto</strong></TableCell>
              <TableCell><strong>Estado</strong></TableCell>
              <TableCell><strong>Fecha Pago</strong></TableCell>
              <TableCell><strong>Método</strong></TableCell>
              <TableCell align="center"><strong>Acciones</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TableRow key={index}>
                  {!id && <TableCell><Skeleton width={40} /></TableCell>}
                  <TableCell><Skeleton width={100} /></TableCell>
                  <TableCell><Skeleton width={80} /></TableCell>
                  <TableCell><Skeleton variant="rounded" width={70} height={24} /></TableCell>
                  <TableCell><Skeleton width={100} /></TableCell>
                  <TableCell><Skeleton width={100} /></TableCell>
                  <TableCell align="center"><Skeleton variant="circular" width={40} height={40} sx={{ mx: 'auto' }} /></TableCell>
                </TableRow>
              ))
            ) : payments.length === 0 ? (
              <TableRow><TableCell colSpan={id ? 6 : 7} align="center">No hay pagos registrados</TableCell></TableRow>
            ) : (
              payments.map((p) => (
                <TableRow key={p.id} hover>
                  {!id && <TableCell>#{p.rental}</TableCell>}
                  <TableCell>{new Date(p.due_date + "T12:00:00").toLocaleDateString("es-CL")}</TableCell>
                  <TableCell>${p.amount.toLocaleString("es-CL")}</TableCell>
                  <TableCell>
                    <Chip 
                      label={p.payment_date ? "PAGADO" : "PENDIENTE"} 
                      color={p.payment_date ? "success" : "warning"}
                      size="small"
                    />
                  </TableCell>
                  <TableCell>{p.payment_date ? new Date(p.payment_date + "T12:00:00").toLocaleDateString("es-CL") : "---"}</TableCell>
                  <TableCell>{p.payment_method || "---"}</TableCell>
                  <TableCell align="center">
                    {!p.payment_date ? (
                      <Button 
                        size="small" 
                        variant="contained" 
                        color="success" 
                        startIcon={<CheckCircleIcon />}
                        onClick={() => handleOpenPay(p)}
                      >
                        Pagar
                      </Button>
                    ) : (
                      <IconButton 
                        color="primary" 
                        title="Descargar Recibo"
                        onClick={() => handleDownloadReceipt(p)}
                      >
                        <DownloadIcon />
                      </IconButton>
                    )}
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

      <Dialog open={payDialogOpen} onClose={() => setPayDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Registrar Pago</DialogTitle>
        <DialogContent>
            <Box sx={{ mt: 1 }}>
                <TextField
                    fullWidth label="Fecha de Pago" type="date" margin="normal"
                    InputLabelProps={{ shrink: true }}
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                />
                <TextField
                    fullWidth select label="Método de Pago" margin="normal"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                >
                    {PAYMENT_METHODS.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                            {option.label}
                        </MenuItem>
                    ))}
                </TextField>
            </Box>
        </DialogContent>
        <DialogActions>
            <Button onClick={() => setPayDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleConfirmPayment} variant="contained" color="primary">Confirmar</Button>
        </DialogActions>
      </Dialog>

      <Snackbar 
        open={snackbar.open} 
        autoHideDuration={4000} 
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default PaymentList;
