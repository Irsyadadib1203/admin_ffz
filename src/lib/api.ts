import axios from "axios";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // kirim cookie HttpOnly
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor Bearer dihapus: token tidak lagi ada di JS.

// Response interceptor for auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (typeof window !== "undefined" && error.response?.status === 401) {
      if (!window.location.pathname.includes("/login")) {
        localStorage.removeItem("topup_admin_token"); // sisa token lama
        localStorage.removeItem("topup_admin_user");
        // Hapus cookie sesi yang sudah tidak valid, lalu redirect.
        // Pakai fetch langsung agar tidak ada import melingkar dengan auth.ts.
        fetch(`${API_BASE_URL}/auth/logout`, { method: "POST", credentials: "include" })
          .catch(() => {})
          .finally(() => {
            window.location.href = "/login";
          });
      }
    }
    return Promise.reject(error);
  }
);