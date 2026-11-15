import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Chip,
  Cifra,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FilterTabs,
  Highlight,
  IconButton,
  InstallmentGrid,
  InstallmentLegend,
  LeaderRow,
  Leaders,
  LinearProgress,
  Menu,
  MenuItem,
  DateField,
  Money,
  MoneyField,
  MonthRuler,
  MoreHorizIcon,
  PageIntro,
  Pagination,
  RiskMeter,
  RiskScale,
  RutField,
  SectionHeader,
  Select,
  SidePanel,
  Skeleton,
  Slider,
  Snackbar,
  Stepper,
  Switch,
  Table,
  TableContainer,
  Tabs,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  Tooltip,
  TotalLine,
  TR,
  useToast,
  Wordmark,
  type InstallmentItem,
  type RiskLevel,
} from "../../components/ui";
import { useAppTheme, type ThemePreference } from "../../theme/AppThemeProvider";
import { useUrlState } from "../../hooks/useUrlState";
import { addMonths, dueLabel, formatMediumDate, formatShortDate, MONTHS_ES_SHORT } from "../../utils/dates";
import { paymentStatus } from "../../utils/installments";

/*
 * Guía de estilo del kit "Libro" (solo en desarrollo, ruta /dev/kit).
 * Muestra cada componente con datos de ejemplo, en claro y oscuro, para revisarlos contra el mockup
 * (anexos/mockup/libro/) antes de usarlos en las páginas.
 */

const HOY = "2026-11-09";

const CUOTAS = [
  { id: "irarrazaval", direccion: "Av. Irarrázaval 2940, depto 304", comuna: "Ñuñoa", arrendatario: "Javiera Muñoz Soto", vence: "2026-11-03", monto: 480000, riesgo: "alto" as RiskLevel },
  { id: "santa-isabel", direccion: "Santa Isabel 0175, depto 1201", comuna: "Providencia", arrendatario: "Tomás Herrera Díaz", vence: "2026-11-05", monto: 620000, riesgo: "medio" as RiskLevel },
  { id: "los-leones", direccion: "Los Leones 450, depto 82", comuna: "Providencia", arrendatario: "Felipe Soto Araya", vence: "2026-11-10", monto: 520000, riesgo: "bajo" as RiskLevel },
  { id: "gran-avenida", direccion: "Gran Avenida 5840, depto 21", comuna: "San Miguel", arrendatario: "Matías Rojas Fuentes", vence: "2026-11-12", monto: 390000, riesgo: "medio" as RiskLevel },
];

// Cuotas de un contrato de 12 meses desde el 3 abr 2026, tres pagadas con atraso.
const PAGOS = Array.from({ length: 12 }, (_, i) => {
  const due = addMonths("2026-04-03", i);
  const late = [2, 4, 6].includes(i);
  const paid = due < "2026-11-01" ? (late ? addMonths(due, 0).replace(/-03$/, "-12") : due) : null;
  return { due_date: due, payment_date: paid };
});
const ITEMS: InstallmentItem[] = PAGOS.map((p, i) => ({
  key: p.due_date,
  status: paymentStatus(p, HOY),
  label: MONTHS_ES_SHORT[Number(p.due_date.slice(5, 7)) - 1],
  description: `Cuota ${i + 1}, ${formatMediumDate(p.due_date)}`,
}));

