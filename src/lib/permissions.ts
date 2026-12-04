import useSWR from "swr";
import { api } from "@/lib/api";

export interface MyPermissionsData {
  role: string;
  permissions: string[];
}

const fetcher = (url: string): Promise<MyPermissionsData> =>
  api.get(url).then((res) => res.data.data);

/**
 * Fetches the authenticated user's role and RBAC permissions from the server
 * instead of trusting role claims stored in localStorage.
 */
export function useMyPermissions(enabled = true) {
  const { data, isLoading, error } = useSWR(
    enabled ? "/admin/rbac/my-permissions" : null,
    fetcher
  );

  return {
    role: data?.role ?? null,
    permissions: data?.permissions ?? null,
    isSuperAdmin: data?.role === "superadmin",
    isLoading,
    error,
  };
}
