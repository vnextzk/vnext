import { api } from "./api";

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  admin: { id: string; username: string; status: string };
  expires_at: string;
  bypass_token: string;
}

export async function loginAdmin(data: LoginRequest) {
  const res = await api.post<LoginResponse>("/login", data);
  return res.data;
}

export async function logoutAdmin() {
  await api.post("/logout");
}

export async function getMe() {
  const res = await api.get<{
    admin: { id: string; username: string; status: string };
    bypass_token: string | null;
  }>("/me");
  return res.data;
}

export function setGatewayAdminCookie(token: string) {
  sessionStorage.setItem("vnext_bypass_token", token);
}

export function getBypassToken(): string | null {
  return sessionStorage.getItem("vnext_bypass_token");
}

export function withBypassToken(url: string): string {
  const token = getBypassToken();
  if (!token) return url;
  const u = new URL(url);
  u.searchParams.set("__admin_token", token);
  return u.toString();
}
