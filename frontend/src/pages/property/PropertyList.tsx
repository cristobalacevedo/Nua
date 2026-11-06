import React, { useState } from "react";
import {
  AddIcon,
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  EditIcon,
  IconButton,
  LoadingBlock,
  MoreHorizIcon,
  PageHeader,
  Pagination,
  SearchIcon,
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

  const translateType = (name?: string) => {
    if (name === 'Flat') return 'Departamento';
    if (name === 'House') return 'Casa';
    if (name === 'Office') return 'Oficina';
    if (name === 'Commercial') return 'Comercial';
    if (name === 'Storage') return 'Bodega';
    if (name === 'Land') return 'Parcela/Terreno';
    if (name === 'Parking') return 'Estacionamiento';
    if (name === 'Industrial') return 'Industrial';
    return name || "";
  };

  const formatPrice = (p: Property) =>
    p.is_uf
      ? `${p.price_uf !== undefined ? Number(p.price_uf).toLocaleString("es-CL") : 0} UF`
      : `$${p.price_clp?.toLocaleString("es-CL") || 0}`;

  const detailRow = (label: string, value: React.ReactNode) => (
    <p className="text-sm text-slate-700 dark:text-slate-300">
      <span className="font-semibold text-slate-900 dark:text-white">{label}:</span> {value}
    </p>
  );

  const sectionTitle = (title: string) => (
    <>
      <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400">{title}</h3>
      <Divider className="mb-2 mt-1" />
    </>
  );

  return (
    <div className="w-full">
      <PageHeader
        title="Propiedades"
        subtitle="Cartera de propiedades administradas y su estado de arriendo."
        actions={
          <Link to="/dashboard/propiedades/nuevo" className={buttonClasses()}>
            <AddIcon />
            Nueva Propiedad
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-12 gap-4">
        <div className="col-span-12 md:col-span-6">
          <TextField
            aria-label="Buscar propiedades"
            placeholder="Buscar por dirección, comuna, propietario, rol..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            startAdornment={<SearchIcon />}
          />
        </div>
        <div className="col-span-12 md:col-span-3">
          <Select
            aria-label="Filtrar Tipo"
            value={filterType}
            onChange={(e) => { setFilterType(e.target.value); setPage(0); }}
          >
            <option value="all">Todos los tipos</option>
            {propertyTypes.map(t => (
              <option key={t.id} value={t.id}>{translateType(t.name)}</option>
            ))}
          </Select>
        </div>
      </div>

      {isError && <Alert severity="error" className="mb-4">Error al cargar las propiedades</Alert>}

      <TableContainer>
        <Table>
          <THead>
            <tr>
              <TH>Dirección</TH>
              <TH>Comuna</TH>
              <TH>Tipo</TH>
              <TH>Valor Propiedad</TH>
              <TH align="center">Estado</TH>
              <TH align="center">Acciones</TH>
            </tr>
          </THead>
          <TBody>
            {isLoading ? (
              Array.from(new Array(5)).map((_, index) => (
                <TR key={index} hover={false}>
                  <TD><Skeleton width={200} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD><Skeleton width={80} /></TD>
                  <TD><Skeleton width={100} /></TD>
                  <TD align="center"><Skeleton variant="rounded" width={80} height={24} className="mx-auto" /></TD>
                  <TD align="center"><Skeleton variant="circular" width={36} height={36} className="mx-auto" /></TD>
                </TR>
              ))
            ) : properties.length === 0 ? (
              <TableEmptyRow colSpan={6}>No se encontraron propiedades</TableEmptyRow>
            ) : (
              properties.map((p) => (
                <TR key={p.id}>
                  <TD className="font-medium text-slate-900 dark:text-white">{p.street_name} {p.num1}</TD>
                  <TD>{p.town_name}</TD>
                  <TD>{translateType(p.property_type_name)}</TD>
                  <TD className="tabular-nums">{formatPrice(p)}</TD>
                  <TD align="center">
                    <Chip
                      label={Boolean(p.available) ? "DISPONIBLE" : "ARRENDADA"}
                      color={Boolean(p.available) ? "success" : "warning"}
                    />
                  </TD>
                  <TD align="center">
                    <IconButton
                      label={`Ver ficha de ${p.street_name} ${p.num1}`}
                      color="primary"
                      size="sm"
                      onClick={() => { setSelectedProperty(p); setDialogOpen(true); }}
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

      {/* Details Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} size="sm">
        <DialogTitle
          showClose
          actions={
            <Button variant="soft" size="sm" startIcon={<EditIcon />} onClick={handleEditClick}>
              Editar
            </Button>
          }
        >
          Ficha de Propiedad: {selectedProperty?.id}
        </DialogTitle>
        <DialogContent>
          {isLoadingDetail ? (
            <LoadingBlock />
          ) : selectedProperty && (
            <div className="space-y-5">
              <section className="space-y-1">
                {sectionTitle("Información General")}
                {detailRow("Dirección", `${selectedProperty.street_name} ${selectedProperty.num1} ${selectedProperty.num2 || ""}`)}
                {detailRow("Comuna", selectedProperty.town_name)}
                {detailRow("Rol SII", selectedProperty.rol_sii || "No registrado")}
                {detailRow("Propietario", selectedProperty.landlord_name)}
              </section>
              <section className="space-y-1">
                {sectionTitle("Detalles Técnicos")}
                {detailRow("Tipo", translateType(selectedProperty.property_type_name))}
                {detailRow("Superficie", `${selectedProperty.size} m²`)}
                {detailRow("Valor Propiedad", formatPrice(selectedProperty))}
              </section>

              {propertyDetail && (propertyDetail.property_type === 1 || propertyDetail.property_type === 2) && (
                <section className="space-y-1">
                  {sectionTitle("Distribución y Características")}
                  {detailRow("Dormitorios", propertyDetail.room_qty ?? 0)}
                  {detailRow("Baños", propertyDetail.bath_qty ?? 0)}
                  {propertyDetail.property_type === 1 ? (
                    <>
                      {detailRow("Pisos", propertyDetail.floor_qty || 1)}
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {propertyDetail.has_parking && <Chip label="Estacionamiento" color="info" variant="outlined" />}
                        {propertyDetail.has_pool && <Chip label="Piscina" color="info" variant="outlined" />}
                        {propertyDetail.has_garden && <Chip label="Jardín" color="info" variant="outlined" />}
                        {propertyDetail.has_patio && <Chip label="Patio" color="info" variant="outlined" />}
                        {propertyDetail.has_storage && <Chip label="Bodega" color="info" variant="outlined" />}
                        {propertyDetail.has_bbq && <Chip label="Quincho/BBQ" color="info" variant="outlined" />}
                      </div>
                    </>
                  ) : (
                    <>
                      {detailRow("Piso", propertyDetail.floor)}
                      {detailRow("Estacionamientos", propertyDetail.parking_qty || 0)}
                      {detailRow("Bodegas", propertyDetail.storage_qty || 0)}
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {propertyDetail.building_has_lift && <Chip label="Ascensor" color="info" variant="outlined" />}
                        {propertyDetail.building_has_pool && <Chip label="Piscina (Edificio)" color="info" variant="outlined" />}
                        {propertyDetail.building_has_gym && <Chip label="Gimnasio" color="info" variant="outlined" />}
                        {propertyDetail.building_has_laundry && <Chip label="Lavandería" color="info" variant="outlined" />}
                        {propertyDetail.building_has_bbq && <Chip label="Quincho/BBQ (Edificio)" color="info" variant="outlined" />}
                      </div>
                    </>
                  )}
                </section>
              )}

              <section className="space-y-1">
                {sectionTitle("Estado Actual")}
                <div className="flex flex-wrap items-center gap-2">
                  <Chip
                    size="md"
                    label={Boolean(selectedProperty.available) ? "DISPONIBLE" : "ARRENDADA"}
                    color={Boolean(selectedProperty.available) ? "success" : "warning"}
                  />
                  {selectedProperty.is_rented && detailRow("Arrendatario", selectedProperty.current_tenant_name)}
                </div>
              </section>
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="ghost" color="neutral" onClick={() => setDialogOpen(false)}>Cerrar</Button>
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

      <Snackbar
        open={snackbar.open}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        severity={snackbar.severity}
        message={snackbar.message}
      />
    </div>
  );
};

export default PropertyList;