const BANCOS = ["Banco de Chile - Edwards", "Banco del Estado de Chile", "Banco Santander", "BCI / MACH", "Scotiabank"];

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-16">
      <SectionHeader title={titulo} />
      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function KitPage(): React.ReactElement {
  const { preference, setPreference } = useAppTheme();
  const toast = useToast();
  const [filtro, setFiltro] = useUrlState("filtro", "todo");
  const [panel, setPanel] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [snack, setSnack] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [rut, setRut] = useState("");
  const [monto, setMonto] = useState<number | null>(450000);
  const [fecha, setFecha] = useState("2026-11-15");
  const [tab, setTab] = useState<"cuenta" | "seguridad" | "preferencias">("cuenta");
  const [paso, setPaso] = useState(1);
  const [slider, setSlider] = useState(30);
  const [pagina, setPagina] = useState(0);
  const [banco, setBanco] = useState<string | null>(null);

  const cuotas = CUOTAS.filter((c) => (filtro === "atrasadas" ? c.vence < HOY : filtro === "semana" ? c.vence >= HOY : true));

  return (
    <div className="min-h-screen bg-papel">
      <header className="border-b border-linea">
        <div className="mx-auto flex h-14 max-w-libro items-center justify-between gap-6 px-4 sm:px-8">
          <Wordmark />
          <div className="flex items-center gap-5 text-sm text-tinta-2">
            <span className="hidden sm:inline">Tema:</span>
            {(["system", "light", "dark"] as ThemePreference[]).map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-1.5">
                <input type="radio" name="tema" className="accent-acento" checked={preference === p} onChange={() => setPreference(p)} />
                {p === "system" ? "Sistema" : p === "light" ? "Claro" : "Oscuro"}
              </label>
            ))}
            <Link to="/dashboard" className="underline decoration-linea underline-offset-4 hover:decoration-acento">
              Ir a la app
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-libro px-4 pb-24 pt-8 sm:px-8">
        <PageIntro
          eyebrow="Guía de estilo · solo en desarrollo"
          title="Kit del Libro"
          titleId="t-kit"
          actions={
            <>
              <Button variant="ghost" onClick={() => setDialog(true)}>
                Abrir diálogo
              </Button>
              <Button onClick={() => setPanel(true)}>Abrir panel lateral</Button>
            </>
          }
        >
          Componentes de <Highlight>components/ui</Highlight> con los tokens del Libro. Lo que requiere atención va en{" "}
          <Highlight tone="signal">ladrillo</Highlight>; las rayas, lo elegido y lo recaudado, en el acento; todo lo demás, en tinta
          sobre papel.
        </PageIntro>

        <MonthRuler className="mt-9" expected={11350000} collected={8420000} overdue={1100000} />

        <Bloque titulo="Colores">
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5 lg:grid-cols-10">
            {[
              ["papel", "bg-papel"],
              ["hoja", "bg-hoja"],
              ["tinta", "bg-tinta"],
              ["tinta-2", "bg-tinta-2"],
              ["tinta-3", "bg-tinta-3"],
              ["linea", "bg-linea"],
              ["linea-2", "bg-linea-2"],
              ["ladrillo", "bg-ladrillo"],
              ["acento", "bg-acento"],
              ["acento-vivo", "bg-acento-vivo"],
            ].map(([nombre, clase]) => (
              <div key={nombre}>
                <div className={`h-14 border border-linea ${clase}`} />
                <p className="mt-1.5 text-tinta-2">{nombre}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-tinta-2">
            Texto en Reddit Sans. Números puros en Reddit Mono: <Cifra>18.456.231-6</Cifra> · <Money amount={8420000} /> ·{" "}
            <Cifra>03 nov</Cifra>.
          </p>
        </Bloque>

        <Bloque titulo="Tabla, filtros, riesgo y total">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <FilterTabs
              aria-label="Filtrar cuotas"
              value={filtro}
              onChange={setFiltro}
              options={[
                { value: "todo", label: "Todo noviembre", count: CUOTAS.length },
                { value: "atrasadas", label: "Atrasadas", count: CUOTAS.filter((c) => c.vence < HOY).length },
                { value: "semana", label: "Esta semana", count: CUOTAS.filter((c) => c.vence >= HOY).length },
              ]}
            />
            <span className="text-xs text-tinta-3">El filtro queda en la URL (?filtro=)</span>
          </div>
          <TableContainer className="mt-3">
            <Table>
              <THead>
                <tr>
                  <TH>Vence</TH>
                  <TH>Propiedad</TH>
                  <TH className="hidden md:table-cell">Arrendatario</TH>
                  <TH className="hidden sm:table-cell">Riesgo</TH>
                  <TH align="right">Monto</TH>
                </tr>
              </THead>
              <TBody>
                {cuotas.map((c) => {
                  const tarde = c.vence < HOY;
                  return (
                    <TR key={c.id} onClick={() => setPanel(true)}>
                      <TD className="whitespace-nowrap">
                        <Cifra className={tarde ? "text-ladrillo" : ""}>{formatShortDate(c.vence)}</Cifra>
                        <div className={`mt-0.5 text-xs ${tarde ? "text-ladrillo" : "text-tinta-3"}`}>{dueLabel(c.vence, HOY)}</div>
                      </TD>
                      <TD>
                        {c.direccion}
                        <div className="mt-0.5 text-xs text-tinta-3">{c.comuna}</div>
                      </TD>
                      <TD className="hidden text-tinta-2 md:table-cell">{c.arrendatario}</TD>
                      <TD className="hidden whitespace-nowrap sm:table-cell">
                        <RiskMeter level={c.riesgo} />
                      </TD>
                      <TD align="right">
                        <Money amount={c.monto} />
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableContainer>
          <TotalLine label="Total por cobrar" value={<Money amount={cuotas.reduce((s, c) => s + c.monto, 0)} />} />
          <Pagination page={pagina} count={46} rowsPerPage={10} onPageChange={setPagina} />
        </Bloque>

        <div className="grid gap-x-12 lg:grid-cols-2">
          <Bloque titulo="Renglones y cuotas">
            <Leaders>
              <LeaderRow label="Propiedades" mono>24</LeaderRow>
              <LeaderRow label="Ocupación" mono>87,5&nbsp;%</LeaderRow>
              <LeaderRow label="Contrato">3 abr 2026 – 2 abr 2027</LeaderRow>
              <LeaderRow label="Arriendo mensual" mono>$480.000</LeaderRow>
            </Leaders>
            <InstallmentGrid className="mt-8" items={ITEMS} aria-label="Cuotas del contrato" />
            <InstallmentLegend className="mt-4" />
          </Bloque>

          <Bloque titulo="Riesgo">
            <p className="flex items-baseline gap-3">
              <span className="text-4xl font-light tracking-[-0.02em] text-ladrillo">Alto</span>
              <span className="text-sm text-tinta-3">
                puntaje <Cifra>5</Cifra> de 100
              </span>
            </p>
            <RiskScale className="mt-4" score={5} />
            <RiskScale className="mt-8" score={62} />
            <RiskScale className="mt-8" score={88} />
            <div className="mt-6 flex gap-6 text-sm">
              <RiskMeter level="bajo" />
              <RiskMeter level="medio" />
              <RiskMeter level="alto" />
            </div>
          </Bloque>
        </div>

        <Bloque titulo="Botones">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Registrar pago</Button>
            <Button variant="outline">Enviar</Button>
            <Button variant="ghost">Cancelar</Button>
            <Button variant="soft">Suave</Button>
            <Button color="danger" variant="outline">
              Eliminar
            </Button>
            <Button color="danger">Eliminar definitivo</Button>
            <Button loading>Guardando</Button>
            <Button disabled>Deshabilitado</Button>
            <Button size="sm" variant="outline">
              Chico
            </Button>
            <Button size="lg">Grande</Button>
            <IconButton label="Más acciones" onClick={(e) => setMenuAnchor(e.currentTarget)}>
              <MoreHorizIcon />
            </IconButton>
            <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
              <MenuItem onClick={() => setMenuAnchor(null)}>Editar</MenuItem>
              <MenuItem onClick={() => setMenuAnchor(null)}>Ver pagos</MenuItem>
              <MenuItem danger onClick={() => setMenuAnchor(null)}>
                Eliminar
              </MenuItem>
            </Menu>
            <Tooltip title="Tiene 7 pagos registrados">
              <span>
                <Button color="danger" variant="outline" disabled>
                  Eliminar (bloqueado)
                </Button>
              </span>
            </Tooltip>
          </div>
        </Bloque>

        <Bloque titulo="Campos">
          <div className="grid max-w-3xl gap-5 sm:grid-cols-2">
            <TextField label="Nombre" placeholder="Javiera" required />
            <TextField label="Con error" defaultValue="ab" error helperText="Debe tener al menos 3 caracteres." />
            <Select label="Duración" defaultValue="12">
              {[6, 12, 24, 36].map((m) => (
                <option key={m} value={m}>
                  {m} meses
                </option>
              ))}
            </Select>
            <Autocomplete label="Banco" options={BANCOS} value={banco} onChange={setBanco} placeholder="Busca un banco" />
            <RutField value={rut} onChange={setRut} />
            <MoneyField label="Arriendo mensual" value={monto} onChange={setMonto} helperText={`Valor numérico: ${monto ?? "vacío"}`} />
            <DateField label="Fecha de inicio" value={fecha} onChange={setFecha} helperText={`Valor ISO: ${fecha || "vacío"}`} />
            <TextField label="Descripción" multiline rows={3} placeholder="Reparación de calefont" containerClassName="sm:col-span-2" />
            <div className="space-y-3">
              <Checkbox label="Recordar mi usuario en este equipo" />
              <Checkbox label="Con descripción" description="Texto de ayuda bajo la casilla." defaultChecked />
            </div>
            <div className="space-y-3">
              <Switch label="Recordatorio de cobranza" description="Muestra los pendientes en el resumen." defaultChecked />
              <Switch label="Alerta" color="danger" defaultChecked />
            </div>
            <Slider label="Carga del arriendo" valueLabel={`${slider} %`} value={slider} onChange={setSlider} max={60} />
          </div>
        </Bloque>

        <div className="grid gap-x-12 lg:grid-cols-2">
          <Bloque titulo="Avisos y etiquetas">
            <div className="space-y-4">
              <Alert severity="error">La cuota de noviembre venció el 3 de noviembre y lleva 6 días de atraso.</Alert>
              <Alert severity="warning" title="Contrato por terminar">
                Falta decidir si se renueva o se publica la propiedad.
              </Alert>
              <Alert severity="info">Contrato finalizado el 16 de octubre de 2026.</Alert>
              <Alert severity="success" onClose={() => toast.show("Aviso cerrado")}>
                Cambios guardados.
              </Alert>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <Chip label="Vigente" />
              <Chip label="Pagado" color="success" />
              <Chip label="Atrasado" color="error" />
              <Chip label="Por vencer" color="warning" />
              <Chip label="Master" variant="solid" />
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => toast.show("Pago registrado: Los Leones 450 · $520.000")}>
                Aviso breve
              </Button>
              <Button variant="outline" onClick={() => toast.show("No se pudo conectar con el servidor.", { tone: "signal" })}>
                Aviso de error
              </Button>
              <Button variant="outline" onClick={() => setSnack(true)}>
                Snackbar
              </Button>
            </div>
            <Snackbar open={snack} onClose={() => setSnack(false)} message="Snackbar con el estilo nuevo." />
          </Bloque>

          <Bloque titulo="Navegación y carga">
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: "cuenta", label: "Mi cuenta" },
                { value: "seguridad", label: "Seguridad" },
                { value: "preferencias", label: "Preferencias" },
              ]}
            />
            <div className="mt-6 pl-3">
              <Tabs
                orientation="vertical"
                value={tab}
                onChange={setTab}
                items={[
                  { value: "cuenta", label: "Mi cuenta" },
                  { value: "seguridad", label: "Seguridad" },
                  { value: "preferencias", label: "Preferencias" },
                ]}
              />
            </div>
            <Divider className="my-6" label="o" />
            <Stepper steps={["Dirección y tipo", "Características", "Propietario", "Revisión"]} activeStep={paso} />
            <div className="mt-3 flex gap-3">
              <Button size="sm" variant="outline" onClick={() => setPaso((p) => Math.max(0, p - 1))}>
                Atrás
              </Button>
              <Button size="sm" onClick={() => setPaso((p) => Math.min(3, p + 1))}>
                Siguiente
              </Button>
            </div>
            <div className="mt-8 space-y-3">
              <LinearProgress value={74} />
              <LinearProgress />
              <Skeleton width="60%" />
              <Skeleton variant="rounded" height={48} />
            </div>
          </Bloque>
        </div>
      </main>

      <SidePanel
        open={panel}
        onClose={() => setPanel(false)}
        label="Ficha del arriendo"
        title="Av. Irarrázaval 2940, depto 304"
        subtitle="Ñuñoa"
        footer={
          <>
            <Button onClick={() => toast.show("Abriría los pagos del contrato")}>Ver pagos</Button>
            <Button variant="outline">Finalizar contrato</Button>
            <Button color="danger" variant="outline" className="ml-auto" disabled title="Tiene 7 pagos registrados">
              Eliminar
            </Button>
            <p className="w-full text-xs text-tinta-3">No se puede eliminar: tiene 7 pagos registrados.</p>
          </>
        }
      >
        <Alert severity="error" className="mt-6">
          La cuota de noviembre venció el 3 de noviembre y lleva 6 días de atraso.
        </Alert>
        <Leaders className="mt-8">
          <LeaderRow label="Arrendatario">Javiera Muñoz Soto</LeaderRow>
          <LeaderRow label="RUT" mono>
            18.456.231-6
          </LeaderRow>
          <LeaderRow label="Contrato">3 abr 2026 – 2 abr 2027</LeaderRow>
          <LeaderRow label="Arriendo mensual" mono>
            $480.000
          </LeaderRow>
        </Leaders>
        <h3 className="mt-10 text-lg font-medium">Cuotas</h3>
        <InstallmentGrid className="mt-4" items={ITEMS} aria-label="Cuotas del contrato" />
        <InstallmentLegend className="mt-4" />
        <h3 className="mt-10 text-lg font-medium">Riesgo de atraso</h3>
        <RiskScale className="mt-4" score={5} />
        <TextField label="Nota interna" placeholder="Probar el foco atrapado con Tab" containerClassName="mt-8" />
      </SidePanel>

      <Dialog open={dialog} onClose={() => setDialog(false)}>
        <DialogTitle showClose description="Esta acción no se puede deshacer.">
          ¿Eliminar el contrato?
        </DialogTitle>
        <DialogContent>
          <p className="text-sm text-tinta-2">Se eliminarán el contrato y sus 12 cuotas. La propiedad quedará disponible.</p>
        </DialogContent>
        <DialogActions>
          <Button variant="outline" onClick={() => setDialog(false)}>
            Cancelar
          </Button>
          <Button color="danger" onClick={() => setDialog(false)}>
            Eliminar
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
