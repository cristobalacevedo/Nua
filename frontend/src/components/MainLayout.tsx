import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import {
  Menu,
  MenuItem,
  IconButton,
  Tooltip,
} from "@mui/material";
import DashboardRoundedIcon from "@mui/icons-material/DashboardRounded";
import ApartmentRoundedIcon from "@mui/icons-material/ApartmentRounded";
import AddHomeWorkRoundedIcon from "@mui/icons-material/AddHomeWorkRounded";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import BuildCircleRoundedIcon from "@mui/icons-material/BuildCircleRounded";
import BadgeRoundedIcon from "@mui/icons-material/BadgeRounded";
import GroupRoundedIcon from "@mui/icons-material/GroupRounded";
import PsychologyRoundedIcon from "@mui/icons-material/PsychologyRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { useAppTheme } from "../theme/AppThemeProvider";
import { api } from "../utils/api";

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
      { text: "Dashboard", icon: <DashboardRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard" },
    ],
  },
  {
    title: "GESTIÓN",
    items: [
      { text: "Propiedades", icon: <ApartmentRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/propiedades/lista" },
      { text: "Nueva Propiedad", icon: <AddHomeWorkRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/propiedades/nuevo" },
      { text: "Arriendos", icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/arriendos" },
      { text: "Reparaciones", icon: <BuildCircleRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/gastos" },
    ],
  },
  {
    title: "DIRECTORIO",
    items: [
      { text: "Propietarios", icon: <BadgeRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/personas/propietarios" },
      { text: "Arrendatarios", icon: <GroupRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/personas/arrendatarios" },
    ],
  },
  {
    title: "INTELIGENCIA",
    items: [
      { text: "Scoring de Riesgo", icon: <PsychologyRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/scoring-ia", badge: "IA" },
    ],
  },
  {
    title: "SISTEMA",
    items: [
      { text: "Configuración", icon: <SettingsRoundedIcon sx={{ fontSize: 18 }} />, path: "/dashboard/configuracion" },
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
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      
      {/* ================= LEFT MODERN SIDEBAR ================= */}
      <aside className="w-64 bg-white dark:bg-slate-900/90 border-r border-slate-200 dark:border-slate-800/80 flex flex-col h-screen sticky top-0 z-40 backdrop-blur-xl shrink-0">
        
        {/* Brand Header */}
        <div className="p-5 flex items-center border-b border-slate-100 dark:border-slate-800/60">
          <Link to="/dashboard" className="flex items-center gap-3 no-underline">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-extrabold text-sm shadow-lg shadow-blue-500/25">
              N
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white">NUA</span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">PRO</span>
            </div>
          </Link>
        </div>

        {/* Navigation Items */}
        <div className="flex-1 px-3 py-4 overflow-y-auto flex flex-col gap-5">
          {navSections.map((section) => (
            <div key={section.title}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-3 mb-1.5">
                {section.title}
              </div>
              <ul className="flex flex-col gap-1 list-none p-0 m-0">
                {section.items.map((item) => {
                  const isSelected =
                    item.path === "/dashboard"
                      ? location.pathname === "/dashboard"
                      : location.pathname.startsWith(item.path);

                  return (
                    <li key={item.text}>
                      <Link
                        to={item.path}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all no-underline ${
                          isSelected
                            ? "font-semibold bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20"
                            : "font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`opacity-80 ${isSelected ? "text-blue-600 dark:text-blue-400" : ""}`}>
                            {item.icon}
                          </span>
                          <span>{item.text}</span>
                        </div>
                        {item.badge ? (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                              isSelected
                                ? "bg-blue-600 text-white"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : isSelected ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          {/* Copilot IA Banner at bottom of sidebar */}
          <div className="mt-auto p-4 rounded-2xl bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-pink-500/10 border border-purple-500/20 relative overflow-hidden">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
                <span>Copilot IA</span>
              </span>
              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-600 dark:text-purple-300">
                v4.5
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed mb-3">
              Scoring predictivo de arriendos con machine learning.
            </p>
            <Link
              to="/dashboard/scoring-ia"
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-500/20 transition-all flex items-center justify-center gap-1.5 no-underline"
            >
              <span>Simular Scoring</span>
              <span>&rarr;</span>
            </Link>
          </div>
        </div>

        {/* User Profile & Theme Toggle Footer */}
        <div className="p-3.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-xs font-bold ring-2 ring-blue-500/20">
              {userInitial}
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                {user?.username || "Admin"}
              </span>
              <span className="text-[10px] text-slate-400">admin@nua.cl</span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={toggleTheme}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-all text-xs cursor-pointer"
              title={mode === "dark" ? "Modo Claro" : "Modo Oscuro"}
            >
              <span>{mode === "dark" ? "☀️" : "🌙"}</span>
            </button>
            <button
              onClick={handleLogout}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-500 hover:border-red-300 transition-all text-xs cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogoutRoundedIcon sx={{ fontSize: 16 }} />
            </button>
          </div>
        </div>

      </aside>

      {/* ================= MAIN VIEWPORT CONTAINER ================= */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        
        {/* Sticky Modern Glass Header */}
        <header className="h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl px-7 flex items-center justify-between sticky top-0 z-30">
          
          {/* Quick Search Command Bar */}
          <Link
            to="/dashboard/propiedades/lista"
            className="flex items-center gap-2.5 bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-xl px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400 w-72 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-all no-underline"
          >
            <span>🔍</span>
            <span className="truncate">Buscar propiedad, arrendatario o RUT...</span>
            <kbd className="ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400">Ctrl K</kbd>
          </Link>

          {/* Header Actions */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>API Conectada</span>
            </div>

            {/* Notifications Button */}
            <Tooltip title="Notificaciones">
              <button
                onClick={handleNotificationClick}
                className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all text-sm relative cursor-pointer"
              >
                <NotificationsNoneRoundedIcon sx={{ fontSize: 18 }} />
                {count > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {count}
                  </span>
                )}
              </button>
            </Tooltip>

            {/* Notifications Dropdown */}
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleNotificationClose}
              PaperProps={{
                sx: {
                  width: 360,
                  maxHeight: 440,
                  borderRadius: 3,
                  boxShadow: "0 10px 40px -10px rgba(0,0,0,0.25)",
                  border: "1px solid",
                  borderColor: "divider",
                },
              }}
            >
              <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold">Notificaciones</span>
                {count > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600">
                    {count} nuevas
                  </span>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No tienes notificaciones pendientes
                </div>
              ) : (
                notifications.map((n) => (
                  <MenuItem
                    key={n.id}
                    onClick={() => markAsRead(n.id, n.link)}
                    sx={{ py: 1.5, px: 2, whiteSpace: "normal" }}
                  >
                    <div>
                      <p className="text-xs font-semibold m-0">{n.title}</p>
                      <p className="text-[11px] text-slate-500 m-0 mt-0.5">{n.message}</p>
                      <span className="text-[9px] text-slate-400">
                        {new Date(n.created_at).toLocaleDateString("es-CL")}
                      </span>
                    </div>
                  </MenuItem>
                ))
              )}
            </Menu>
          </div>
        </header>

        {/* ================= MAIN CONTENT OUTLET ================= */}
        <div className="relative flex-1 p-7 max-w-7xl w-full mx-auto">
          {/* Ambient Glows */}
          <div className="fixed -top-40 -right-40 w-96 h-96 bg-blue-500/10 dark:bg-blue-500/15 rounded-full blur-[100px] pointer-events-none z-0" />
          <div className="fixed top-1/2 -left-40 w-96 h-96 bg-purple-500/10 dark:bg-purple-500/15 rounded-full blur-[100px] pointer-events-none z-0" />
          
          <div className="relative z-10">
            <Outlet />
          </div>
        </div>

      </div>

    </div>
  );
};

export default MainLayout;
