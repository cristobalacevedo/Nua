import React, { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ApartmentRoundedIcon from "@mui/icons-material/ApartmentRounded";
import GroupRoundedIcon from "@mui/icons-material/GroupRounded";
import AccountBalanceWalletRoundedIcon from "@mui/icons-material/AccountBalanceWalletRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import { useUIStore } from "../store/useUIStore";
import { useAuthStore } from "../store/useAuthStore";
import { api } from "../utils/api";
import { monthShortFromPeriod } from "../utils/dates";

const formatCLP = (val: number) => `$${(val || 0).toLocaleString("es-CL")}`;
const formatCompactCLP = (val: number) => {
  if (val >= 1000000) return `$${(val / 1000000).toFixed(1)}M`;
  if (val >= 1000) return `$${(val / 1000).toFixed(0)}K`;
  return `$${val}`;
};

interface RentalItem {
  id: number;
  tenant_detail?: {
    id: number;
    full_name: string;
    rut: string;
  };
  property_detail?: {
    id: number;
    street_name: string;
    num1: string;
    town_name: string;
  };
  price_clp: number;
  start_date: string;
  active: boolean;
}

const Dashboard: React.FC = () => {
  // Query 1: Dashboard Stats
  const { data: stats, isLoading: loadingStats, error: statsError } = useQuery({
    queryKey: ["dashboard-stats-v2"],
    queryFn: async () => {
      const res = await api.get("api/dashboard-stats/");
      return res.data;
    },
  });

  // Query 2: Recent Rentals for the Bento Activity Table
  const { data: rentalsData } = useQuery({
    queryKey: ["recent-rentals-dashboard"],
    queryFn: async () => {
      const res = await api.get("api/rentals/");
      // Handle either paginated response (res.data.results) or flat array (res.data)
      const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
      return list.slice(0, 5) as RentalItem[];
    },
  });

  // Copilot IA Simulator Modal State
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [income, setIncome] = useState("1850000");
  const [rentAmount, setRentAmount] = useState("480000");
  const [commercialHistory, setCommercialHistory] = useState("clean");
  const [simResult, setSimResult] = useState<{
    score: number;
    ratio: number;
    risk: "Bajo" | "Medio" | "Alto";
    recommended: boolean;
  } | null>(null);

  // Notice / Collection Reminder Banner State (controlled via Settings / useUIStore)
  const showCollectionAlert = useUIStore((state) => state.showCollectionAlert);

  // Clear legacy sessionStorage if user had clicked "Ocultar" previously
  useEffect(() => {
    sessionStorage.removeItem("hide_cobranza_alert");
  }, []);

  // Keyboard shortcut Ctrl+K to open Copilot
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCopilotOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const runSimulation = () => {
    const inc = parseFloat(income.replace(/\D/g, "")) || 1;
    const rnt = parseFloat(rentAmount.replace(/\D/g, "")) || 0;
    const ratio = Math.round((rnt / inc) * 100);

    let baseScore = 900;
    if (ratio > 40) baseScore -= 200;
    else if (ratio > 30) baseScore -= 90;
    else baseScore -= 30;

    if (commercialHistory === "minor") baseScore -= 80;
    if (commercialHistory === "active_debt") baseScore -= 260;

    const risk: "Bajo" | "Medio" | "Alto" =
      baseScore >= 750 ? "Bajo" : baseScore >= 600 ? "Medio" : "Alto";

    setSimResult({
      score: Math.max(300, Math.min(900, baseScore)),
      ratio,
      risk,
      recommended: baseScore >= 680,
    });
  };

  if (statsError) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-center space-y-3">
          <p className="text-red-600 dark:text-red-400 font-semibold text-sm">
            No se pudieron sincronizar las estadísticas. Por favor, verifica tu sesión o la conexión con el servidor.
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => {
                useAuthStore.getState().logout();
                window.location.href = "/login";
              }}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              Cerrar Sesión e Iniciar Nuevamente
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        </div>
      </div>
    );
  }

  const kpis = loadingStats
    ? [
        { title: "Total Propiedades", value: "—", sub: "Cargando cartera...", icon: <ApartmentRoundedIcon fontSize="small" />, color: "text-blue-500", bg: "bg-blue-500/10", badge: "..." },
        { title: "Tasa de Ocupación", value: "—", sub: "Calculando...", icon: <TrendingUpRoundedIcon fontSize="small" />, color: "text-emerald-500", bg: "bg-emerald-500/10", badge: "..." },
        { title: "Arrendatarios", value: "—", sub: "Verificando...", icon: <GroupRoundedIcon fontSize="small" />, color: "text-purple-500", bg: "bg-purple-500/10", badge: "..." },
        { title: "Recaudación Mes", value: "—", sub: "Sumando cobranzas...", icon: <AccountBalanceWalletRoundedIcon fontSize="small" />, color: "text-amber-500", bg: "bg-amber-500/10", badge: "..." },
      ]
    : [
        {
          title: "Total Propiedades",
          value: stats.kpis.total_properties,
          sub: `${stats.occupancy_chart?.[0]?.value || 0} Arrendadas • ${stats.occupancy_chart?.[1]?.value || 0} Disponibles`,
          icon: <ApartmentRoundedIcon fontSize="small" />,
          color: "text-blue-500",
          bg: "bg-blue-500/10",
          badge: "En cartera",
          badgeStyle: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
        },
        {
          title: "Tasa de Ocupación",
          value: `${stats.kpis.occupancy_rate}%`,
          sub: stats.kpis.occupancy_rate >= 80 ? "Capacidad óptima superada" : "Meta operativa: 80%",
          icon: <TrendingUpRoundedIcon fontSize="small" />,
          color: "text-emerald-500",
          bg: "bg-emerald-500/10",
          badge: stats.kpis.occupancy_rate >= 80 ? "▲ Óptimo" : "Mejorable",
          badgeStyle: stats.kpis.occupancy_rate >= 80
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            : "bg-amber-500/10 text-amber-600 dark:text-amber-400",
        },
        {
          title: "Arrendatarios Activos",
          value: stats.kpis.total_tenants,
          sub: "100% verificados con RUT",
          icon: <GroupRoundedIcon fontSize="small" />,
          color: "text-purple-500",
          bg: "bg-purple-500/10",
          badge: "Vigentes",
          badgeStyle: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
        },
        {
          title: "Recaudación del Mes",
          value: stats.kpis.total_collected === 0 ? "$0 CLP" : formatCompactCLP(stats.kpis.total_collected),
          sub: `Esperado: ${formatCLP(stats.kpis.total_expected)} CLP`,
          icon: <AccountBalanceWalletRoundedIcon fontSize="small" />,
          color: "text-amber-500",
          bg: "bg-amber-500/10",
          badge: `${stats.kpis.monthly_collection_rate ?? 0}%`,
          badgeStyle:
            (stats.kpis.monthly_collection_rate || 0) >= 80
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : (stats.kpis.monthly_collection_rate || 0) >= 50
              ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
              : "bg-amber-500/10 text-amber-600 dark:text-amber-400",
        },
      ];

  // El backend ya entrega el mes abreviado en español ("Ago"); el periodo AAAA-MM es el respaldo.
  const cashflowFormatted = (stats?.cashflow_chart || []).map((item: any, idx: number, arr: any[]) => ({
    ...item,
    monthLabel: `${item.month || monthShortFromPeriod(item.period)}${idx === arr.length - 1 ? " (Act.)" : ""}`
  }));

  // Estado de las cuotas que vencen este mes: cantidad y monto de cada grupo.
  const statusEntry = (name: string) => stats?.payment_status_chart?.find((p: any) => p.name === name);
  const paidCount = statusEntry("Pagados")?.value || 0;
  const pendingCount = statusEntry("Pendientes")?.value || 0;
  const overdueCount = statusEntry("Vencidos")?.value || 0;
  const paidAmount = statusEntry("Pagados")?.amount || 0;
  const pendingAmount = statusEntry("Pendientes")?.amount || 0;
  const overdueAmount = statusEntry("Vencidos")?.amount || 0;
  // Porcentajes por MONTO, igual que la tasa de cobranza de la tarjeta "Recaudación del Mes"
  // (antes se calculaban por cantidad de cuotas y daban otra cifra de "cumplimiento").
  const totalAmount = paidAmount + pendingAmount + overdueAmount;
  const paidPct = totalAmount ? Math.round((paidAmount / totalAmount) * 1000) / 10 : 0;
  const pendingPct = totalAmount ? Math.round((pendingAmount / totalAmount) * 1000) / 10 : 0;
  // Sin cuotas en el mes la barra queda vacía (antes mostraba 100 % vencidas).
  const overduePct = totalAmount ? Math.max(0, Math.round((100 - paidPct - pendingPct) * 10) / 10) : 0;

  // Fecha y zona horaria con que el backend calculó los datos (las del usuario).
  const statsDate = stats?.today ? stats.today.split("-").reverse().join("-") : null;

  // Collection reminder notice values
  const alertData = stats?.collection_alert;
  const isWarning = alertData?.type === "warning";
  const icon = isWarning ? "⚠️" : alertData?.type === "success" ? "✅" : "📅";

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-6 font-sans">
      
      {/* ================= PAGE HEADER & QUICK ACTIONS ================= */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Panel de Control
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 uppercase tracking-wider">
              Bento UI
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Supervisión operativa de inmuebles, contratos y flujo de caja en tiempo real.
            {statsDate && (
              <span className="ml-1" title="Cámbiala en Configuración > Preferencias">
                Datos al {statsDate} · zona horaria {stats?.timezone}.
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Copilot Trigger */}
          <button
            onClick={() => setIsCopilotOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white shadow-lg shadow-purple-500/25 transition-all cursor-pointer"
          >
            <AutoAwesomeRoundedIcon sx={{ fontSize: 16 }} />
            <span>Simular Scoring IA</span>
          </button>

          <Link
            to="/dashboard/propiedades/nuevo"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all no-underline"
          >
            <AddRoundedIcon sx={{ fontSize: 16 }} />
            <span>Nueva Propiedad</span>
          </Link>

          <Link
            to="/dashboard/arriendos/nuevo"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/25 transition-all no-underline"
          >
            <AddRoundedIcon sx={{ fontSize: 16 }} />
            <span>Nuevo Arriendo</span>
          </Link>
        </div>
      </div>

      {/* ================= AVISO / RECORDATORIO DE COBRANZA ================= */}
      {showCollectionAlert && alertData && (
        <div
          className={`rounded-2xl p-3.5 px-4 border shadow-sm flex items-center justify-between gap-4 text-xs transition-all animate-in fade-in slide-in-from-top-2 duration-150 ${
            isWarning
              ? "bg-gradient-to-r from-amber-100/90 via-amber-50 to-amber-100/70 dark:from-amber-950/40 dark:via-amber-900/20 dark:to-amber-950/40 border-amber-300/80 dark:border-amber-700/60 text-amber-950 dark:text-amber-200"
              : "bg-gradient-to-r from-blue-50/90 via-slate-50 to-blue-50/70 dark:from-blue-950/30 dark:via-slate-900/40 dark:to-blue-950/30 border-blue-200/80 dark:border-blue-800/60 text-slate-800 dark:text-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base shrink-0">{icon}</span>
            <div className="leading-relaxed">
              <strong className={`font-bold ${isWarning ? "text-amber-900 dark:text-amber-300" : "text-blue-900 dark:text-blue-300"}`}>
                {alertData.title}:
              </strong>{" "}
              <span>{alertData.message}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/dashboard/arriendos"
              className={`font-semibold underline no-underline ${
                isWarning
                  ? "text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-white decoration-amber-400"
                  : "text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-200 decoration-blue-400"
              }`}
            >
              Ver arriendos &rarr;
            </Link>
            <Link
              to="/dashboard/configuracion"
              className={`p-1 rounded-md transition-colors ${
                isWarning
                  ? "text-amber-700/80 hover:text-amber-950 dark:text-amber-400/80 dark:hover:text-white hover:bg-amber-200/50 dark:hover:bg-amber-800/30"
                  : "text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/50"
              }`}
              title="Configurar visibilidad de avisos"
            >
              <SettingsRoundedIcon sx={{ fontSize: 16 }} />
            </Link>
          </div>
        </div>
      )}

      {/* ================= BENTO GRID ================= */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
        
        {/* 4 KPI METRIC CARDS (lg:col-span-3 each) */}
        {kpis.map((kpi, idx) => (
          <div
            key={idx}
            className="lg:col-span-3 rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between group"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {kpi.title}
              </span>
              <div
                className={`w-8 h-8 rounded-xl ${kpi.bg} ${kpi.color} flex items-center justify-center group-hover:scale-110 transition-transform`}
              >
                {kpi.icon}
              </div>
            </div>

            <div className="flex items-baseline gap-2.5 mb-1.5">
              <span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {kpi.value}
              </span>
              {kpi.badge && (
                <span className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full ${kpi.badgeStyle}`}>
                  {kpi.badge}
                </span>
              )}
            </div>

            <span className="text-[11px] text-slate-400 truncate">
              {kpi.sub}
            </span>
          </div>
        ))}

        {/* CASHFLOW SPLINE AREA CHART (lg:col-span-8) */}
        <div className="lg:col-span-8 rounded-2xl p-6 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Flujo de Caja Histórico
              </h3>
              <p className="text-xs text-slate-400">
                Comparativa semestral: Montos esperados en contratos vs. recaudados efectivos
              </p>
            </div>
            <Link
              to="/dashboard/arriendos"
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all no-underline flex items-center gap-1"
            >
              <FileDownloadOutlinedIcon sx={{ fontSize: 14 }} />
              <span>Ver Pagos</span>
            </Link>
          </div>

          {/* Recharts Area Chart */}
          <div className="w-full relative my-2" style={{ height: 224, minHeight: 224 }}>
            {loadingStats ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Cargando serie temporal...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={224}>
                <AreaChart
                  data={cashflowFormatted}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="nuaAreaCollected" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="nuaAreaExpected" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#94a3b8" stopOpacity={0.2} />
                      <stop offset="100%" stopColor="#94a3b8" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="monthLabel"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#94a3b8" }}
                    dy={6}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#94a3b8" }}
                    tickFormatter={formatCompactCLP}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(15, 23, 42, 0.95)",
                      borderRadius: 12,
                      border: "1px solid rgba(255, 255, 255, 0.1)",
                      boxShadow: "0 10px 25px -5px rgba(0,0,0,0.4)",
                      fontSize: 12,
                      color: "#fff",
                    }}
                    formatter={(val: any) => [formatCLP(Number(val)), ""]}
                  />
                  <Area
                    type="monotone"
                    name="Esperado"
                    dataKey="expected"
                    stroke="#94a3b8"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    fill="url(#nuaAreaExpected)"
                  />
                  <Area
                    type="monotone"
                    name="Recaudado"
                    dataKey="collected"
                    stroke="#3b82f6"
                    strokeWidth={3}
                    fill="url(#nuaAreaCollected)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="flex items-center gap-6 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
              <span>Recaudado Efectivo ({formatCLP(stats?.kpis?.cash_received || 0)})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
              <span>Esperado Contratos ({formatCLP(stats?.kpis?.total_expected || 0)})</span>
            </div>
          </div>
        </div>

        {/* OCCUPANCY DONUT CHART (lg:col-span-4) */}
        <div className="lg:col-span-4 rounded-2xl p-6 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-sm flex flex-col justify-between">
          <div className="mb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tasa de Ocupación
            </h3>
            <p className="text-xs text-slate-400">
              {stats?.kpis?.total_properties || 0} unidades totales en cartera
            </p>
          </div>

          <div className="flex flex-col items-center justify-center relative my-3">
            <svg className="w-44 h-44 -rotate-90" viewBox="0 0 42 42">
              <circle
                cx="21"
                cy="21"
                r="15.91549430918954"
                fill="transparent"
                className="stroke-slate-100 dark:stroke-slate-800"
                strokeWidth="4.5"
              />
              <circle
                cx="21"
                cy="21"
                r="15.91549430918954"
                fill="transparent"
                stroke="#3b82f6"
                strokeWidth="4.5"
                strokeDasharray={`${stats?.kpis?.occupancy_rate || 0} ${Math.max(0, 100 - (stats?.kpis?.occupancy_rate || 0))}`}
                strokeDashoffset="0"
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                {stats?.kpis?.occupancy_rate || 0}%
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-1">
                Ocupado
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                Arrendadas
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {stats?.occupancy_chart?.[0]?.value || 0} inmuebles
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                Disponibles
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {stats?.occupancy_chart?.[1]?.value || 0} inmuebles
              </span>
            </div>
          </div>
        </div>

        {/* PAYMENT BREAKDOWN CONTINUOUS MINIMAL BAR (lg:col-span-12) */}
        <div className="lg:col-span-12 rounded-2xl p-6 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Estado de Cobranza del Mes
              </h3>
              <p className="text-xs text-slate-400">
                {paidCount + pendingCount + overdueCount} cuotas facturadas este periodo
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
              {paidPct}% de cumplimiento
            </span>
          </div>

          {/* Minimal Continuous Bar */}
          <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 flex overflow-hidden gap-0.5 my-1">
            <div
              className="h-full bg-emerald-500 rounded-sm transition-all"
              style={{ width: `${paidPct}%` }}
              title={`${paidCount} cuotas pagadas (${paidPct}%)`}
            />
            <div
              className="h-full bg-amber-500 rounded-sm transition-all"
              style={{ width: `${pendingPct}%` }}
              title={`${pendingCount} cuotas pendientes (${pendingPct}%)`}
            />
            <div
              className="h-full bg-rose-500 rounded-sm transition-all"
              style={{ width: `${overduePct}%` }}
              title={`${overdueCount} cuotas vencidas (${overduePct}%)`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span><strong>{paidCount} Pagadas</strong> ({formatCLP(paidAmount)})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              <span><strong>{pendingCount} Pendientes</strong> ({formatCLP(pendingAmount)})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              <span><strong>{overdueCount} Vencidas</strong> ({formatCLP(overdueAmount)})</span>
            </div>
          </div>
        </div>

        {/* RECENT CONTRACTS / ACTIVITY TABLE (lg:col-span-12) */}
        <div className="lg:col-span-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Contratos y Arriendos Activos
              </h3>
              <p className="text-xs text-slate-400">
                Últimos contratos sincronizados con el directorio inmobiliario
              </p>
            </div>
            <Link
              to="/dashboard/arriendos"
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all no-underline"
            >
              Ver todos
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-5">Contrato</th>
                  <th className="py-3 px-5">Inmueble</th>
                  <th className="py-3 px-5">Arrendatario</th>
                  <th className="py-3 px-5">Canon Mensual</th>
                  <th className="py-3 px-5">Fecha Inicio</th>
                  <th className="py-3 px-5">Estado</th>
                  <th className="py-3 px-5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rentalsData && rentalsData.length > 0 ? (
                  rentalsData.map((rental) => (
                    <tr
                      key={rental.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-5 font-bold text-slate-900 dark:text-white">
                        #CON-{rental.id}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                        {rental.property_detail
                          ? `${rental.property_detail.street_name} ${rental.property_detail.num1 || ""}, ${rental.property_detail.town_name || ""}`
                          : "Propiedad asignada"}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                        {rental.tenant_detail?.full_name || "Arrendatario"}
                      </td>
                      <td className="py-3.5 px-5 font-semibold text-slate-900 dark:text-white">
                        {formatCLP(rental.price_clp)}
                      </td>
                      <td className="py-3.5 px-5 text-slate-400">
                        {rental.start_date || "—"}
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            rental.active
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              rental.active ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          {rental.active ? "Vigente" : "Inactivo"}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <Link
                          to={`/dashboard/arriendos/${rental.id}/pagos`}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 no-underline inline-block"
                        >
                          Pagos
                        </Link>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400 text-xs">
                      No hay contratos recientes registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* ================= COPILOT IA SCORING MODAL ================= */}
      {isCopilotOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-md z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCopilotOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Gradient Header */}
            <div className="p-5 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-pink-500/10 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white text-base shadow-md shadow-purple-500/25">
                  <AutoAwesomeRoundedIcon sx={{ fontSize: 18 }} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Simulador Scoring Crediticio IA
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Modelo predictivo de evaluación de solvencia para arriendos
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCopilotOpen(false)}
                className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <CloseRoundedIcon sx={{ fontSize: 16 }} />
              </button>
            </div>

            {/* Inputs Form */}
            <div className="p-6 flex flex-col gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Renta Líquida Declarada ($ CLP)
                </label>
                <input
                  type="text"
                  value={income}
                  onChange={(e) => setIncome(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="ej. 1850000"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Canon de Arriendo Solicitado ($ CLP)
                </label>
                <input
                  type="text"
                  value={rentAmount}
                  onChange={(e) => setRentAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="ej. 480000"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Historial Comercial / DICOM
                </label>
                <select
                  value={commercialHistory}
                  onChange={(e) => setCommercialHistory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="clean">Sin morosidades vigentes (Calificación AAA)</option>
                  <option value="minor">1 morosidad menor aclarada</option>
                  <option value="active_debt">Morosidad o protesto bancario activo</option>
                </select>
              </div>

              {/* Simulation Result */}
              {simResult && (
                <div
                  className={`p-4 rounded-xl border animate-in fade-in duration-150 ${
                    simResult.recommended
                      ? "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-300"
                      : "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-900 dark:text-rose-300"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold">Score Calculado: {simResult.score} / 900</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        simResult.recommended
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      Riesgo {simResult.risk}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-90 leading-relaxed mt-1">
                    El postulante compromete el <strong>{simResult.ratio}%</strong> de sus ingresos en este arriendo (máximo sugerido: 30%).{" "}
                    {simResult.recommended
                      ? "Evaluación favorable: Se recomienda proceder a la firma con 1 mes de garantía."
                      : "Evaluación desfavorable: Se sugiere solicitar un codeudor solidario o aval calificado."}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 mt-2">
                <button
                  onClick={() => setIsCopilotOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  onClick={runSimulation}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-semibold shadow-md shadow-purple-500/25 cursor-pointer flex items-center gap-1.5"
                >
                  <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
                  <span>Ejecutar Simulación</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default Dashboard;
