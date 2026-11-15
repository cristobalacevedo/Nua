import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface Notification {
  /** Identificador público (UUID). */
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  link?: string;
  created_at: string;
}

interface UIState {
  notifications: Notification[];
  setNotifications: (notifications: Notification[]) => void;
  unreadCount: () => number;
  showCollectionAlert: boolean;
  setShowCollectionAlert: (show: boolean) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      notifications: [],
      setNotifications: (notifications) => set({ notifications }),
      unreadCount: () => get().notifications.filter((n) => !n.is_read).length,
      showCollectionAlert: true,
      setShowCollectionAlert: (show) => set({ showCollectionAlert: show }),
    }),
    {
      name: 'nua-ui-preferences',
      partialize: (state) => ({ showCollectionAlert: state.showCollectionAlert }),
    }
  )
);

