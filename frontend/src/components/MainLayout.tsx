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
  Switch
} from "@mui/material";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import DashboardIcon from '@mui/icons-material/Dashboard';
import PeopleIcon from '@mui/icons-material/People';
import BusinessIcon from '@mui/icons-material/Business';
import ReceiptIcon from '@mui/icons-material/Receipt';
import SettingsIcon from '@mui/icons-material/Settings';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsIcon from "@mui/icons-material/Notifications";
import BuildIcon from "@mui/icons-material/Build";
import DarkModeIcon from '@mui/icons-material/DarkMode';
import PsychologyIcon from '@mui/icons-material/Psychology';
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { useAppTheme } from "../theme/AppThemeProvider";
import { api } from "../utils/api";


const drawerWidth = 240;

const menuItems = [
  { text: 'Dashboard', icon: <DashboardIcon />, path: '/dashboard' },
  { text: 'Propietarios', icon: <PersonIcon />, path: '/dashboard/personas/propietarios' },
  { text: 'Arrendatarios', icon: <PeopleIcon />, path: '/dashboard/personas/arrendatarios' },
  { text: 'Lista Propiedades', icon: <BusinessIcon />, path: '/dashboard/propiedades/lista' },
  { text: 'Nueva Propiedad', icon: <BusinessIcon />, path: '/dashboard/propiedades/nuevo' },
  { text: 'Arriendos', icon: <ReceiptIcon />, path: '/dashboard/arriendos' },
  { text: 'Scoring de Riesgo IA', icon: <PsychologyIcon />, path: '/dashboard/scoring-ia' },
  { text: 'Gastos/Reparaciones', icon: <BuildIcon />, path: '/dashboard/gastos' },
  { text: 'Configuración', icon: <SettingsIcon />, path: '/dashboard/configuracion' },
];

const MainLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, toggleTheme } = useAppTheme();
  const logout = useAuthStore((state) => state.logout);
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
    const interval = setInterval(fetchNotifications, 60000); // Poll every minute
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

  return (
    <Box sx={{ display: 'flex' }}>
      <AppBar position="fixed" sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}>
        <Toolbar>
          <Typography variant="h6" noWrap component="div" sx={{ flexGrow: 1 }}>
            NUA - Gestión Inmobiliaria
          </Typography>
          
          <Tooltip title="Cambiar Tema">
            <IconButton color="inherit" onClick={toggleTheme} sx={{ mr: 1 }}>
                {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
            </IconButton>
          </Tooltip>

          <IconButton color="inherit" onClick={handleNotificationClick} sx={{ mr: 2 }}>
            <Badge badgeContent={count} color="error">
              <NotificationsIcon />
            </Badge>
          </IconButton>

          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleNotificationClose}
            PaperProps={{ sx: { width: 350, maxHeight: 400 } }}
          >
            <Box sx={{ p: 2, bgcolor: 'primary.main', color: 'white' }}>
              <Typography variant="subtitle1">Notificaciones</Typography>
            </Box>
            {notifications.length === 0 ? (
              <MenuItem onClick={handleNotificationClose}>
                <Typography variant="body2">No hay notificaciones</Typography>
              </MenuItem>
            ) : (
              notifications.map((n) => (
                <MenuItem 
                  key={n.id} 
                  onClick={() => markAsRead(n.id, n.link)}
                  sx={{ 
                    whiteSpace: 'normal', 
                    bgcolor: n.is_read ? 'inherit' : (mode === 'light' ? 'rgba(25, 118, 210, 0.05)' : 'rgba(255, 255, 255, 0.05)'),
                    borderBottom: '1px solid #eee'
                  }}
                >
                  <Box>
                    <Typography variant="subtitle2" fontWeight={n.is_read ? 'normal' : 'bold'}>{n.title}</Typography>
                    <Typography variant="body2" color="textSecondary">{n.message}</Typography>
                    <Typography variant="caption" color="textSecondary">
                      {new Date(n.created_at).toLocaleDateString()}
                    </Typography>
                  </Box>
                </MenuItem>
              ))
            )}
          </Menu>

          <IconButton color="inherit" onClick={handleLogout}>
            <LogoutIcon />
          </IconButton>
        </Toolbar>
      </AppBar>
      <Drawer
        variant="permanent"
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          [`& .MuiDrawer-paper`]: { width: drawerWidth, boxSizing: 'border-box' },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          <List>
            {menuItems.map((item) => (
              <ListItem key={item.text} disablePadding>
                <ListItemButton 
                  component={Link} 
                  to={item.path}
                  selected={location.pathname === item.path}
                >
                  <ListItemIcon>{item.icon}</ListItemIcon>
                  <ListItemText primary={item.text} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
          <Divider />
        </Box>
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, p: 3, width: { sm: `calc(100% - ${drawerWidth}px)` } }}>
        <Toolbar />
        <Outlet />
      </Box>
    </Box>
  );
};

export default MainLayout;
