import { API_BASE_URL } from "@/lib/api";
export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: string;
  tier: string;
  balance: number;
}

export const getStoredUser = (): AdminUser | null => {
  if (typeof window === "undefined") return null;
  const userJson = localStorage.getItem("topup_admin_user");
  if (!userJson) return null;
  try {
    return JSON.parse(userJson);
  } catch {
    return null;
  }
};

// Token tidak lagi disimpan di JS. Hanya profil non-sensitif untuk UI.
export const setAuthSession = (user: AdminUser) => {
  if (typeof window === "undefined") return;
  localStorage.setItem("topup_admin_user", JSON.stringify(user));
};

export const clearAuthSession = async () => {
  if (typeof window === "undefined") return;
  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      credentials: "include", // server menghapus cookie
    });
  } catch {}
  localStorage.removeItem("topup_admin_token"); // bersihkan sisa token lama
  localStorage.removeItem("topup_admin_user");
  window.location.href = "/login";
};
