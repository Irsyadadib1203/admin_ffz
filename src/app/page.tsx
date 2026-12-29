"use client";

import { useEffect, useState, useRef } from "react";
import useSWR from "swr";
import {
  DollarSign,
  Receipt,
  CheckCircle2,
  Clock,
  XCircle,
  Wallet,
  Package,
  RefreshCw,
  Radio,
  Filter,
} from "lucide-react";
import { api, API_BASE_URL } from "@/lib/api";
import Link from "next/link";
import { getStoredUser } from "@/lib/auth";
import { useMyPermissions } from "@/lib/permissions";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

export default function DashboardPage() {
  const { isSuperAdmin, permissions } = useMyPermissions();
  const canReadNominals = isSuperAdmin || Boolean(permissions?.includes("nominals"));
  const canReadGames = isSuperAdmin || Boolean(permissions?.includes("games"));

  const { data: stats, mutate: refreshStats, isLoading: statsLoading } = useSWR(
    "/admin/dashboard/stats",
    fetcher,
    { refreshInterval: 15000 }
  );
  // Saldo provider (dibaca dari DB, tidak menembak provider)
  const { data: providerList } = useSWR<any[]>("/admin/providers", fetcher, {
    refreshInterval: 15000,
  });

  const convertedProviders = (providerList ?? []).filter((p) => {
    const unit = String(p.balance_unit || "IDR").toUpperCase();
    return unit === "IDR" || Number(p.rate_to_idr) > 0;
  });
  const totalProviderBalance = convertedProviders.reduce(
    (sum, p) => sum + (Number(p.balance_idr ?? p.balance) || 0),
    0
  );

  // Jumlah produk (nominal) aktif & nonaktif: limit=1, ambil total dari meta paginasi
  const countFetcher = (url: string) =>
    api.get(url).then((r) => {
      const d = r.data;
      return Number(
        d?.meta?.total ?? d?.pagination?.total ?? d?.total ?? d?.data?.total ?? 0
      );
    });
  const { data: activeProducts, isLoading: activeLoading } = useSWR(
    canReadNominals ? "/admin/nominals?limit=1&is_active=true" : null,
    countFetcher,
    { refreshInterval: 60000 }
  );
  const { data: inactiveProducts, isLoading: inactiveLoading } = useSWR(
    canReadNominals ? "/admin/nominals?limit=1&is_active=false" : null,
    countFetcher,
    { refreshInterval: 60000 }
  );
  const productsLoading = canReadNominals && (activeLoading || inactiveLoading);

  const [categoryFilter, setCategoryFilter] = useState<string>("Semua");
  const [statusFilter, setStatusFilter] = useState<string>("Semua");
  const [nominalFilter, setNominalFilter] = useState("");
  const { data: denoms } = useSWR<{ id: number; name: string; game_name: string }[]>(
    "/admin/dashboard/nominals", fetcher
  );
  const liveQuery = new URLSearchParams({ limit: "20" });
  if (categoryFilter !== "Semua") liveQuery.set("game_name", categoryFilter);
  if (statusFilter !== "Semua") liveQuery.set("status", statusFilter);
  if (nominalFilter) liveQuery.set("nominal_id", nominalFilter);
  const swrKey = `/admin/dashboard/recent-transactions?${liveQuery.toString()}`;

  const filters = useRef({ categoryFilter, nominalFilter, statusFilter, swrKey });
  useEffect(() => {
    filters.current = { categoryFilter, nominalFilter, statusFilter, swrKey };
  }, [categoryFilter, nominalFilter, statusFilter, swrKey]);

  const { data: initialTxs, mutate: refreshTxs } = useSWR(
    swrKey,
    fetcher,
    { refreshInterval: 0 }
  );

  const [liveTxs, setLiveTxs] = useState<{ key: string; rows: any[] } | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  // Load daftar game untuk dropdown filter kategori game (Free Fire, Mobile Legends, dll)
  const { data: games } = useSWR(canReadGames ? "/admin/games?limit=500" : null, (u: string) =>
    api.get(u).then((r) => {
      const list = Array.isArray(r.data?.data) ? r.data.data : [];
      return [...list].sort((a: any, b: any) => String(a?.name || "").localeCompare(String(b?.name || "")));
    })
  );

  const formatDuration = (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0) return "-";
    if (ms < 1000) return `${Math.floor(ms)} ms`;
    if (ms < 60000) return `${(Math.floor(ms / 10) / 100).toFixed(2)} s`;
    return `${(Math.floor(ms / 600) / 100).toFixed(2)} m`;
  };

  // Sama persis dengan perhitungan di Pusat Transaksi (/transactions)
  const calculateSpeed = (tx: any) => {
    if (!tx) return "-";
    const startTime = new Date(tx.payment_verified_at || tx.created_at).getTime();
    const endTime = tx.completed_at
      ? new Date(tx.completed_at).getTime()
      : tx.status === "success" || tx.status === "failed" || tx.status === "refunded"
      ? new Date(tx.updated_at).getTime()
      : (tx.status === "processing" || tx.status === "pending" ? Date.now() : null);

    if (!startTime || !endTime || endTime < startTime) return "-";
    return formatDuration(endTime - startTime);
  };

  const formatDateTime = (dateStr: string) => {
    if (!dateStr) return "-";
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  const recentTxs = liveTxs?.key === swrKey ? liveTxs.rows : initialTxs ?? [];
  useEffect(() => {
    if (initialTxs) setLiveTxs({ key: swrKey, rows: initialTxs });
  }, [initialTxs, swrKey]);

  // SSE connection — real-time transaction push from backend.
  // Uses a reconnect loop with backoff so the live feed survives
  // server restarts or brief network hiccups without a page refresh.
  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 2000; // start at 2 s, cap at 30 s
    let destroyed = false;

    function connect() {
      if (destroyed) return;

      if (!getStoredUser()) {
        // Not logged in yet — retry in 2 s
        retryTimeout = setTimeout(connect, 2000);
        return;
      }

      const url = `${API_BASE_URL}/admin/dashboard/stream`;
      es = new EventSource(url, { withCredentials: true });

      es.onopen = () => {
        setSseConnected(true);
        retryDelay = 2000; // reset backoff on successful connect
      };

      es.onmessage = (e) => {
        try {
          const evt = JSON.parse(e.data);
          if (evt.type === "tx_update" && evt.payload) {
            const { categoryFilter: currentFilter, statusFilter: currentStatusFilter, nominalFilter: denom, swrKey: key } = filters.current;
            const matchesDenom = !denom || String(evt.payload.nominal_id) === denom;
            const matchesFilter =
              currentFilter === "Semua" ||
              (evt.payload.game_name &&
                evt.payload.game_name.toLowerCase() === currentFilter.toLowerCase());
            const matchesStatus =
              currentStatusFilter === "Semua" ||
              evt.payload.status === currentStatusFilter;

            setLiveTxs((prev) => {
              const rows = prev?.key === key ? prev.rows : [];
              const withoutUpdated = rows.filter(
                (tx: any) => tx.id !== evt.payload.id
              );
              // Jika status/game berubah dan tidak lagi cocok, hapus item lama
              // dari daftar agar filter live selalu akurat.
              if (!matchesFilter || !matchesStatus || !matchesDenom) {
                return rows.length === withoutUpdated.length ? prev : { key, rows: withoutUpdated };
              }
              return { key, rows: [evt.payload, ...withoutUpdated].slice(0, 20) };
            });
          }
        } catch {
          // ignore malformed events
        }
      };

      es.onerror = () => {
        setSseConnected(false);
        es?.close();
        es = null;
        if (!destroyed) {
          // Exponential backoff reconnect (max 30 s)
          retryTimeout = setTimeout(() => {
            retryDelay = Math.min(retryDelay * 1.5, 30000);
            connect();
          }, retryDelay);
        }
      };
    }

    connect();

    return () => {
      destroyed = true;
      if (retryTimeout) clearTimeout(retryTimeout);
      es?.close();
      setSseConnected(false);
    };
  }, []);

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  return (
    <div className="space-y-8">
      {/* Top Welcome Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Dashboard Performa
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Pantau transaksi top-up game, integrasi Digiflazz H2H, dan statistik keuntungan.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              refreshStats();
              refreshTxs();
            }}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            Segarkan Data
          </button>
          {/* SSE live connection indicator */}
          {sseConnected && (
            <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium">
              <Radio className="w-3 h-3 animate-pulse" />
              Live
            </span>
          )}
        </div>
      </div>

      {/* Main Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Revenue */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Pendapatan</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-bold text-white">
              {statsLoading ? "Memuat..." : formatRupiah(stats?.total_revenue)}
            </h3>
            <p className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1 font-medium">
              <span>Hari ini: {formatRupiah(stats?.today_revenue)}</span>
            </p>
          </div>
        </div>

        {/* 2. Total Orders */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Transaksi</span>
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-400 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-bold text-white">
              {statsLoading ? "0" : (stats?.total_orders || 0).toLocaleString()}
            </h3>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
              <span className="text-emerald-400 font-medium">
                {stats?.success_orders || 0} Sukses
              </span>
              <span>•</span>
              <span className="text-amber-400">{stats?.pending_orders || 0} Proses</span>
            </div>
          </div>
        </div>

        {/* 3. Akumulasi Saldo Provider */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Akumulasi Saldo Provider</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-bold text-amber-300">
              {!providerList ? "Memuat..." : formatRupiah(totalProviderBalance)}
            </h3>
            <p className="text-[11px] text-slate-400 mt-1">
              Gabungan {convertedProviders.length} provider (setara IDR)
            </p>
          </div>
        </div>

        {/* 4. Total Produk Aktif & Nonaktif */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Produk</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-bold text-white">
              {!canReadNominals
                ? "—"
                : productsLoading
                ? "Memuat..."
                : ((activeProducts ?? 0) + (inactiveProducts ?? 0)).toLocaleString("id-ID")}
            </h3>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
              {canReadNominals ? (
                <>
                  <span className="text-emerald-400 font-medium">
                    {(activeProducts ?? 0).toLocaleString("id-ID")} Aktif
                  </span>
                  <span>•</span>
                  <span className="text-rose-400 font-medium">
                    {(inactiveProducts ?? 0).toLocaleString("id-ID")} Nonaktif
                  </span>
                </>
              ) : (
                <span className="text-slate-500">Izin nominals tidak aktif</span>
              )}
            </div>
          </div>
        </div>
      </div>


      {/* Recent Live Transactions */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              Transaksi Terkini (Live Feed)
              {sseConnected && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-400">
              Transaksi top-up game yang baru saja diproses oleh engine
            </p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            {/* Filter Kategori Game (Free Fire, Mobile Legends, dll) */}
            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 rounded-xl px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setNominalFilter(""); }}
                className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer max-w-[170px]"
                aria-label="Filter kategori game"
              >
                <option value="Semua" className="bg-slate-900 text-white">Semua Game</option>
                {games?.map((g: any) => (
                  <option key={g.id} value={g.name} className="bg-slate-900 text-white">
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 rounded-xl px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={nominalFilter}
                onChange={(e) => setNominalFilter(e.target.value)}
                className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer max-w-[200px]"
                aria-label="Filter denom"
              >
                <option value="" className="bg-slate-900">Semua Denom</option>
                {denoms?.filter((n) => categoryFilter === "Semua" || n.game_name === categoryFilter).map((n) => (
                  <option key={n.id} value={n.id} className="bg-slate-900">
                    {categoryFilter === "Semua" ? n.game_name + " - " : ""}{n.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 rounded-xl px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                aria-label="Filter status transaksi"
              >
                <option value="Semua" className="bg-slate-900 text-white">Semua Status</option>
                <option value="success" className="bg-slate-900 text-white">Sukses</option>
                <option value="processing" className="bg-slate-900 text-white">Processing</option>
                <option value="pending" className="bg-slate-900 text-white">Pending</option>
                <option value="failed" className="bg-slate-900 text-white">Gagal</option>
                <option value="refunded" className="bg-slate-900 text-white">Refunded</option>
              </select>
            </div>

            <Link
              href="/transactions"
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300 flex items-center gap-1 whitespace-nowrap"
            >
              Lihat Semua &rarr;
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-medium pb-3">
                <th className="pb-3 pr-4">Invoice</th>
                <th className="pb-3 px-4">Harga</th>
                <th className="pb-3 px-4">Kategori</th>
                <th className="pb-3 px-4">Nominal</th>
                <th className="pb-3 px-4">Tanggal</th>
                <th className="pb-3 px-4">Speed</th>
                <th className="pb-3 pl-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {recentTxs && recentTxs.length > 0 ? (
                recentTxs.map((tx: any) => (
                  <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 pr-4 font-mono font-medium text-slate-200">
                      {tx.invoice_number}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-100">
                      {formatRupiah(tx.total_amount)}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-white">
                      {tx.game_name || "-"}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 font-medium">
                      {tx.nominal_name || "-"}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-400 text-[11px]">
                      {formatDateTime(tx.created_at)}
                    </td>
                    <td className="py-3.5 px-4 min-w-[100px] font-semibold text-slate-100 whitespace-nowrap">
                      {calculateSpeed(tx)}
                    </td>
                    <td className="py-3.5 pl-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${
                          tx.status === "success"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : tx.status === "processing" || tx.status === "pending"
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                        }`}
                      >
                        {tx.status === "success" && (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        {tx.status === "processing" && <Clock className="w-3 h-3" />}
                        {tx.status === "failed" && <XCircle className="w-3 h-3" />}
                        {tx.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {categoryFilter !== "Semua" || nominalFilter || statusFilter !== "Semua"
                      ? "Belum ada transaksi sesuai filter aktif."
                      : "Belum ada transaksi top-up terbaru."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
