import { create } from "zustand";

interface AdminUser {
  id: string;
  username: string;
  status: string;
}

interface AuthState {
  admin: AdminUser | null;
  setAdmin: (admin: AdminUser | null) => void;
  reset: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  admin: null,
  setAdmin: (admin) => set({ admin }),
  reset: () => set({ admin: null }),
}));
