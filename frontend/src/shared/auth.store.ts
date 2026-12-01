import { create } from "zustand";
import { api } from "./api";

export type UserRole = "admin" | "athlete" | "coach" | "analyst" | "self_coached";

interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  access_expires_at: string | null;
}

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
    confirmPassword: string,
    firstName: string,
    lastName: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: false,

  login: async (email, password) => {
    set({ isLoading: true });
    try {
      const { data } = await api.post("/auth/login", { email, password });
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      const me = await api.get("/auth/me");
      set({ user: me.data.data, isLoading: false });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  register: async (email, password, confirmPassword, firstName, lastName) => {
    set({ isLoading: true });
    try {
      const { data } = await api.post("/auth/register", {
        email,
        password,
        confirm_password: confirmPassword,
        first_name: firstName,
        last_name: lastName,
      });
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      const me = await api.get("/auth/me");
      set({ user: me.data.data, isLoading: false });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      set({ user: null });
    }
  },

  fetchMe: async () => {
    const token = localStorage.getItem("access_token");
    if (!token) return;
    set({ isLoading: true });
    try {
      const { data } = await api.get("/auth/me");
      set({ user: data.data, isLoading: false });
    } catch {
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      set({ user: null, isLoading: false });
    }
  },
}));
