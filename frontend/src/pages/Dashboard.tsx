import React from "react";
import { useQuery } from "@tanstack/react-query";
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
import BusinessIcon from "@mui/icons-material/Business";
import PeopleIcon from "@mui/icons-material/People";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import PercentIcon from "@mui/icons-material/Percent";
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { api } from "../utils/api";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];

const Dashboard: React.FC = () => {
  const theme = useTheme();
  const { data, isLoading: loading, error } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const res = await api.get("api/dashboard-stats/");
      return res.data;
    },
  });

  const errorMessage = error ? "No se pudieron cargar las estadísticas. Por favor, intente más tarde." : null;

  const chartFont = {
    fontFamily: theme.typography.fontFamily,
    fontSize: 12,
  };

  if (errorMessage) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography variant="h4" gutterBottom fontWeight="800">Panel de Control</Typography>
        <Paper elevation={0} sx={{ p: 4, textAlign: 'center', bgcolor: 'error.50', borderRadius: 4, border: '1px solid', borderColor: 'error.100' }}>
          <Typography color="error.main" variant="h6">{errorMessage}</Typography>
        </Paper>
      </Container>
    );
  }

  const kpis = loading 
    ? Array(4).fill(null).map((_, i) => ({
        title: <Skeleton key={`skel-title-${i}`} width={100} />,
        value: <Skeleton key={`skel-val-${i}`} width={80} height={40} />,
        icon: <Skeleton key={`skel-icon-${i}`} variant="circular" width={48} height={48} />,
        color: theme.palette.action.disabled,
      }))
    : [
    {
      title: "Propiedades",
      value: data.kpis.total_properties,
      icon: <BusinessIcon sx={{ color: "#3b82f6", fontSize: 28 }} />,
      color: "#3b82f6",
    },
    {
      title: "Ocupación",
      value: `${data.kpis.occupancy_rate}%`,
      icon: <PercentIcon sx={{ color: "#10b981", fontSize: 28 }} />,
      color: "#10b981",
    },
    {
      title: "Arrendatarios",
      value: data.kpis.total_tenants,
      icon: <PeopleIcon sx={{ color: "#8b5cf6", fontSize: 28 }} />,
      color: "#8b5cf6",
    },
    {
      title: "Recaudación Mes",
      value: `$${data.kpis.total_collected.toLocaleString("es-CL")}`,
      icon: <AccountBalanceWalletIcon sx={{ color: "#f59e0b", fontSize: 28 }} />,
      color: "#f59e0b",
    },
  ];

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 2 } }}>
      {/* Header Section */}
      <Box 
        display="flex" 
        flexDirection={{ xs: 'column', sm: 'row' }} 
        justifyContent="space-between" 
        alignItems={{ xs: 'flex-start', sm: 'center' }} 
        sx={{ mb: 5, gap: 2 }}
      >
        <Typography variant="h4" fontWeight="800" sx={{ letterSpacing: '-0.02em', color: 'text.primary' }}>
            Panel de Control
        </Typography>
        {loading ? (
          <Skeleton variant="rounded" width={220} height={36} sx={{ borderRadius: 2 }} />
        ) : (
          (data?.kpis.uf_value || 0) > 0 && (
              <Chip 
                  icon={<TrendingUpIcon />} 
                  label={`UF Hoy: $${data?.kpis.uf_value.toLocaleString("es-CL")}`} 
                  sx={{ 
                    fontWeight: 700, 
                    fontSize: '0.9rem',
                    py: 2.5,
                    px: 1,
                    borderRadius: 3,
                    bgcolor: 'primary.50',
                    color: 'primary.700',
                    border: '1px solid',
                    borderColor: 'primary.100'
                  }}
              />
          )
        )}
      </Box>

      {/* KPI Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {kpis.map((kpi, index) => (
          <Grid size={{ xs: 12, sm: 6, md: 3 }} key={index}>
            <Card 
              elevation={0} 
              sx={{ 
                borderRadius: 4, 
                boxShadow: '0 4px 24px rgba(0,0,0,0.04)', 
                height: '100%',
                transition: 'transform 0.2s, box-shadow 0.2s',
                '&:hover': {
                  transform: 'translateY(-4px)',
                  boxShadow: '0 12px 32px rgba(0,0,0,0.08)'
                }
              }}
            >
              <CardContent sx={{ p: 3, '&:last-child': { pb: 3 } }}>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography color="text.secondary" variant="subtitle2" sx={{ mb: 1, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: '0.75rem' }}>
                      {kpi.title}
                    </Typography>
                    <Typography variant="h4" fontWeight="800" color="text.primary" sx={{ letterSpacing: '-0.02em' }}>
                      {kpi.value}
                    </Typography>
                  </Box>
                  <Box 
                    sx={{ 
                      p: 1.5, 
                      borderRadius: 3, 
                      bgcolor: loading ? 'transparent' : `${kpi.color}15`, 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center' 
                    }}
                  >
                    {kpi.icon}
                  </Box>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={3}>
        {/* Cashflow Chart */}
        <Grid size={{ xs: 12, md: 8 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 4, 
              borderRadius: 4, 
              height: 440, 
              boxShadow: '0 4px 24px rgba(0,0,0,0.04)', 
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Typography variant="h6" fontWeight="700" sx={{ mb: 3 }}>
              {loading ? <Skeleton width={200} /> : "Flujo de Caja (Últimos 6 meses)"}
            </Typography>
            {loading ? (
              <Skeleton variant="rectangular" width="100%" height="100%" sx={{ borderRadius: 2 }} />
            ) : (
              <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.cashflow_chart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                    <XAxis dataKey="month" tick={chartFont} axisLine={false} tickLine={false} dy={10} />
                    <YAxis tick={chartFont} axisLine={false} tickLine={false} dx={-10} />
                    <Tooltip 
                      cursor={{fill: '#f5f5f5'}}
                      contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}
                      formatter={(value: any) => [`$${value.toLocaleString("es-CL")}`, "Monto"]}
                    />
                    <Legend wrapperStyle={{ ...chartFont, paddingTop: 20 }} iconType="circle" />
                    <Bar name="Esperado" dataKey="expected" fill="#e2e8f0" radius={[4, 4, 0, 0]} maxBarSize={40} />
                    <Bar name="Recaudado" dataKey="collected" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            )}
          </Paper>
        </Grid>

        {/* Occupancy Pie Chart */}
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 4, 
              borderRadius: 4, 
              height: 440, 
              boxShadow: '0 4px 24px rgba(0,0,0,0.04)', 
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Typography variant="h6" fontWeight="700" sx={{ mb: 3 }}>
              {loading ? <Skeleton width={150} /> : "Estado de Ocupación"}
            </Typography>
            {loading ? (
              <Box display="flex" justifyContent="center" alignItems="center" flexGrow={1}>
                <Skeleton variant="circular" width={180} height={180} />
              </Box>
            ) : (
              <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.occupancy_chart}
                      innerRadius={70}
                      outerRadius={100}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                    >
                      {data.occupancy_chart.map((_entry: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}
                    />
                    <Legend wrapperStyle={chartFont} iconType="circle" />
                  </PieChart>
                </ResponsiveContainer>
              </Box>
            )}
          </Paper>
        </Grid>

        {/* Payment Status Chart */}
        <Grid size={{ xs: 12 }}>
          <Paper 
            elevation={0} 
            sx={{ 
              p: 4, 
              borderRadius: 4, 
              height: 400, 
              boxShadow: '0 4px 24px rgba(0,0,0,0.04)', 
              display: 'flex', 
              flexDirection: 'column' 
            }}
          >
            <Typography variant="h6" fontWeight="700" sx={{ mb: 3 }}>
              {loading ? <Skeleton width={250} /> : "Estado de Pagos del Mes"}
            </Typography>
            {loading ? (
              <Skeleton variant="rectangular" width="100%" height="100%" sx={{ borderRadius: 2 }} />
            ) : (
              <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={data.payment_status_chart} margin={{ top: 0, right: 30, left: 20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
                    <XAxis type="number" tick={chartFont} axisLine={false} tickLine={false} />
                    <YAxis dataKey="name" type="category" tick={{...chartFont, fontWeight: 600}} axisLine={false} tickLine={false} width={100} />
                    <Tooltip 
                      cursor={{fill: '#f5f5f5'}}
                      contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}
                    />
                    <Bar dataKey="value" fill="#8b5cf6" radius={[0, 4, 4, 0]} barSize={32} />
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
