import { useState, useEffect } from "react";
import {
  ArrowBackRoundedIcon,
  Button,
  Card,
  CheckCircleIcon,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  DownloadIcon,
  IconButton,
  PageHeader,
  Pagination,
  ReceiptLongIcon,
  Select,
  Skeleton,
  Snackbar,
  TableContainer,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableEmptyRow,
  TextField,
  buttonClasses,
} from "../../components/ui";
import { api, PaginatedResponse } from "../../utils/api.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";
import { useParams, Link } from "react-router-dom";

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
    <div className="w-full">
      <Link to="/dashboard/arriendos" className={buttonClasses({ variant: "ghost", className: "-ml-3 mb-4" })}>
        <ArrowBackRoundedIcon />
        Volver
      </Link>
      <PageHeader
        title={id ? `Pagos de Arriendo #${id}` : "Todos los Pagos"}
        subtitle="Calendario de cuotas mensuales y registro de pagos recibidos."
        leading={
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
            <ReceiptLongIcon className="h-6 w-6" />
          </span>
        }
      />

      {loading ? (
        <Skeleton variant="rounded" height={76} className="mb-6 w-full" />
      ) : currentRental ? (
          <Card className="mb-6 flex flex-wrap gap-x-10 gap-y-2 p-4">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">Arrendatario:</span> {currentRental.tenant_detail?.full_name}
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">Propiedad:</span> {currentRental.property_detail?.street_name} {currentRental.property_detail?.num1}
              </p>
          </Card>
      ) : null}

      <TableContainer>
        <Table>
          <THead>
            <tr>
              {!id && <TH>ID Arriendo</TH>}
              <TH>Fecha Vencimiento</TH>
              <TH>Monto</TH>
              <TH>Estado</TH>
              <TH>Fecha Pago</TH>
              <TH>Método</TH>
              <TH align="center">Acciones</TH>
            </tr>
          </THead>
          <TBody>
            {loading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TR key={index} hover={false}>
                  {!id && <TD><Skeleton width={40} /></TD>}
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={80} /></TD>
                  <TD><Skeleton variant="rounded" width={70} height={24} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD align="center"><Skeleton variant="circular" width={36} height={36} className="mx-auto" /></TD>
                </TR>
              ))
            ) : payments.length === 0 ? (
              <TableEmptyRow colSpan={id ? 6 : 7}>No hay pagos registrados</TableEmptyRow>
            ) : (
              payments.map((p) => (
                <TR key={p.id}>
                  {!id && <TD className="font-mono text-xs text-slate-500">#{p.rental}</TD>}
                  <TD>{new Date(p.due_date + "T12:00:00").toLocaleDateString("es-CL")}</TD>
                  <TD className="tabular-nums font-medium text-slate-900 dark:text-white">${p.amount.toLocaleString("es-CL")}</TD>
                  <TD>
                    <Chip
                      label={p.payment_date ? "PAGADO" : "PENDIENTE"}
                      color={p.payment_date ? "success" : "warning"}
                    />
                  </TD>
                  <TD>{p.payment_date ? new Date(p.payment_date + "T12:00:00").toLocaleDateString("es-CL") : "---"}</TD>
                  <TD>{p.payment_method || "---"}</TD>
                  <TD align="center">
                    {!p.payment_date ? (
                      <Button
                        size="sm"
                        color="success"
                        startIcon={<CheckCircleIcon />}
                        onClick={() => handleOpenPay(p)}
                      >
                        Pagar
                      </Button>
                    ) : (
                      <IconButton
                        label="Descargar Recibo"
                        color="primary"
                        size="sm"
                        onClick={() => handleDownloadReceipt(p)}
                      >
                        <DownloadIcon />
                      </IconButton>
                    )}
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <Pagination page={page} count={totalCount} rowsPerPage={rowsPerPage} onPageChange={(n) => handleChangePage(null, n)} />
      </TableContainer>

      <Dialog open={payDialogOpen} onClose={() => setPayDialogOpen(false)} size="xs">
        <DialogTitle showClose icon={<CheckCircleIcon />}>Registrar Pago</DialogTitle>
        <DialogContent>
            <div className="space-y-4">
                <TextField
                    label="Fecha de Pago"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                />
                <Select
                    label="Método de Pago"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                >
                    {PAYMENT_METHODS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </Select>
            </div>
        </DialogContent>
        <DialogActions>
            <Button variant="ghost" color="neutral" onClick={() => setPayDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleConfirmPayment}>Confirmar</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        severity={snackbar.severity}
        message={snackbar.message}
      />
    </div>
  );
};

export default PaymentList;
