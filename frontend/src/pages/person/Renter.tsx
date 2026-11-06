import { useState, useEffect, useRef } from "react";
import {
  AddIcon,
  Alert,
  ArrowBackRoundedIcon,
  Button,
  DeleteOutlineRoundedIcon,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MoreHorizIcon,
  PageHeader,
  Pagination,
  SearchIcon,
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
  WarningAmberRoundedIcon,
  buttonClasses,
} from "../../components/ui";
import { api, PaginatedResponse } from "../../utils/api.ts";
import { Link } from "react-router-dom";
import BankComboBox from "../../components/BankSelect.tsx";
import BankAccountTypeComboBox from "../../components/BankAccountTypeSelect.tsx";

// Interfaces
interface Tenant {
  id: number;
  full_name: string;
  name: string;
  surname: string;
  rut: string;
  email: string;
  bank: number;
  bank_name: string;
  bank_account_type: number;
  bank_account_type_display: string;
  account_num: string;
  type: string;
  phone: string;
  active: boolean;
  is_active: boolean;
  next_payment_date: string | null;
}

interface Bank {
  id: string | number;
  name: string;
}

interface AccountType {
  id: string | number;
  name: string;
}

const Renter: React.FC = () => {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [banks, setBanks] = useState<Bank[]>([]);
  const [accountTypes, setAccountTypes] = useState<AccountType[]>([]);
  
  // Pagination state
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const rowsPerPage = 10;

  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success" as "success" | "error" | "warning" | "info",
  });

  const [current, setCurrent] = useState<Partial<Tenant>>({});
  const [originalData, setOriginalData] = useState<string>("");
  const [isEditable, setIsEditable] = useState(false);
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteLockRef = useRef(false);

  const fetchTenants = async (currentPage: number) => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<Tenant>>(`api/tenants/?page=${currentPage + 1}`);
      setTenants(res.data.results);
      setTotalCount(res.data.count);
    } catch (err) {
      console.error(err);
      setSnackbar({ open: true, message: "Error al cargar arrendatarios", severity: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTenants(page);
  }, [page]);

  useEffect(() => {
    const fetchCore = async () => {
      try {
        const [bRes, tRes] = await Promise.all([
          api.get("api/banks/"),
          api.get("api/bank-account-types/")
        ]);
        setBanks(bRes.data);
        setAccountTypes(tRes.data);
      } catch (err) {
        console.error("Error core data:", err);
      }
    };
    fetchCore();
  }, []);

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const filteredTenants = tenants.filter(t => 
    t.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    t.rut.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const isModified = JSON.stringify(current) !== originalData;

  const handleUpdate = async () => {
    setIsSubmitting(true);
    try {
      const payload = {
        rut: current.rut,
        name: current.name,
        surname: current.surname,
        email: current.email,
        phone: current.phone,
        bank: Number(current.bank),
        bank_account_type: Number(current.bank_account_type),
        account_num: current.account_num,
        type: "tenant",
        active: current.active ?? true,
      };

      if (current.id) {
        await api.put(`api/tenants/${current.id}/`, payload);
        setSnackbar({ open: true, message: "Arrendatario actualizado exitosamente", severity: "success" });
      } else {
        await api.post("api/tenants/", payload);
        setSnackbar({ open: true, message: "Arrendatario creado exitosamente", severity: "success" });
      }
      setDialogOpen(false);
      fetchTenants(page);
    } catch (err) {
      console.error("❌ Error al guardar:", err);
      setSnackbar({ open: true, message: "Error al guardar arrendatario", severity: "error" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseDeleteDialog = () => {
    if (isDeleting) return;
    setDeleteDialogOpen(false);
    setDeleteConfirmText("");
    deleteLockRef.current = false;
    setIsDeleting(false);
  };

  const handleDeleteTenant = async () => {
    if (deleteConfirmText.trim().toLowerCase() !== "eliminar") return;
    if (isDeleting || deleteLockRef.current) return;
    deleteLockRef.current = true;
    setIsDeleting(true);
    try {
      await api.delete(`api/tenants/${current.id}/`);
      setSnackbar({
        open: true,
        message: "Arrendatario eliminado exitosamente",
        severity: "success",
      });
      setDeleteDialogOpen(false);
      setDialogOpen(false);
      setDeleteConfirmText("");
      deleteLockRef.current = false;
      setIsDeleting(false);
      if (tenants.length === 1 && page > 0) {
        setPage((prev) => prev - 1);
      } else {
        fetchTenants(page);
      }
    } catch (err: any) {
      deleteLockRef.current = false;
      setIsDeleting(false);
      let errorMsg = "Error al eliminar arrendatario";
      if (typeof err.response?.data === 'string') {
        errorMsg = err.response.data;
      } else if (err.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      } else if (err.response?.data?.message) {
        errorMsg = err.response.data.message;
      } else if (err.response?.data?.error) {
        errorMsg = err.response.data.error;
      }
      setSnackbar({
        open: true,
        message: errorMsg,
        severity: "error",
      });
    }
  };

  const readOnly = !isEditable && !!current.id;
  const deleteWordOk = deleteConfirmText.trim().toLowerCase() === "eliminar";

  return (
    <div className="w-full">
      <Link to="/dashboard" className={buttonClasses({ variant: "ghost", className: "-ml-3 mb-4" })}>
        <ArrowBackRoundedIcon />
        Volver
      </Link>
      <PageHeader
        title="Arrendatarios"
        subtitle="Personas con contratos de arriendo y el estado de su próximo pago."
        actions={
          <Link to="nuevo" className={buttonClasses()}>
            <AddIcon />
            Nuevo Arrendatario
          </Link>
        }
      />

      <div className="mb-6 max-w-lg">
        <TextField
          aria-label="Buscar en esta página"
          placeholder="Buscar en esta página..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          startAdornment={<SearchIcon />}
        />
      </div>

      <TableContainer>
        <Table className="min-w-[650px]">
          <THead>
            <tr>
              <TH>Nombre</TH>
              <TH>RUT</TH>
              <TH>Email</TH>
              <TH>Banco</TH>
              <TH>Siguiente Pago</TH>
              <TH align="center">Acciones</TH>
            </tr>
          </THead>
          <TBody>
            {loading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TR key={index} hover={false}>
                  <TD><Skeleton width={150} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={180} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD align="center"><Skeleton variant="circular" width={36} height={36} className="mx-auto" /></TD>
                </TR>
              ))
            ) : filteredTenants.length === 0 ? (
              <TableEmptyRow colSpan={6}>
                {searchTerm ? "No se encontraron resultados para su búsqueda" : "No hay arrendatarios registrados"}
              </TableEmptyRow>
            ) : (
              filteredTenants.map((t) => (
                <TR key={t.id}>
                  <TD className="font-medium text-slate-900 dark:text-white">{t.full_name}</TD>
                  <TD className="whitespace-nowrap tabular-nums">{t.rut}</TD>
                  <TD>{t.email}</TD>
                  <TD>{t.bank_name}</TD>
                  <TD>{t.next_payment_date ? (() => {
                      const nextPay = new Date(t.next_payment_date + "T12:00:00");
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);

                      const diffTime = nextPay.getTime() - today.getTime();
                      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                      let tone = "text-emerald-600 dark:text-emerald-400";
                      let dot = "bg-emerald-500";
                      if (diffDays < 0) {
                        tone = "font-bold text-red-600 dark:text-red-400";
                        dot = "bg-red-500";
                      } else if (diffDays <= 5) {
                        tone = "font-bold text-amber-600 dark:text-amber-400";
                        dot = "bg-amber-500";
                      }

                      return (
                        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${tone}`}>
                          <span className={`h-2 w-2 rounded-full ${dot}`} />
                          {nextPay.toLocaleDateString("es-CL")}
                        </span>
                      );
                    })() : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">Sin arriendo activo</span>
                    )}</TD>
                  <TD align="center">
                    <IconButton
                      label={`Ver detalles de ${t.full_name}`}
                      color="primary"
                      size="sm"
                      onClick={() => {
                        setCurrent(t);
                        setOriginalData(JSON.stringify(t));
                        setIsEditable(false);
                        setDeleteConfirmText("");
                        deleteLockRef.current = false;
                        setIsDeleting(false);
                        setDeleteDialogOpen(false);
                        setDialogOpen(true);
                      }}
                    >
                      <MoreHorizIcon />
                    </IconButton>
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <Pagination page={page} count={totalCount} rowsPerPage={rowsPerPage} onPageChange={(p) => handleChangePage(null, p)} />
      </TableContainer>

      {/* Edit/View Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} size="md" disableDismiss={isSubmitting || isDeleting}>
        <DialogTitle showClose>
          {current.id ? "Detalles del Arrendatario" : "Nuevo Arrendatario"}
        </DialogTitle>
        <DialogContent>
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="Nombre"
              value={current.name || ""}
              onChange={(e) => setCurrent({ ...current, name: e.target.value })}
              disabled={readOnly}
            />
            <TextField
              label="Apellido"
              value={current.surname || ""}
              onChange={(e) => setCurrent({ ...current, surname: e.target.value })}
              disabled={readOnly}
            />
            <TextField
              label="RUT"
              value={current.rut || ""}
              onChange={(e) => setCurrent({ ...current, rut: e.target.value })}
              disabled={readOnly}
            />
            <TextField
              label="Email"
              type="email"
              value={current.email || ""}
              onChange={(e) => setCurrent({ ...current, email: e.target.value })}
              disabled={readOnly}
            />
            <TextField
              label="Teléfono"
              type="tel"
              value={current.phone || ""}
              onChange={(e) => setCurrent({ ...current, phone: e.target.value })}
              disabled={readOnly}
            />

            <Divider label="Datos Bancarios" className="my-1 md:col-span-2" />

            <BankComboBox
              banks={banks}
              value={current.bank || ""}
              onChange={(e) => setCurrent({ ...current, bank: Number(e.target.value) })}
              disabled={readOnly}
            />
            <BankAccountTypeComboBox
              accountTypes={accountTypes}
              value={current.bank_account_type || ""}
              onChange={(e) => setCurrent({ ...current, bank_account_type: Number(e.target.value) })}
              disabled={readOnly}
            />
            <div className="md:col-span-2">
              <TextField
                label="Número de Cuenta"
                value={current.account_num || ""}
                onChange={(e) => setCurrent({ ...current, account_num: e.target.value })}
                disabled={readOnly}
              />
            </div>

            {current.id && (
              <div className="mt-2 rounded-xl border border-red-300 bg-red-50/60 p-5 md:col-span-2 dark:border-red-500/40 dark:bg-red-500/10">
                <div className="mb-1 flex items-center gap-2 text-red-700 dark:text-red-400">
                  <WarningAmberRoundedIcon className="h-5 w-5" />
                  <h3 className="font-bold">Zona de Peligro (Danger Zone)</h3>
                </div>
                <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
                  Eliminar este arrendatario de forma permanente. Esta acción no se puede deshacer y desvinculará sus registros del sistema.
                </p>
                <Button
                  variant="outline"
                  color="danger"
                  startIcon={<DeleteOutlineRoundedIcon />}
                  onClick={() => {
                    setDeleteConfirmText("");
                    deleteLockRef.current = false;
                    setIsDeleting(false);
                    setDeleteDialogOpen(true);
                  }}
                >
                  Eliminar Arrendatario
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
        <DialogActions>
          <Button
            variant="ghost"
            color="neutral"
            onClick={() => {
              if (isDeleting) return;
              setDialogOpen(false);
              handleCloseDeleteDialog();
            }}
          >
            Cerrar
          </Button>
          {!isEditable && current.id ? (
            <Button onClick={() => setIsEditable(true)}>Editar</Button>
          ) : (
            <Button onClick={handleUpdate} disabled={!isModified} loading={isSubmitting}>
              Guardar Cambios
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Danger Zone Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onClose={handleCloseDeleteDialog} size="xs" disableDismiss={isDeleting}>
        <DialogTitle icon={<WarningAmberRoundedIcon />} className="[&_h2]:text-red-700 dark:[&_h2]:text-red-400">
          Confirmar eliminación
        </DialogTitle>
        <DialogContent>
          <Alert severity="error" className="mb-4">
            Esta acción es irreversible y eliminará permanentemente al arrendatario.
          </Alert>
          <p className="mb-3 text-sm text-slate-700 dark:text-slate-300">
            Estás a punto de eliminar a: <strong>{current.name} {current.surname}</strong> (RUT: <strong>{current.rut}</strong>).
          </p>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Para confirmar al 100%, escribe <strong>Eliminar</strong> en el campo a continuación:
          </p>
          <TextField
            aria-label='Escribe "Eliminar" para confirmar'
            size="sm"
            placeholder='Escribe "Eliminar"'
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            autoFocus
            data-autofocus
            disabled={isDeleting}
            error={deleteConfirmText.length > 0 && !deleteWordOk}
            helperText={
              deleteConfirmText.length > 0 && !deleteWordOk
                ? 'Debes escribir exactamente "Eliminar"'
                : undefined
            }
          />
        </DialogContent>
        <DialogActions>
          <Button variant="ghost" color="neutral" onClick={handleCloseDeleteDialog} disabled={isDeleting}>
            Cancelar
          </Button>
          <Button
            color="danger"
            disabled={!deleteWordOk}
            loading={isDeleting}
            onClick={handleDeleteTenant}
          >
            {isDeleting ? "Eliminando..." : "Eliminar Definitivamente"}
          </Button>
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
}

export default Renter;
