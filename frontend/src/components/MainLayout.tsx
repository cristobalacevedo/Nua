import React, { useState, useEffect } from "react";
import { 
  Box, 
  Drawer, 
  List, 
  ListItem, 
  ListItemButton, 
  ListItemIcon, 
  ListItemText, 
  AppBar, 
  Toolbar, 
  Typography, 
  IconButton, 
  Divider, 
  Badge, 
  Menu, 
  MenuItem, 
  Tooltip, 
  Chip,
  Avatar
} from "@mui/material";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import AddHomeWorkRoundedIcon from '@mui/icons-material/AddHomeWorkRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import BuildCircleRoundedIcon from '@mui/icons-material/BuildCircleRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import PsychologyRoundedIcon from '@mui/icons-material/PsychologyRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import DomainAddRoundedIcon from '@mui/icons-material/DomainAddRounded';
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { useAppTheme } from "../theme/AppThemeProvider";
import { api } from "../utils/api";

const drawerWidth = 250;

interface NavItem {
  text: string;
  icon: React.ReactElement;
  path: string;
  badge?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "GENERAL",
    items: [
      { text: "Dashboard", icon: <DashboardRoundedIcon fontSize="small" />, path: "/dashboard" },
    ],
  },
  {
    title: "GESTIÓN",
    items: [
      { text: "Propiedades", icon: <ApartmentRoundedIcon fontSize="small" />, path: "/dashboard/propiedades/lista" },
      { text: "Nueva Propiedad", icon: <AddHomeWorkRoundedIcon fontSize="small" />, path: "/dashboard/propiedades/nuevo" },
      { text: "Arriendos", icon: <ReceiptLongRoundedIcon fontSize="small" />, path: "/dashboard/arriendos" },
      { text: "Gastos y Reparaciones", icon: <BuildCircleRoundedIcon fontSize="small" />, path: "/dashboard/gastos" },
    ],
  },
  {
    title: "DIRECTORIO",
    items: [
      { text: "Propietarios", icon: <BadgeRoundedIcon fontSize="small" />, path: "/dashboard/personas/propietarios" },
      { text: "Arrendatarios", icon: <GroupRoundedIcon fontSize="small" />, path: "/dashboard/personas/arrendatarios" },
    ],
  },
  {
    title: "INTELIGENCIA",
    items: [
      { text: "Scoring de Riesgo", icon: <PsychologyRoundedIcon fontSize="small" />, path: "/dashboard/scoring-ia", badge: "IA" },
    ],
  },
  {
    title: "SISTEMA",
    items: [
      { text: "Configuración", icon: <SettingsRoundedIcon fontSize="small" />, path: "/dashboard/configuracion" },
    ],
  },
];

const MainLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, toggleTheme } = useAppTheme();
  const logout = useAuthStore((state) => state.logout);
  const user = useAuthStore((state) => state.user);
  const { notifications, setNotifications, unreadCount } = useUIStore();
  
  // Notifications state
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const fetchNotifications = async () => {
    try {
      const res = await api.get("api/notifications/");
      setNotifications(res.data);
    } catch (err) {
      console.error("Error fetching notifications", err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, []);

  const handleNotificationClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleNotificationClose = () => {
    setAnchorEl(null);
  };

  const markAsRead = async (id: number, link?: string) => {
    try {
      await api.post(`api/notifications/${id}/mark_read/`);
      fetchNotifications();
      if (link) {
        navigate(link);
        handleNotificationClose();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const count = unreadCount();
  const userInitial = (user?.username?.[0] || "A").toUpperCase();

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      {/* Top Navbar */}
      <AppBar 
        position="fixed" 
        elevation={0}
        sx={{ 
          zIndex: (theme) => theme.zIndex.drawer + 1,
          borderRadius: 0,
        }}
      >
        <Toolbar sx={{ px: { xs: 2, sm: 3 }, height: 64, display: 'flex', justifyContent: 'space-between' }}>
          {/* Logo & Brand */}
          <Box display="flex" alignItems="center" gap={1.5}>
            <Box 
              sx={{ 
                width: 34, 
                height: 34, 
                borderRadius: 2, 
                bgcolor: 'primary.main', 
                color: 'white', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '1.1rem',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.3)'
              }}
            >
              N
            </Box>
            <Typography variant="h6" fontWeight="800" sx={{ letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 1 }}>
              NUA
              <Chip 
                label="PRO" 
                size="small" 
                sx={{ 
                  height: 20, 
                  fontSize: '0.65rem', 
                  fontWeight: 700, 
                  bgcolor: mode === 'light' ? 'rgba(37, 99, 235, 0.1)' : 'rgba(59, 130, 246, 0.2)',
                  color: 'primary.main',
                  borderRadius: 1
                }} 
              />
            </Typography>
          </Box>
          
          {/* Right Header Actions */}
          <Box display="flex" alignItems="center" gap={1}>
            <Tooltip title={mode === 'dark' ? "Modo Claro" : "Modo Oscuro"}>
              <IconButton 
                onClick={toggleTheme} 
                size="small"
                sx={{ 
                  p: 1, 
                  borderRadius: 2,
                  color: 'text.secondary',
                  border: '1px solid',
                  borderColor: 'divider',
                  '&:hover': { bgcolor: mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }
                }}
              >
                {mode === 'dark' ? <LightModeRoundedIcon fontSize="small" /> : <DarkModeRoundedIcon fontSize="small" />}
              </IconButton>
            </Tooltip>

            <Tooltip title="Notificaciones">
              <IconButton 
                onClick={handleNotificationClick} 
                size="small"
                sx={{ 
                  p: 1, 
                  borderRadius: 2,
                  color: 'text.secondary',
                  border: '1px solid',
                  borderColor: 'divider',
                  '&:hover': { bgcolor: mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }
                }}
              >
                <Badge badgeContent={count} color="error" variant={count > 0 ? "standard" : "dot"}>
                  <NotificationsNoneRoundedIcon fontSize="small" />
                </Badge>
              </IconButton>
            </Tooltip>

            {/* Notifications Menu */}
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleNotificationClose}
              PaperProps={{ 
                sx: { 
                  width: 360, 
                  maxHeight: 440,
                  borderRadius: 3,
                  boxShadow: '0 10px 40px -10px rgba(0,0,0,0.15)',
                  border: '1px solid',
                  borderColor: 'divider'
                } 
              }}
            >
              <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="subtitle2" fontWeight="700">Notificaciones</Typography>
                {count > 0 && <Chip label={`${count} nuevas`} size="small" color="primary" sx={{ height: 20, fontSize: '0.7rem' }} />}
              </Box>
              {notifications.length === 0 ? (
                <Box sx={{ p: 4, textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">No tienes notificaciones pendientes</Typography>
                </Box>
              ) : (
                notifications.map((n) => (
                  <MenuItem 
                    key={n.id} 
                    onClick={() => markAsRead(n.id, n.link)}
                    sx={{ 
                      whiteSpace: 'normal', 
                      py: 1.5,
                      px: 2,
                      bgcolor: n.is_read ? 'transparent' : (mode === 'light' ? 'rgba(37, 99, 235, 0.04)' : 'rgba(59, 130, 246, 0.08)'),
                      borderBottom: '1px solid',
                      borderColor: 'divider',
                      '&:hover': { bgcolor: mode === 'light' ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.04)' }
                    }}
                  >
                    <Box>
                      <Typography variant="body2" fontWeight={n.is_read ? 500 : 700}>{n.title}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{n.message}</Typography>
                      <Typography variant="caption" color="text.disabled" sx={{ fontSize: '0.65rem' }}>
                        {new Date(n.created_at).toLocaleDateString("es-CL")}
                      </Typography>
                    </Box>
                  </MenuItem>
                ))
              )}
            </Menu>

            {/* User Profile Chip */}
            <Box display="flex" alignItems="center" gap={1} sx={{ ml: 1, pl: 1, borderLeft: '1px solid', borderColor: 'divider' }}>
              <Avatar 
                sx={{ 
                  width: 32, 
                  height: 32, 
                  fontSize: '0.85rem', 
                  fontWeight: 700, 
                  bgcolor: 'primary.main',
                  color: 'white'
                }}
              >
                {userInitial}
              </Avatar>
              <Typography variant="body2" fontWeight="600" sx={{ display: { xs: 'none', md: 'block' } }}>
                {user?.username || "Admin"}
              </Typography>
              <Tooltip title="Cerrar sesión">
                <IconButton 
                  onClick={handleLogout} 
                  size="small" 
                  sx={{ 
                    color: 'text.secondary',
                    '&:hover': { color: 'error.main' }
                  }}
                >
                  <LogoutRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>
        </Toolbar>
      </AppBar>

      {/* Sidebar Drawer */}
      <Drawer
        variant="permanent"
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          [`& .MuiDrawer-paper`]: { 
            width: drawerWidth, 
            boxSizing: 'border-box',
            borderRight: '1px solid',
            borderColor: 'divider',
            pt: '64px',
          },
        }}
      >
        <Box sx={{ overflowY: 'auto', p: 1.5 }}>
          {navSections.map((section, idx) => (
            <Box key={section.title} sx={{ mb: 2 }}>
              <Typography 
                variant="caption" 
                sx={{ 
                  px: 1.5, 
                  py: 0.5, 
                  display: 'block', 
                  color: 'text.secondary', 
                  fontWeight: 700, 
                  fontSize: '0.65rem',
                  letterSpacing: '0.08em',
                }}
              >
                {section.title}
              </Typography>
              <List disablePadding>
                {section.items.map((item) => {
                  const isSelected = location.pathname === item.path;
                  return (
                    <ListItem key={item.text} disablePadding sx={{ mb: 0.3 }}>
                      <ListItemButton 
                        component={Link} 
                        to={item.path}
                        selected={isSelected}
                        sx={{
                          py: 1,
                          px: 1.5,
                          borderRadius: 2,
                          transition: 'all 0.15s ease-in-out',
                          color: isSelected ? 'primary.main' : 'text.primary',
                          bgcolor: isSelected 
                            ? (mode === 'light' ? 'rgba(37, 99, 235, 0.08)' : 'rgba(59, 130, 246, 0.15)') 
                            : 'transparent',
                          fontWeight: isSelected ? 700 : 500,
                          '&:hover': {
                            bgcolor: isSelected 
                              ? (mode === 'light' ? 'rgba(37, 99, 235, 0.12)' : 'rgba(59, 130, 246, 0.22)')
                              : (mode === 'light' ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.05)'),
                          },
                        }}
                      >
                        <ListItemIcon 
                          sx={{ 
                            minWidth: 32, 
                            color: isSelected ? 'primary.main' : 'text.secondary' 
                          }}
                        >
                          {item.icon}
                        </ListItemIcon>
                        <ListItemText 
                          primary={item.text} 
                          primaryTypographyProps={{ 
                            fontSize: '0.85rem', 
                            fontWeight: isSelected ? 700 : 500,
                          }} 
                        />
                        {item.badge && (
                          <Chip 
                            label={item.badge} 
                            size="small" 
                            color="primary"
                            sx={{ 
                              height: 18, 
                              fontSize: '0.6rem', 
                              fontWeight: 800,
                              px: 0.5,
                              borderRadius: 1
                            }} 
                          />
                        )}
                      </ListItemButton>
                    </ListItem>
                  );
                })}
              </List>
              {idx < navSections.length - 1 && <Divider sx={{ my: 1.5, opacity: 0.6 }} />}
            </Box>
          ))}
        </Box>
      </Drawer>

      {/* Main Content Area */}
      <Box 
        component="main" 
        sx={{ 
          flexGrow: 1, 
          p: { xs: 2, sm: 3, md: 4 }, 
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          mt: '64px',
          bgcolor: 'background.default',
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
};

export default MainLayout;
