import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Box,
  Typography,
  Grid,
  Paper,
  Card,
  CardContent,
  useTheme,
  Chip,
  Skeleton,
  Container,
  Button,
  Stack,
  Divider,
} from "@mui/material";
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
import ApartmentRoundedIcon from "@mui/icons-material/ApartmentRounded";
import GroupRoundedIcon from "@mui/icons-material/GroupRounded";
import AccountBalanceWalletRoundedIcon from "@mui/icons-material/AccountBalanceWalletRounded";
import PercentRoundedIcon from "@mui/icons-material/PercentRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import PsychologyRoundedIcon from "@mui/icons-material/PsychologyRounded";
import ArrowOutwardRoundedIcon from "@mui/icons-material/ArrowOutwardRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { api } from "../utils/api";

const OCCUPANCY_COLORS = ["#2563eb", "#e2e8f0"];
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

const Dashboard: React.FC = () => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  const { data, isLoading: loading, error } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const res = await api.get("api/dashboard-stats/");
      return res.data;
    },
  });

  const chartFont = {
    fontFamily: theme.typography.fontFamily,
    fontSize: 12,
    fill: theme.palette.text.secondary,
  };

  if (error) {
    return (
      <Container maxWidth="xl" sx={{ py: 4 }}>
        <Paper 
          elevation={0} 
          sx={{ 
            p: 4, 
            textAlign: 'center', 
            bgcolor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2', 
            borderRadius: 3, 
            border: '1px solid', 
            borderColor: 'error.main' 
          }}
        >
          <Typography color="error.main" variant="h6" fontWeight="600">
            No se pudieron cargar las estadísticas. Por favor, verifica la conexión.
          </Typography>
        </Paper>
      </Container>
    );
  }

  const kpis = loading 
    ? Array(4).fill(null).map((_, i) => ({
        title: <Skeleton key={`skel-title-${i}`} width={100} />,
        value: <Skeleton key={`skel-val-${i}`} width={80} height={36} />,
        tag: <Skeleton key={`skel-tag-${i}`} width={60} height={20} />,
        icon: <Skeleton key={`skel-icon-${i}`} variant="rounded" width={42} height={42} />,
        color: theme.palette.action.disabled,
      }))
    : [
    {
      title: "Total Propiedades",
      value: data.kpis.total_properties,
      tag: "En cartera",
      tagColor: "default",
      icon: <ApartmentRoundedIcon sx={{ color: "#2563eb", fontSize: 24 }} />,
      color: "#2563eb",
      bgColor: isDark ? "rgba(37, 99, 235, 0.15)" : "rgba(37, 99, 235, 0.08)",
    },
    {
      title: "Tasa de Ocupación",
      value: `${data.kpis.occupancy_rate}%`,
      tag: data.kpis.occupancy_rate >= 80 ? "Óptimo" : "Mejorable",
      tagColor: data.kpis.occupancy_rate >= 80 ? "success" : "warning",
      icon: <PercentRoundedIcon sx={{ color: "#10b981", fontSize: 24 }} />,
      color: "#10b981",
      bgColor: isDark ? "rgba(16, 185, 129, 0.15)" : "rgba(16, 185, 129, 0.08)",
    },
    {
      title: "Arrendatarios Activos",
      value: data.kpis.total_tenants,
      tag: "Vigentes",
      tagColor: "default",
      icon: <GroupRoundedIcon sx={{ color: "#8b5cf6", fontSize: 24 }} />,
      color: "#8b5cf6",
      bgColor: isDark ? "rgba(139, 92, 246, 0.15)" : "rgba(139, 92, 246, 0.08)",
    },
    {
      title: "Recaudación del Mes",
      value: formatCLP(data.kpis.total_collected),
      tag: `${data.kpis.monthly_collection_rate || 100}% Cobrado`,
      tagColor: "success",
      icon: <AccountBalanceWalletRoundedIcon sx={{ color: "#f59e0b", fontSize: 24 }} />,
      color: "#f59e0b",
      bgColor: isDark ? "rgba(245, 158, 11, 0.15)" : "rgba(245, 158, 11, 0.08)",
    },
  ];

  return (
    <Container maxWidth="xl" sx={{ p: 0 }}>
      {/* Header Section with Quick Actions */}
      <Box 
        display="flex" 
        flexDirection={{ xs: 'column', md: 'row' }} 
        justifyContent="space-between" 
        alignItems={{ xs: 'flex-start', md: 'center' }} 
        sx={{ mb: 4, gap: 2 }}
      >
        <Box>
          <Typography variant="h4" fontWeight="800" sx={{ letterSpacing: '-0.03em', color: 'text.primary', mb: 0.5 }}>
            Panel de Control
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Métricas operativas de inmuebles, contratos y recaudación en tiempo real.
          </Typography>
        </Box>

        {/* Quick Action Buttons */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
          <Button
            component={Link}
            to="/dashboard/scoring-ia"
            variant="outlined"
            size="medium"
            startIcon={<PsychologyRoundedIcon />}
            sx={{
              borderColor: 'divider',
              color: 'text.primary',
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc' }
            }}
          >
            Simular Scoring IA
          </Button>

          <Button
            component={Link}
            to="/dashboard/propiedades/nuevo"
            variant="outlined"
            size="medium"
            startIcon={<AddRoundedIcon />}
            sx={{
              borderColor: 'divider',
              color: 'text.primary',
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc' }
            }}
          >
            Nueva Propiedad
          </Button>

          <Button
            component={Link}
            to="/dashboard/arriendos/nuevo"
            variant="contained"
            size="medium"
            startIcon={<AddRoundedIcon />}
            sx={{
              bgcolor: 'primary.main',
              fontWeight: 700,
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
              '&:hover': { bgcolor: 'primary.dark' }
            }}
          >
            Nuevo Arriendo
          </Button>
        </Stack>
      </Box>

      {/* KPI Cards */}
      <Grid container spacing={2.5} sx={{ mb: 4 }}>
        {kpis.map((kpi, index) => (
          <Grid size={{ xs: 12, sm: 6, md: 3 }} key={index}>
            <Card 
              elevation={0}
              sx={{ 
                p: 2.5,
                borderRadius: 3, 
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                transition: 'all 0.2s ease-in-out',
                '&:hover': {
                  borderColor: 'primary.main',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.06)'
                }
              }}
            >
              <Box display="flex" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
                <Box 
                  sx={{ 
                    width: 44, 
                    height: 44, 
                    borderRadius: 2.5, 
                    bgcolor: kpi.bgColor, 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center' 
                  }}
                >
                  {kpi.icon}
                </Box>
                {kpi.tag && (
                  <Chip 
                    label={kpi.tag} 
                    size="small" 
                    color={kpi.tagColor as any} 
                    variant="outlined"
                    sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600, borderRadius: 1.5 }}
                  />
                )}
              </Box>

              <Typography color="text.secondary" variant="caption" sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', mb: 0.5 }}>
                {kpi.title}
              </Typography>
              <Typography variant="h5" fontWeight="800" sx={{ letterSpacing: '-0.02em', color: 'text.primary' }}>
                {kpi.value}
              </Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Charts Grid */}
      <Grid container spacing={2.5}>
        {/* Cashflow Chart (6 months) */}
        <Grid size={{ xs: 12, lg: 8 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 3, 
              borderRadius: 3, 
              height: 420, 
              border: '1px solid',
              borderColor: 'divider',
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Box display="flex" justifyContent="space-between" alignItems="center" sx={{ mb: 2.5 }}>
              <Box>
                <Typography variant="subtitle1" fontWeight="700">
                  {loading ? <Skeleton width={200} /> : "Flujo de Caja Histórico"}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Comparativa de montos esperados vs. recaudados (Últimos 6 meses)
                </Typography>
              </Box>
            </Box>

            {loading ? (
              <Skeleton variant="rounded" width="100%" height="100%" sx={{ borderRadius: 2 }} />
            ) : (
              <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.cashflow_chart} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? "rgba(255,255,255,0.06)" : "#f1f5f9"} />
                    <XAxis dataKey="month" tick={chartFont} axisLine={false} tickLine={false} dy={8} />
                    <YAxis tick={chartFont} axisLine={false} tickLine={false} tickFormatter={formatCompactCLP} dx={-6} />
                    <Tooltip 
                      cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "#f8fafc" }}
                      contentStyle={{ 
                        borderRadius: 10, 
                        border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"}`, 
                        backgroundColor: isDark ? "#0f172a" : "#ffffff",
                        boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)'
                      }}
                      formatter={(value: any) => [formatCLP(Number(value)), ""]}
                    />
                    <Legend wrapperStyle={{ ...chartFont, paddingTop: 15 }} iconType="circle" />
                    <Bar name="Esperado" dataKey="expected" fill={isDark ? "rgba(255,255,255,0.15)" : "#e2e8f0"} radius={[5, 5, 0, 0]} maxBarSize={38} />
                    <Bar name="Recaudado" dataKey="collected" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            )}
          </Paper>
        </Grid>

        {/* Occupancy Donut Chart */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 3, 
              borderRadius: 3, 
              height: 420, 
              border: '1px solid',
              borderColor: 'divider',
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Box sx={{ mb: 1.5 }}>
              <Typography variant="subtitle1" fontWeight="700">
                {loading ? <Skeleton width={150} /> : "Tasa de Ocupación"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Distribución de inmuebles arrendados vs. disponibles
              </Typography>
            </Box>

            {loading ? (
              <Box display="flex" justifyContent="center" alignItems="center" flexGrow={1}>
                <Skeleton variant="circular" width={180} height={180} />
              </Box>
            ) : (
              <Box sx={{ flexGrow: 1, minHeight: 0, position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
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
                    <Tooltip 
                      contentStyle={{ 
                        borderRadius: 10, 
                        border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"}`, 
                        backgroundColor: isDark ? "#0f172a" : "#ffffff",
                        boxShadow: '0 8px 20px rgba(0,0,0,0.1)' 
                      }}
                    />
                    <Legend wrapperStyle={chartFont} iconType="circle" verticalAlign="bottom" />
                  </PieChart>
                </ResponsiveContainer>

                {/* Donut Center Metric */}
                <Box 
                  sx={{ 
                    position: 'absolute', 
                    top: '46%', 
                    left: '50%', 
                    transform: 'translate(-50%, -50%)', 
                    textAlign: 'center',
                    pointerEvents: 'none'
                  }}
                >
                  <Typography variant="h5" fontWeight="800" sx={{ letterSpacing: '-0.02em', color: 'text.primary' }}>
                    {data.kpis.occupancy_rate}%
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem', fontWeight: 600 }}>
                    Ocupado
                  </Typography>
                </Box>
              </Box>
            )}
          </Paper>
        </Grid>

        {/* Payment Status Bar Chart */}
        <Grid size={{ xs: 12 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 3, 
              borderRadius: 3, 
              border: '1px solid',
              borderColor: 'divider',
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Box sx={{ mb: 2 }}>
              <Typography variant="subtitle1" fontWeight="700">
                {loading ? <Skeleton width={220} /> : "Estado de Cobranza del Mes"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Desglose de cuotas pagadas, pendientes dentro de plazo y vencidas
              </Typography>
            </Box>

            {loading ? (
              <Skeleton variant="rounded" width="100%" height={160} sx={{ borderRadius: 2 }} />
            ) : (
              <Box sx={{ height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={data.payment_status_chart} margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? "rgba(255,255,255,0.06)" : "#f1f5f9"} />
                    <XAxis type="number" tick={chartFont} axisLine={false} tickLine={false} allowDecimals={false} />
                    <YAxis dataKey="name" type="category" tick={{ ...chartFont, fontWeight: 600 }} axisLine={false} tickLine={false} width={100} />
                    <Tooltip 
                      cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "#f8fafc" }}
                      contentStyle={{ 
                        borderRadius: 10, 
                        border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"}`, 
                        backgroundColor: isDark ? "#0f172a" : "#ffffff",
                        boxShadow: '0 8px 20px rgba(0,0,0,0.1)' 
                      }}
                      formatter={(val: any) => [`${val} cuotas`, "Cantidad"]}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={26}>
                      {data.payment_status_chart.map((entry: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || "#2563eb"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            )}
          </Paper>
        </Grid>
      </Grid>
    </Container>
  );
};

export default Dashboard;
