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
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Paper,
  IconButton,
  MenuItem,
  Grid,
  Skeleton,
  TableContainer,
} from "@mui/material";
import { api, PaginatedResponse } from "../../utils/api.ts";
import { formatCLP, parseCLP } from "../../utils/formatters.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";
import BuildIcon from '@mui/icons-material/Build';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import { TablePagination } from "@mui/material";

interface Expense {
  id: number;
  property: number;
  property_name: string;
  description: string;
  category: string;
  amount: number;
  date: string;
}

interface Property {
  id: number;
  street_name: string;
  num1: string;
}

const ExpenseList: React.FC = () => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Pagination state
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const rowsPerPage = 10;

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" as any });
  const [dialogOpen, setDialogOpen] = useState(false);
  const userTimeZone = useAuthStore((state) => state.user?.timezone);
  const [formData, setFormData] = useState<any>(() => ({
    property: "",
    description: "",
    category: "Mantenimiento",
    amount: "",
    date: toLocalISODate(new Date(), userTimeZone),
  }));

  const fetchData = async (currentPage: number) => {
    setLoading(true);
    try {
      const [eRes, pRes] = await Promise.all([
        api.get<PaginatedResponse<Expense>>(`api/expenses/?page=${currentPage + 1}`),
        api.get<PaginatedResponse<Property>>("api/properties/?page_size=1000") // Get all for dropdown
      ]);
      setExpenses(eRes.data.results);
      setTotalCount(eRes.data.count);
      setProperties(pRes.data.results);
    } catch (err) {
      console.error(err);
      setSnackbar({ open: true, message: "Error al cargar datos", severity: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(page);
  }, [page]);

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleSave = async () => {
    try {
      await api.post("api/expenses/", formData);
      setSnackbar({ open: true, message: "Gasto registrado exitosamente", severity: "success" });
      setDialogOpen(false);
      fetchData(page);
    } catch (err) {
      setSnackbar({ open: true, message: "Error al guardar gasto", severity: "error" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("¿Está seguro de eliminar este registro?")) return;
    try {
      await api.delete(`api/expenses/${id}/`);
      setSnackbar({ open: true, message: "Gasto eliminado", severity: "success" });
      fetchData(page);
    } catch (err) {
      setSnackbar({ open: true, message: "Error al eliminar", severity: "error" });
    }
  };

  return (
    <Box p={3}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <BuildIcon fontSize="large" color="primary" />
          Gastos y Reparaciones
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
          Nuevo Gasto
        </Button>
      </Box>

      <TableContainer component={Paper}>
        <Table sx={{ mt: 1 }}>
          <TableHead sx={{ bgcolor: 'action.hover' }}>
            <TableRow>
              <TableCell><strong>Propiedad</strong></TableCell>
              <TableCell><strong>Categoría</strong></TableCell>
              <TableCell><strong>Descripción</strong></TableCell>
              <TableCell><strong>Monto</strong></TableCell>
              <TableCell><strong>Fecha</strong></TableCell>
              <TableCell align="center"><strong>Acciones</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TableRow key={index}>
                  <TableCell><Skeleton width={150} /></TableCell>
                  <TableCell><Skeleton width={100} /></TableCell>
                  <TableCell><Skeleton width={200} /></TableCell>
                  <TableCell><Skeleton width={80} /></TableCell>
                  <TableCell><Skeleton width={100} /></TableCell>
                  <TableCell align="center"><Skeleton variant="circular" width={40} height={40} sx={{ mx: 'auto' }} /></TableCell>
                </TableRow>
              ))
            ) : expenses.length === 0 ? (
              <TableRow><TableCell colSpan={6} align="center">No hay gastos registrados</TableCell></TableRow>
            ) : (
              expenses.map((e) => (
                <TableRow key={e.id} hover>
                  <TableCell>{e.property_name}</TableCell>
                  <TableCell>{e.category}</TableCell>
                  <TableCell>{e.description}</TableCell>
                  <TableCell>${e.amount.toLocaleString("es-CL")}</TableCell>
                  <TableCell>{new Date(e.date + "T12:00:00").toLocaleDateString("es-CL")}</TableCell>
                  <TableCell align="center">
                    <IconButton color="error" onClick={() => handleDelete(e.id)}>
                      <DeleteIcon />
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Registrar Nuevo Gasto</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid size={{ xs: 12 }}>
              <TextField
                select
                fullWidth
                label="Propiedad"
                value={formData.property}
                onChange={(e) => setFormData({ ...formData, property: e.target.value })}
              >
                {properties.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.street_name} {p.num1}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                select
                fullWidth
                label="Categoría"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                <MenuItem value="Mantenimiento">Mantenimiento</MenuItem>
                <MenuItem value="Reparación">Reparación</MenuItem>
                <MenuItem value="Impuestos">Impuestos/Contribuciones</MenuItem>
                <MenuItem value="Seguros">Seguros</MenuItem>
                <MenuItem value="Otros">Otros</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                label="Monto"
                value={formatCLP(formData.amount)}
                onChange={(e) => setFormData({ ...formData, amount: parseCLP(e.target.value) })}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label="Descripción"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label="Fecha"
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={handleSave}>Guardar Gasto</Button>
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

export default ExpenseList;
