import { create } from 'zustand';

interface Notification {
  id: number;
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
}

export const useUIStore = create<UIState>()((set, get) => ({
  notifications: [],
  setNotifications: (notifications) => set({ notifications }),
  unreadCount: () => get().notifications.filter((n) => !n.is_read).length,
}));
