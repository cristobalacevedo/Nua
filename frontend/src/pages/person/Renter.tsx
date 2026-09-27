import { useState, useEffect, useRef } from "react";
import {
  Alert,
  Box,
  Typography,
  TextField,
  Button,
  Snackbar,
  CircularProgress,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  InputAdornment,
  Skeleton,
  TablePagination,
  Grid,
} from "@mui/material";
import { 
  MoreHoriz, 
  Search as SearchIcon, 
  ArrowBackRounded as ArrowBackRoundedIcon,
  DeleteOutlineRounded as DeleteOutlineRoundedIcon,
  WarningAmberRounded as WarningAmberRoundedIcon,
} from "@mui/icons-material";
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

  return (
    <Box p={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Button 
            component={Link} 
            to="/dashboard" 
            startIcon={<ArrowBackRoundedIcon />}
            sx={{ mr: 2 }}
            >
            Volver
            </Button>
            <Typography variant="h4">Arrendatarios</Typography>
        </Box>
        <Button 
            variant="contained" 
            color="primary" 
            component={Link}
            to="nuevo"
        >
            Nuevo Arrendatario
        </Button>
      </Box>

      <Box sx={{ mb: 3 }}>
        <TextField
          fullWidth
          variant="outlined"
          placeholder="Buscar en esta página..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon color="action" />
              </InputAdornment>
            ),
          }}
          sx={{ maxWidth: 500, bgcolor: 'background.paper' }}
        />
      </Box>

      <Table sx={{ minWidth: 650 }}>
        <TableHead sx={{ bgcolor: 'action.hover' }}>
          <TableRow>
            <TableCell><strong>Nombre</strong></TableCell>
            <TableCell><strong>RUT</strong></TableCell>
            <TableCell><strong>Email</strong></TableCell>
            <TableCell><strong>Banco</strong></TableCell>
            <TableCell><strong>Siguiente Pago</strong></TableCell>
            <TableCell align="center"><strong>Acciones</strong></TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {loading ? (
            Array.from(new Array(5)).map((_, index) => (
              <TableRow key={index}>
                <TableCell><Skeleton variant="text" width={150} /></TableCell>
                <TableCell><Skeleton variant="text" width={100} /></TableCell>
                <TableCell><Skeleton variant="text" width={180} /></TableCell>
                <TableCell><Skeleton variant="text" width={100} /></TableCell>
                <TableCell><Skeleton variant="text" width={100} /></TableCell>
                <TableCell align="center"><Skeleton variant="circular" width={40} height={40} sx={{ mx: 'auto' }} /></TableCell>
              </TableRow>
            ))
          ) : filteredTenants.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} align="center">
                {searchTerm ? "No se encontraron resultados para su búsqueda" : "No hay arrendatarios registrados"}
              </TableCell>
            </TableRow>
          ) : (
            filteredTenants.map((t) => (
              <TableRow key={t.id} hover sx={{ '&:hover': { bgcolor: 'action.selected' } }}>
                <TableCell>{t.full_name}</TableCell>
                <TableCell>{t.rut}</TableCell>
                <TableCell>{t.email}</TableCell>
                <TableCell>{t.bank_name}</TableCell>
                <TableCell>
                  {t.next_payment_date ? (() => {
                    const nextPay = new Date(t.next_payment_date + "T12:00:00");
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    
                    const diffTime = nextPay.getTime() - today.getTime();
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    
                    let color = "success.main";
                    let fontWeight = "normal";

                    if (diffDays < 0) {
                      color = "error.main";
                      fontWeight = "bold";
                    } else if (diffDays <= 5) {
                      color = "warning.main";
                      fontWeight = "bold";
                    }

                    return (
                      <Box sx={{ color, fontWeight, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color }} />
                        {nextPay.toLocaleDateString("es-CL")}
                      </Box>
                    );
                  })() : (
                    <Typography variant="caption" color="textSecondary">Sin arriendo activo</Typography>
                  )}
                </TableCell>
                <TableCell align="center">
                  <IconButton color="primary" onClick={() => {
                    setCurrent(t);
                    setOriginalData(JSON.stringify(t));
                    setIsEditable(false);
                    setDeleteConfirmText("");
                    deleteLockRef.current = false;
                    setIsDeleting(false);
                    setDeleteDialogOpen(false);
                    setDialogOpen(true);
                  }}>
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

      {/* Edit/View Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle sx={{ bgcolor: 'primary.main', color: 'white' }}>
          {current.id ? "Detalles del Arrendatario" : "Nuevo Arrendatario"}
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth label="Nombre" margin="normal"
                value={current.name || ""}
                onChange={(e) => setCurrent({ ...current, name: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth label="Apellido" margin="normal"
                value={current.surname || ""}
                onChange={(e) => setCurrent({ ...current, surname: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth label="RUT" margin="normal"
                value={current.rut || ""}
                onChange={(e) => setCurrent({ ...current, rut: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth label="Email" margin="normal"
                value={current.email || ""}
                onChange={(e) => setCurrent({ ...current, email: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth label="Teléfono" margin="normal"
                value={current.phone || ""}
                onChange={(e) => setCurrent({ ...current, phone: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            
            <Grid size={{ xs: 12 }}><Divider sx={{ my: 1 }}><Typography variant="caption">Datos Bancarios</Typography></Divider></Grid>
            
            <Grid size={{ xs: 12, md: 6 }}>
              <BankComboBox
                value={current.bank || ""}
                onChange={(val) => setCurrent({ ...current, bank: Number(val) })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <BankAccountTypeComboBox
                value={current.bank_account_type || ""}
                onChange={(val) => setCurrent({ ...current, bank_account_type: Number(val) })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth label="Número de Cuenta" margin="normal"
                value={current.account_num || ""}
                onChange={(e) => setCurrent({ ...current, account_num: e.target.value })}
                disabled={!isEditable && !!current.id}
              />
            </Grid>

            {current.id && (
              <Grid size={{ xs: 12 }}>
                <Box 
                  sx={{ 
                    mt: 2, 
                    p: 2.5, 
                    borderRadius: 2, 
                    border: '1px solid',
                    borderColor: 'error.main',
                    bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(211, 47, 47, 0.12)' : '#fff8f8',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                    <WarningAmberRoundedIcon color="error" />
                    <Typography variant="subtitle1" fontWeight="bold" color="error.main">
                      Zona de Peligro (Danger Zone)
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    Eliminar este arrendatario de forma permanente. Esta acción no se puede deshacer y desvinculará sus registros del sistema.
                  </Typography>
                  <Button 
                    variant="outlined" 
                    color="error" 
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
                </Box>
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button 
            onClick={() => {
              if (isDeleting) return;
              setDialogOpen(false);
              handleCloseDeleteDialog();
            }} 
            color="inherit"
          >
            Cerrar
          </Button>
          {!isEditable && current.id ? (
            <Button variant="contained" color="primary" onClick={() => setIsEditable(true)}>Editar</Button>
          ) : (
            <Button 
              variant="contained" 
              color="primary" 
              onClick={handleUpdate}
              disabled={!isModified || isSubmitting}
            >
              {isSubmitting ? <CircularProgress size={24} color="inherit" /> : "Guardar Cambios"}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Danger Zone Delete Confirmation Dialog */}
      <Dialog 
        open={deleteDialogOpen} 
        onClose={handleCloseDeleteDialog}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'error.main', fontWeight: 'bold' }}>
          <WarningAmberRoundedIcon color="error" />
          Confirmar eliminación
        </DialogTitle>
        <DialogContent>
          <Alert severity="error" sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.875rem' } }}>
            Esta acción es irreversible y eliminará permanentemente al arrendatario.
          </Alert>
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            Estás a punto de eliminar a: <strong>{current.name} {current.surname}</strong> (RUT: <strong>{current.rut}</strong>).
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Para confirmar al 100%, escribe <strong>Eliminar</strong> en el campo a continuación:
          </Typography>
          <TextField
            fullWidth
            size="small"
            placeholder='Escribe "Eliminar"'
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            autoFocus
            disabled={isDeleting}
            error={deleteConfirmText.length > 0 && deleteConfirmText.trim().toLowerCase() !== "eliminar"}
            helperText={
              deleteConfirmText.length > 0 && deleteConfirmText.trim().toLowerCase() !== "eliminar"
                ? 'Debes escribir exactamente "Eliminar"'
                : ""
            }
          />
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button 
            onClick={handleCloseDeleteDialog} 
            disabled={isDeleting}
            color="inherit"
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleteConfirmText.trim().toLowerCase() !== "eliminar" || isDeleting}
            onClick={handleDeleteTenant}
          >
            {isDeleting ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <CircularProgress size={18} color="inherit" />
                <span>Eliminando...</span>
              </Box>
            ) : "Eliminar Definitivamente"}
          </Button>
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
}

export default Renter;
