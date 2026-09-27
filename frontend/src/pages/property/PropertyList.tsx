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
  IconButton,
  Alert,
  Button,
  Snackbar,
  Chip,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  TextField,
  InputAdornment,
  MenuItem,
  Skeleton,
  TablePagination,
  CircularProgress,
} from "@mui/material";
import { MoreHoriz, Add as AddIcon, Search as SearchIcon, Edit as EditIcon } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, PaginatedResponse } from "../../utils/api";
import EditPropertyDialog from "./EditPropertyDialog";
import { useDebounce } from "../../hooks/useDebounce";

interface Property {
  id: number;
  street_name: string;
  num1: string;
  num2?: string;
  town_name: string;
  property_type_name: string;
  property_type: number;
  price_clp: number;
  price_uf?: number;
  is_uf?: boolean;
  available: boolean | number;
  size: number;
  rol_sii: string;
  landlord_name: string;
  is_rented: boolean;
  current_tenant_name?: string;
}

interface PropertyType {
  id: number;
  name: string;
}

const PropertyList: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  
  // Pagination state
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(10); // Matches Django PAGE_SIZE

  const [snackbar, setSnackbar] = useState({ 
    open: false, 
    message: "", 
    severity: "success" as "success" | "error" | "info" | "warning" 
  });

  // Debounce search input to avoid hitting backend on every keystroke
  React.useEffect(() => {
    const handler = setTimeout(() => {
      setSearchTerm(searchInput);
      setPage(0); // Reset to page 1 on search change
    }, 400);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Fetch all property types for the dropdown filter
  const { data: typesData } = useQuery<PropertyType[]>({
    queryKey: ['property-types'],
    queryFn: async () => {
      const res = await api.get('api/property-types/');
      return res.data;
    }
  });
  const propertyTypes = typesData || [];

  // Fetch paginated, filtered, and searched properties from server
  const { data, isLoading, isError } = useQuery<PaginatedResponse<Property>>({
    queryKey: ['properties', page, searchTerm, filterType],
    queryFn: async () => {
      const params: any = {
        page: page + 1,
      };
      if (searchTerm) {
        params.search = searchTerm;
      }
      if (filterType !== "all") {
        params.property_type = filterType;
      }
      const res = await api.get('api/properties/', { params });
      return res.data;
    },
    placeholderData: (prev) => prev,
  });

  const properties = data?.results || [];
  const totalCount = data?.count || 0;

  // Fetch full details of the selected property
  const { data: propertyDetail, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['property-detail', selectedProperty?.id],
    queryFn: async () => {
      if (!selectedProperty) return null;
      const endpoint = `api/properties/${selectedProperty.id}/`;
      const res = await api.get(endpoint);
      return res.data;
    },
    enabled: !!selectedProperty && dialogOpen,
  });


  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleEditClick = () => {
    setDialogOpen(false);
    setEditDialogOpen(true);
  };

  const handleSaveSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['properties'] });
    setSnackbar({ open: true, message: "Propiedad actualizada exitosamente", severity: "success" });
  };

  return (
    <Box sx={{ p: 3, width: '100%', boxSizing: 'border-box' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4">Propiedades</Typography>
        <Button
          variant="contained"
          color="primary"
          startIcon={<AddIcon />}
          component={Link}
          to="/dashboard/propiedades/nuevo"
        >
          Nueva Propiedad
        </Button>
      </Box>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, md: 6 }}>
            <TextField
            fullWidth
            placeholder="Buscar por dirección, comuna, propietario, rol..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            InputProps={{
                startAdornment: (
                <InputAdornment position="start">
                    <SearchIcon color="action" />
                </InputAdornment>
                ),
            }}
            />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
            <TextField
                select
                fullWidth
                label="Filtrar Tipo"
                value={filterType}
                onChange={(e) => { setFilterType(e.target.value); setPage(0); }}
            >
                <MenuItem value="all">Todos</MenuItem>
                {propertyTypes.map(t => {
                  let translatedName = t.name;
                  if (t.name === 'Flat') translatedName = 'Departamento';
                  else if (t.name === 'House') translatedName = 'Casa';
                  else if (t.name === 'Office') translatedName = 'Oficina';
                  else if (t.name === 'Commercial') translatedName = 'Comercial';
                  else if (t.name === 'Storage') translatedName = 'Bodega';
                  else if (t.name === 'Land') translatedName = 'Parcela/Terreno';
                  else if (t.name === 'Parking') translatedName = 'Estacionamiento';
                  else if (t.name === 'Industrial') translatedName = 'Industrial';
                  return <MenuItem key={t.id} value={t.id}>{translatedName}</MenuItem>;
                })}
            </TextField>
        </Grid>
      </Grid>

      {isError && <Alert severity="error" sx={{ mb: 2 }}>Error al cargar las propiedades</Alert>}

      <TableContainer component={Paper}>
        <Table>
          <TableHead sx={{ bgcolor: 'action.hover' }}>
            <TableRow>
              <TableCell><strong>Dirección</strong></TableCell>
              <TableCell><strong>Comuna</strong></TableCell>
              <TableCell><strong>Tipo</strong></TableCell>
              <TableCell><strong>Valor Propiedad</strong></TableCell>
              <TableCell align="center"><strong>Estado</strong></TableCell>
              <TableCell align="center"><strong>Acciones</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TableRow key={index}>
                    <TableCell><Skeleton width={200} /></TableCell>
                    <TableCell><Skeleton width={100} /></TableCell>
                    <TableCell><Skeleton width={80} /></TableCell>
                    <TableCell><Skeleton width={100} /></TableCell>
                    <TableCell align="center"><Skeleton variant="rounded" width={80} height={24} sx={{ mx: 'auto' }} /></TableCell>
                    <TableCell align="center"><Skeleton variant="circular" width={40} height={40} sx={{ mx: 'auto' }} /></TableCell>
                </TableRow>
              ))
            ) : properties.length === 0 ? (
              <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3 }}>No se encontraron propiedades</TableCell></TableRow>
            ) : (
              properties.map((p) => (
                <TableRow key={p.id} hover sx={{ '&:hover': { bgcolor: 'action.selected' } }}>
                  <TableCell>{p.street_name} {p.num1}</TableCell>
                  <TableCell>{p.town_name}</TableCell>
                  <TableCell>
                    {(() => {
                      const name = p.property_type_name;
                      if (name === 'Flat') return 'Departamento';
                      if (name === 'House') return 'Casa';
                      if (name === 'Office') return 'Oficina';
                      if (name === 'Commercial') return 'Comercial';
                      if (name === 'Storage') return 'Bodega';
                      if (name === 'Land') return 'Parcela/Terreno';
                      if (name === 'Parking') return 'Estacionamiento';
                      if (name === 'Industrial') return 'Industrial';
                      return name || "";
                    })()}
                  </TableCell>
                  <TableCell>
                    {p.is_uf 
                      ? `${p.price_uf !== undefined ? Number(p.price_uf).toLocaleString("es-CL") : 0} UF` 
                      : `$${p.price_clp?.toLocaleString("es-CL") || 0}`
                    }
                  </TableCell>
                  <TableCell align="center">
                    <Chip 
                      label={Boolean(p.available) ? "DISPONIBLE" : "ARRENDADA"} 
                      color={Boolean(p.available) ? "success" : "warning"}
                      size="small"
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell align="center">
                    <IconButton color="primary" onClick={() => { setSelectedProperty(p); setDialogOpen(true); }}>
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
        <DialogTitle component="div" sx={{ bgcolor: 'primary.main', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography component="span" variant="h6">Ficha de Propiedad: {selectedProperty?.id}</Typography>
            <Button 
                type="button"
                variant="contained" 
                color="secondary" 
                size="small" 
                startIcon={<EditIcon />}
                onClick={handleEditClick}
            >
                Editar
            </Button>
        </DialogTitle>
        <DialogContent>
            {isLoadingDetail ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                    <CircularProgress />
                </Box>
            ) : selectedProperty && (
                <Grid container spacing={2} sx={{ mt: 1 }}>
                    <Grid size={{ xs: 12 }}>
                        <Typography variant="subtitle1" color="primary" fontWeight="bold">Información General</Typography>
                        <Divider sx={{ mb: 1 }} />
                        <Typography variant="body2"><strong>Dirección:</strong> {selectedProperty.street_name} {selectedProperty.num1} {selectedProperty.num2 || ""}</Typography>
                        <Typography variant="body2"><strong>Comuna:</strong> {selectedProperty.town_name}</Typography>
                        <Typography variant="body2"><strong>Rol SII:</strong> {selectedProperty.rol_sii || "No registrado"}</Typography>
                        <Typography variant="body2"><strong>Propietario:</strong> {selectedProperty.landlord_name}</Typography>
                    </Grid>
                    <Grid size={{ xs: 12 }}>
                        <Typography variant="subtitle1" color="primary" fontWeight="bold">Detalles Técnicos</Typography>
                        <Divider sx={{ mb: 1 }} />
                        <Typography variant="body2">
                          <strong>Tipo:</strong>{' '}
                          {(() => {
                            const name = selectedProperty.property_type_name;
                            if (name === 'Flat') return 'Departamento';
                            if (name === 'House') return 'Casa';
                            if (name === 'Office') return 'Oficina';
                            if (name === 'Commercial') return 'Comercial';
                            if (name === 'Storage') return 'Bodega';
                            if (name === 'Land') return 'Parcela/Terreno';
                            if (name === 'Parking') return 'Estacionamiento';
                            if (name === 'Industrial') return 'Industrial';
                            return name || "";
                          })()}
                        </Typography>
                        <Typography variant="body2"><strong>Superficie:</strong> {selectedProperty.size} m²</Typography>
                        <Typography variant="body2">
                          <strong>Valor Propiedad:</strong>{' '}
                          {selectedProperty.is_uf 
                            ? `${selectedProperty.price_uf !== undefined ? Number(selectedProperty.price_uf).toLocaleString("es-CL") : 0} UF` 
                            : `$${selectedProperty.price_clp?.toLocaleString("es-CL") || 0}`
                          }
                        </Typography>
                    </Grid>

                    {propertyDetail && (propertyDetail.property_type === 1 || propertyDetail.property_type === 2) && (
                      <Grid size={{ xs: 12 }}>
                        <Typography variant="subtitle1" color="primary" fontWeight="bold">Distribución y Características</Typography>
                        <Divider sx={{ mb: 1 }} />
                        <Typography variant="body2"><strong>Dormitorios:</strong> {propertyDetail.room_qty ?? 0}</Typography>
                        <Typography variant="body2"><strong>Baños:</strong> {propertyDetail.bath_qty ?? 0}</Typography>
                        {propertyDetail.property_type === 1 ? (
                          <>
                            <Typography variant="body2"><strong>Pisos:</strong> {propertyDetail.floor_qty || 1}</Typography>
                            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                              {propertyDetail.has_parking && <Chip size="small" label="Estacionamiento" color="info" variant="outlined" />}
                              {propertyDetail.has_pool && <Chip size="small" label="Piscina" color="info" variant="outlined" />}
                              {propertyDetail.has_garden && <Chip size="small" label="Jardín" color="info" variant="outlined" />}
                              {propertyDetail.has_patio && <Chip size="small" label="Patio" color="info" variant="outlined" />}
                              {propertyDetail.has_storage && <Chip size="small" label="Bodega" color="info" variant="outlined" />}
                              {propertyDetail.has_bbq && <Chip size="small" label="Quincho/BBQ" color="info" variant="outlined" />}
                            </Box>
                          </>
                        ) : (
                          <>
                            <Typography variant="body2"><strong>Piso:</strong> {propertyDetail.floor}</Typography>
                            <Typography variant="body2"><strong>Estacionamientos:</strong> {propertyDetail.parking_qty || 0}</Typography>
                            <Typography variant="body2"><strong>Bodegas:</strong> {propertyDetail.storage_qty || 0}</Typography>
                            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                              {propertyDetail.building_has_lift && <Chip size="small" label="Ascensor" color="info" variant="outlined" />}
                              {propertyDetail.building_has_pool && <Chip size="small" label="Piscina (Edificio)" color="info" variant="outlined" />}
                              {propertyDetail.building_has_gym && <Chip size="small" label="Gimnasio" color="info" variant="outlined" />}
                              {propertyDetail.building_has_laundry && <Chip size="small" label="Lavandería" color="info" variant="outlined" />}
                              {propertyDetail.building_has_bbq && <Chip size="small" label="Quincho/BBQ (Edificio)" color="info" variant="outlined" />}
                            </Box>
                          </>
                        )}
                      </Grid>
                    )}

                    <Grid size={{ xs: 12 }}>
                        <Typography variant="subtitle1" color="primary" fontWeight="bold">Estado Actual</Typography>
                        <Divider sx={{ mb: 1 }} />
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Chip 
                                label={Boolean(selectedProperty.available) ? "DISPONIBLE" : "ARRENDADA"} 
                                color={Boolean(selectedProperty.available) ? "success" : "warning"}
                            />
                            {selectedProperty.is_rented && (
                                <Typography variant="body2"><strong>Arrendatario:</strong> {selectedProperty.current_tenant_name}</Typography>
                            )}
                        </Box>
                    </Grid>
                </Grid>
            )}
        </DialogContent>
        <DialogActions>
            <Button type="button" onClick={() => setDialogOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Edit Dialog */}
      {selectedProperty && (
          <EditPropertyDialog 
            open={editDialogOpen}
            onClose={() => setEditDialogOpen(false)}
            propertyId={selectedProperty.id}
            propertyTypeId={selectedProperty.property_type}
            onSave={handleSaveSuccess}
          />
      )}

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar({ ...snackbar, open: false })} anchorOrigin={{ vertical: "top", horizontal: "center" }}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default PropertyList;
