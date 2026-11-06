import { useState, useEffect } from "react";
import {
  AddIcon,
  Button,
  BuildIcon,
  DeleteIcon,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  PageHeader,
  Pagination,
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
} from "../../components/ui";
import { api, PaginatedResponse } from "../../utils/api.ts";
import { formatCLP, parseCLP } from "../../utils/formatters.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";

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
    <div className="w-full">
      <PageHeader
        title="Gastos y Reparaciones"
        subtitle="Registro de mantenciones, reparaciones y otros egresos por propiedad."
        leading={
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
            <BuildIcon className="h-6 w-6" />
          </span>
        }
        actions={
          <Button startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
            Nuevo Gasto
          </Button>
        }
      />

      <TableContainer>
        <Table>
          <THead>
            <tr>
              <TH>Propiedad</TH>
              <TH>Categoría</TH>
              <TH>Descripción</TH>
              <TH>Monto</TH>
              <TH>Fecha</TH>
              <TH align="center">Acciones</TH>
            </tr>
          </THead>
          <TBody>
            {loading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TR key={index} hover={false}>
                  <TD><Skeleton width={150} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={200} /></TD>
                  <TD><Skeleton width={80} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD align="center"><Skeleton variant="circular" width={36} height={36} className="mx-auto" /></TD>
                </TR>
              ))
            ) : expenses.length === 0 ? (
              <TableEmptyRow colSpan={6}>No hay gastos registrados</TableEmptyRow>
            ) : (
              expenses.map((e) => (
                <TR key={e.id}>
                  <TD className="font-medium text-slate-900 dark:text-white">{e.property_name}</TD>
                  <TD>{e.category}</TD>
                  <TD>{e.description}</TD>
                  <TD className="tabular-nums">${e.amount.toLocaleString("es-CL")}</TD>
                  <TD>{new Date(e.date + "T12:00:00").toLocaleDateString("es-CL")}</TD>
                  <TD align="center">
                    <IconButton label="Eliminar gasto" color="danger" size="sm" onClick={() => handleDelete(e.id)}>
                      <DeleteIcon />
                    </IconButton>
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <Pagination page={page} count={totalCount} rowsPerPage={rowsPerPage} onPageChange={(p) => handleChangePage(null, p)} />
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} size="sm">
        <DialogTitle showClose icon={<BuildIcon />}>Registrar Nuevo Gasto</DialogTitle>
        <DialogContent>
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-12">
              <Select
                label="Propiedad"
                placeholder="Seleccione una propiedad"
                value={formData.property}
                onChange={(e) => setFormData({ ...formData, property: e.target.value })}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.street_name} {p.num1}
                  </option>
                ))}
              </Select>
            </div>
            <div className="col-span-12 sm:col-span-6">
              <Select
                label="Categoría"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                <option value="Mantenimiento">Mantenimiento</option>
                <option value="Reparación">Reparación</option>
                <option value="Impuestos">Impuestos/Contribuciones</option>
                <option value="Seguros">Seguros</option>
                <option value="Otros">Otros</option>
              </Select>
            </div>
            <div className="col-span-12 sm:col-span-6">
              <TextField
                label="Monto"
                inputMode="numeric"
                value={formatCLP(formData.amount)}
                onChange={(e) => setFormData({ ...formData, amount: parseCLP(e.target.value) })}
              />
            </div>
            <div className="col-span-12">
              <TextField
                label="Descripción"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
            <div className="col-span-12">
              <TextField
                label="Fecha"
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button variant="ghost" color="neutral" onClick={() => setDialogOpen(false)}>Cancelar</Button>
          <Button onClick={handleSave}>Guardar Gasto</Button>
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

export default ExpenseList;
