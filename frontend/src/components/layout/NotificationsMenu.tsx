import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, MenuItem, cn } from "../ui";
import { api } from "../../utils/api";
import { useUIStore } from "../../store/useUIStore";
import { formatMediumDate } from "../../utils/dates";
import type { PublicId } from "../../types/api";

/**
 * Avisos del sistema (api/notifications/), con la misma lógica que tenía la barra lateral:
 * se consultan al entrar y cada minuto; al abrir uno se marca como leído y se navega a su enlace.
 */
export function NotificationsMenu() {
  const navigate = useNavigate();
  const { notifications, setNotifications, unreadCount } = useUIStore();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const fetchNotifications = async () => {
    try {
      const res = await api.get("api/notifications/");
      setNotifications(Array.isArray(res.data) ? res.data : res.data?.results ?? []);
    } catch {
      /* sin avisos si la consulta falla; se reintenta en el próximo ciclo */
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markAsRead = async (id: PublicId, link?: string) => {
    try {
      await api.post(`api/notifications/${id}/mark_read/`);
      fetchNotifications();
    } catch {
      /* si falla, el aviso sigue sin leer */
    }
    setAnchor(null);
    if (link) navigate(link);
  };

  const count = unreadCount();

  return (
    <>
      <button
        type="button"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        aria-label={count > 0 ? `Avisos, ${count} sin leer` : "Avisos"}
        className={cn("tactil transition-colors hover:text-tinta", count > 0 && "text-tinta")}
      >
        Avisos{count > 0 ? <span className="cifra ml-1 text-ladrillo">{count}</span> : null}
      </button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} align="right" role="dialog" aria-label="Avisos" className="w-[360px] max-w-[calc(100vw-1rem)] !py-0">
        <div className="flex items-baseline justify-between border-b border-linea px-4 py-3">
          <span className="font-medium">Avisos</span>
          {count > 0 ? <span className="text-xs text-tinta-3">{count} sin leer</span> : null}
        </div>
        {notifications.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-tinta-3">No tienes avisos pendientes.</p>
        ) : (
          notifications.map((n) => (
            <MenuItem
              key={n.id}
              onClick={() => markAsRead(n.id, n.link)}
              className={cn("!items-start border-b border-linea-2 !py-3 last:border-b-0", n.is_read && "opacity-70")}
            >
              <span className="block">
                <span className={cn("block text-sm", n.is_read ? "text-tinta-2" : "font-medium text-tinta")}>{n.title}</span>
                <span className="mt-0.5 block text-xs text-tinta-3">{n.message}</span>
                <span className="cifra mt-1 block text-[11px] text-tinta-3">{formatMediumDate(n.created_at)}</span>
              </span>
            </MenuItem>
          ))
        )}
      </Menu>
    </>
  );
}
