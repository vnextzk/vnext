import axios from "axios";

// API base URL supports environment-specific configuration.
// Development uses a relative path through the Vite proxy.
// Production can use a full URL, for example https://api.vnext.cc.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/admin";

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.response.use((response) => {
  const body = response.data;
  if (body && typeof body === "object" && "ok" in body && body.ok === true && "data" in body) {
    response.data = body.data;
  }
  return response;
});
