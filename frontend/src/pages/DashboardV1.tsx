import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  AccountBalanceWalletRoundedIcon,
  AddRoundedIcon,
  ApartmentRoundedIcon,
  Card,
  Chip,
  GroupRoundedIcon,
  PercentRoundedIcon,
  PsychologyRoundedIcon,
  Skeleton,
  buttonClasses,
  type ChipColor,
} from "../components/ui";
import { useAppTheme } from "../theme/AppThemeProvider";
import { api } from "../utils/api";

const STATUS_COLORS: Record<string, string> = {
  Pagados: "#10b981",
  Pendientes: "#f59e0b",
  Vencidos: "#ef4444",
};

const formatCLP = (val: number) => `$${val.toLocaleString("es-CL")}`;
const formatCompactCLP = (val: number) => {
  if (val >= 1000000) return `$${(val / 1000000).toFixed(1)}M`;
  if (val >= 1000) return `$${(val / 1000).toFixed(0)}K`;
  return `$${val}`;
};

interface Kpi {
  title: string;
  value: React.ReactNode;
  tag: string;
  tagColor: ChipColor;
  icon: React.ReactNode;
  iconBox: string;
}

const DashboardV1: React.FC = () => {
  const { mode } = useAppTheme();
  const isDark = mode === "dark";

  const { data, isLoading: loading, error } = useQuery({
    queryKey: ["dashboard-stats-v1"],
    queryFn: async () => {
      const res = await api.get("api/dashboard-stats/");
      return res.data;
    },
  });

  const chartFont = {
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: 12,
    fill: isDark ? "#94a3b8" : "#64748b",
  };

  const tooltipStyle = {
    borderRadius: 10,
    border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"}`,
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    boxShadow: "0 10px 25px -5px rgba(0,0,0,0.1)",
  };

  if (error) {
    return (
      <div className="py-8">
        <div className="rounded-2xl border border-red-300 bg-red-50 p-8 text-center dark:border-red-500/40 dark:bg-red-500/10">
          <p className="text-lg font-semibold text-red-700 dark:text-red-400">
            No se pudieron cargar las estadísticas. Por favor, verifica la conexión.
          </p>
        </div>
      </div>
    );
  }

  const kpis: Kpi[] = loading
    ? []
    : [
        {
          title: "Total Propiedades",
          value: data.kpis.total_properties,
          tag: "En cartera",
          tagColor: "default",
          icon: <ApartmentRoundedIcon className="h-6 w-6" />,
          iconBox: "bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400",
        },
        {
          title: "Tasa de Ocupación",
          value: `${data.kpis.occupancy_rate}%`,
          tag: data.kpis.occupancy_rate >= 80 ? "Óptimo" : "Mejorable",
          tagColor: data.kpis.occupancy_rate >= 80 ? "success" : "warning",
          icon: <PercentRoundedIcon className="h-6 w-6" />,
          iconBox: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
        },
        {
          title: "Arrendatarios Activos",
          value: data.kpis.total_tenants,
          tag: "Vigentes",
          tagColor: "default",
          icon: <GroupRoundedIcon className="h-6 w-6" />,
          iconBox: "bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400",
        },
        {
          title: "Recaudación del Mes",
          value: formatCLP(data.kpis.total_collected),
          tag: `${data.kpis.monthly_collection_rate ?? 0}% Cobrado`,
          tagColor: "success",
          icon: <AccountBalanceWalletRoundedIcon className="h-6 w-6" />,
          iconBox: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
        },
      ];

  const sectionHeading = (title: string, description: string, skeletonWidth: number) => (
    <div>
      <h2 className="text-base font-bold text-slate-900 dark:text-white">
        {loading ? <Skeleton width={skeletonWidth} /> : title}
      </h2>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
    </div>
  );

  return (
    <div className="w-full">
      {/* Header Section with Quick Actions */}
      <div className="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Panel de Control</h1>
            <Chip label="v1 (Legacy)" variant="outlined" />
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Versión clásica del panel de control inmobiliario.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Link to="/dashboard/scoring-ia" className={buttonClasses({ variant: "outline", color: "neutral" })}>
            <PsychologyRoundedIcon />
            Simular Scoring IA
          </Link>
          <Link to="/dashboard/propiedades/nuevo" className={buttonClasses({ variant: "outline", color: "neutral" })}>
            <AddRoundedIcon />
            Nueva Propiedad
          </Link>
          <Link to="/dashboard/arriendos/nuevo" className={buttonClasses()}>
            <AddRoundedIcon />
            Nuevo Arriendo
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mb-8 grid gap-5 sm:grid-cols-2 md:grid-cols-4">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <Card key={`skel-${i}`} className="p-5">
                <div className="mb-4 flex items-start justify-between">
                  <Skeleton variant="rounded" width={44} height={44} />
                  <Skeleton width={60} height={20} />
                </div>
                <Skeleton width={100} className="mb-2" />
                <Skeleton width={80} height={30} />
              </Card>
            ))
          : kpis.map((kpi) => (
              <Card key={kpi.title} className="p-5 transition hover:border-blue-500/60 hover:shadow-lg dark:hover:border-blue-400/40">
                <div className="mb-4 flex items-start justify-between">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${kpi.iconBox}`}>{kpi.icon}</div>
                  {kpi.tag && <Chip label={kpi.tag} color={kpi.tagColor} variant="outlined" />}
                </div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{kpi.title}</p>
                <p className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{kpi.value}</p>
              </Card>
            ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-12 gap-5">
        {/* Cashflow Chart (6 months) */}
        <Card className="col-span-12 flex h-[420px] flex-col p-6 lg:col-span-8">
          <div className="mb-5">
            {sectionHeading("Flujo de Caja Histórico", "Comparativa de montos esperados vs. recaudados (Últimos 6 meses)", 200)}
          </div>

          {loading ? (
            <Skeleton variant="rounded" className="h-full w-full" />
          ) : (
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.cashflow_chart} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? "rgba(255,255,255,0.06)" : "#f1f5f9"} />
                  <XAxis dataKey="month" tick={chartFont} axisLine={false} tickLine={false} dy={8} />
                  <YAxis tick={chartFont} axisLine={false} tickLine={false} tickFormatter={formatCompactCLP} dx={-6} />
                  <Tooltip
                    cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "#f8fafc" }}
                    contentStyle={tooltipStyle}
                    formatter={(value: any) => [formatCLP(Number(value)), ""]}
                  />
                  <Legend wrapperStyle={{ ...chartFont, paddingTop: 15 }} iconType="circle" />
                  <Bar name="Esperado" dataKey="expected" fill={isDark ? "rgba(255,255,255,0.15)" : "#e2e8f0"} radius={[5, 5, 0, 0]} maxBarSize={38} />
                  <Bar name="Recaudado" dataKey="collected" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Occupancy Donut Chart */}
        <Card className="col-span-12 flex h-[420px] flex-col p-6 lg:col-span-4">
          <div className="mb-3">
            {sectionHeading("Tasa de Ocupación", "Distribución de inmuebles arrendados vs. disponibles", 150)}
          </div>

          {loading ? (
            <div className="flex flex-1 items-center justify-center">
              <Skeleton variant="circular" width={180} height={180} />
            </div>
          ) : (
            <div className="relative flex min-h-0 flex-1 items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.occupancy_chart}
                    innerRadius={68}
                    outerRadius={96}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {data.occupancy_chart.map((_entry: any, index: number) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={index === 0 ? "#2563eb" : (isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0")}
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={chartFont} iconType="circle" verticalAlign="bottom" />
                </PieChart>
              </ResponsiveContainer>

              {/* Donut Center Metric */}
              <div className="pointer-events-none absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 text-center">
                <p className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {data.kpis.occupancy_rate}%
                </p>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ocupado</p>
              </div>
            </div>
          )}
        </Card>

        {/* Payment Status Bar Chart */}
        <Card className="col-span-12 flex flex-col p-6">
          <div className="mb-4">
            {sectionHeading("Estado de Cobranza del Mes", "Desglose de cuotas pagadas, pendientes dentro de plazo y vencidas", 220)}
          </div>

          {loading ? (
            <Skeleton variant="rounded" height={160} className="w-full" />
          ) : (
            <div className="h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart layout="vertical" data={data.payment_status_chart} margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? "rgba(255,255,255,0.06)" : "#f1f5f9"} />
                  <XAxis type="number" tick={chartFont} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" tick={{ ...chartFont, fontWeight: 600 }} axisLine={false} tickLine={false} width={100} />
                  <Tooltip
                    cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "#f8fafc" }}
                    contentStyle={tooltipStyle}
                    formatter={(val: any) => [`${val} cuotas`, "Cantidad"]}
                  />
                  <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={26}>
                    {data.payment_status_chart.map((entry: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || "#2563eb"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default DashboardV1;
