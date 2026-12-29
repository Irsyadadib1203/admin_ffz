"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import Link from "next/link";
import {
  CircleDollarSign, Receipt, Wallet, RefreshCw, Calendar, Layers,
  CheckCircle2, ExternalLink, Zap, Bot, User,
} from "lucide-react";
import { api } from "@/lib/api";
import { adminLoadState, financeDataMatchesDate } from "@/lib/admin-load-state";
import { useMyPermissions } from "@/lib/permissions";
import {
  CurrencyEntry,
  convertToIDR,
  formatNativeAmount,
  formatRupiah,
  resolveProviderCurrency,
} from "@/lib/currency";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

type ProviderBreakdown = {
  manual_success: number;
  manual_spent_idr: number;
  provider_id: number;
  provider_name: string;
  provider_code: string;
  is_active: boolean;
  balance: number;
  balance_unit: string;
  balance_symbol?: string;
  rate_to_idr?: number;
  balance_idr?: number;
  balance_checked_at: string | null;
  has_balance_snapshot?: boolean;
  total_spent: number;
  total_spent_idr?: number;
  total_transactions: number;
  success_transactions: number;
  failed_transactions: number;
  total_revenue: number;
  total_profit: number;
  percentage: number;
};

type TransactionItem = {
  id: number;
  invoice_number: string;
  customer_id: string;
  server_id?: string;
  game_id: number;
  nominal_id: number;
  provider_id: number;
  base_price: number;
  native_base_price?: number;
  currency_code?: string;
  exchange_rate?: number;
  selling_price: number;
  total_amount: number;
  profit: number;
  status: string;
  created_at: string;
  game?: { id: number; name: string };
  user_id?: number;
  user?: { id: number; name: string };
  nominal?: { id: number; name: string };
  provider?: { id: number; name: string; code: string };
};

type FinanceSummary = {
  manual_without_cost: number;
  date: string;
  total_spent: number;
  total_transactions: number;
  success_transactions: number;
  pending_transactions: number;
  failed_transactions: number;
  total_revenue: number;
  total_profit: number;
  providers: ProviderBreakdown[];
  transactions: TransactionItem[];
};

export default function KeuanganPage() {
  const getTodayString = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const getYesterdayString = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const todayStr = getTodayString();
  const { isSuperAdmin, permissions } = useMyPermissions();
  const canOpenProviders = isSuperAdmin || Boolean(permissions?.includes("settings"));
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const isToday = selectedDate === todayStr;
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [checkingProviderId, setCheckingProviderId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string>("");
  const [lastRefreshedByDate, setLastRefreshedByDate] = useState<Record<string, Date>>({});
  const [manualErrorDate, setManualErrorDate] = useState<string | null>(null);
  const lastRefreshedAt = lastRefreshedByDate[selectedDate] ?? null;
  const [selectedProviderReport, setSelectedProviderReport] = useState<ProviderBreakdown | null>(null);


  useEffect(() => { setSelectedProviderReport(null); setNotice(""); }, [selectedDate]);

  const { data: rawData, error: summaryError, isLoading: summaryLoading, mutate, isValidating } = useSWR<FinanceSummary>(
    `/admin/finance/summary?date=${selectedDate}`,
    fetcher,
    {
      refreshInterval: autoRefresh && isToday ? 12000 : 0, // poll realtime every 12 seconds for today
      revalidateOnFocus: true,
      onSuccess: (result) => {
        if (result?.date) {
          setLastRefreshedByDate((previous) => ({ ...previous, [result.date]: new Date() }));
          setManualErrorDate((previous) => previous === result.date ? null : previous);
        }
      },
    }
  );
  const data = financeDataMatchesDate(selectedDate, rawData?.date) ? rawData : undefined;
  const refreshFailed = Boolean(summaryError) || manualErrorDate === selectedDate;
  const summaryState = adminLoadState(Boolean(data), refreshFailed, summaryLoading || isValidating);
  const { data: currenciesRaw } = useSWR<CurrencyEntry[]>("/admin/currencies", fetcher);
const currencies = useMemo(
  () => (Array.isArray(currenciesRaw) ? currenciesRaw : []),
  [currenciesRaw]
);

const currencyForProvider = (p: ProviderBreakdown) =>
  resolveProviderCurrency(
    {
      code: p.provider_code,
      balance_unit: p.balance_unit,
      balance_symbol: p.balance_symbol,
      rate_to_idr: p.rate_to_idr,
    },
    currencies
  );

  const sortedProviders = useMemo(() => {
  if (!data?.providers) return [];

  const list = data.providers.map((p) => {
    const info = currencyForProvider(p);
    const rate = info.rate_to_idr;
    const spentIDR = p.total_spent_idr != null ? p.total_spent_idr : convertToIDR(p.total_spent ?? 0, rate);
    const balanceIDR = p.balance_idr != null ? p.balance_idr : convertToIDR(p.balance ?? 0, rate);
    return {
      ...p,
      balance_unit: info.code,
      balance_symbol: info.symbol,
      rate,
      spent_idr: spentIDR,
      balance_idr: balanceIDR,
    };
  });

  const total = list.reduce((s, p) => s + p.spent_idr, 0);

  return list
    .map((p) => ({
      ...p,
      percentage: total > 0 ? Math.round((p.spent_idr / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      const diff = b.spent_idr - a.spent_idr;
      if (diff !== 0) return diff;
      const txDiff = (b.total_transactions ?? 0) - (a.total_transactions ?? 0);
      if (txDiff !== 0) return txDiff;
      return (a.provider_name ?? "").localeCompare(b.provider_name ?? "");
    });
}, [data?.providers, currencies]);

const totalSpentIdr = data?.total_spent ?? 0;
const rateByProvider = (id: number) =>
  sortedProviders.find((p) => p.provider_id === id)?.rate ?? 1;
const txSpentIDR = (tx: TransactionItem) => {
  if (tx.currency_code && tx.currency_code.trim() !== "") {
    return tx.base_price || 0;
  }
  return convertToIDR(tx.base_price || 0, rateByProvider(tx.provider_id));
};
// Isi dengan ID asli dari database
const ALEX_USER_ID = 4;
const JOSJIS_USER_ID = 5;

const spentByUser = (userId: number) => {
  const txs = (data?.transactions || []).filter(
    (tx) => tx.status === "success" && tx.user_id === userId
  );
  const total = txs.reduce(
    (s, tx) => s + txSpentIDR(tx),
    0
  );
  const displayName = txs[0]?.user?.name; // nama terbaru dari backend
  return { total, count: txs.length, displayName };
};

const alexUsage = spentByUser(ALEX_USER_ID);
const josjisUsage = spentByUser(JOSJIS_USER_ID);

  const providerCategoryReport = useMemo(() => {
    if (!selectedProviderReport) return [];
    const grouped = new Map<string, { name: string; total: number; count: number }>();
    (data?.transactions || [])
      .filter((tx) => tx.status === "success" && tx.provider_id === selectedProviderReport.provider_id)
      .forEach((tx) => {
        const name = tx.game?.name || `Game #${tx.game_id}`;
        const current = grouped.get(name) || { name, total: 0, count: 0 };
        current.total += txSpentIDR(tx);
        current.count += 1;
        grouped.set(name, current);
      });
    const items = Array.from(grouped.values());
    const provider = sortedProviders.find((p) => p.provider_id === selectedProviderReport.provider_id);
    if (provider?.manual_success) {
      items.push({ name: "Order Manual", total: provider.manual_spent_idr, count: provider.manual_success });
    }
    return items.sort((a, b) => b.total - a.total);
  }, [data?.transactions, selectedProviderReport, currencies, sortedProviders]);

  const formatBalance = (val?: number, unit?: string, symbol?: string) => {
    const info = unit && unit.toUpperCase() !== "IDR"
      ? { code: unit.toUpperCase(), symbol: symbol || unit, rate_to_idr: 1 }
      : { code: "IDR", symbol: "Rp", rate_to_idr: 1 };
    return formatNativeAmount(val, info);
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleString("id-ID", {
      dateStyle: "short",
      timeStyle: "short",
    });
  };


  // Trigger manual refresh for both stats and provider live balances (today only)
  const handleRefreshAll = async () => {
    setIsRefreshing(true);
    setNotice("");
    try {
      const endpoint = isToday
        ? `/admin/finance/summary?date=${selectedDate}&realtime=true`
        : `/admin/finance/summary?date=${selectedDate}`;
      const res = await api.get(endpoint);
      if (selectedDateRef.current !== selectedDate) return;
      if (res.data?.data) {
        if (res.data.data.date !== selectedDate) throw new Error("Tanggal ringkasan tidak sesuai");
        await mutate(res.data.data, false);
      } else {
        await mutate();
      }
      setLastRefreshedByDate((previous) => ({ ...previous, [selectedDate]: new Date() }));
      setManualErrorDate(null);
      setNotice(
        isToday
          ? "Data keuangan dan saldo semua provider berhasil diperbarui secara realtime!"
          : `Data rekapan tanggal ${selectedDate} berhasil dimuat ulang.`
      );
    } catch {
      if (selectedDateRef.current !== selectedDate) return;
      setManualErrorDate(selectedDate);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Refresh single provider balance
  const handleRefreshProvider = async (providerId: number) => {
    setCheckingProviderId(providerId);
    setNotice("");
    try {
      await api.get(`/admin/finance/providers/${providerId}/balance`);
      if (selectedDateRef.current !== selectedDate) return;
      await mutate();
      setLastRefreshedByDate((previous) => ({ ...previous, [selectedDate]: new Date() }));
      setNotice("Saldo provider berhasil disinkronkan.");
    } catch (err: any) {
      setNotice(err.response?.data?.message || "Gagal memperbarui saldo provider.");
    } finally {
      setCheckingProviderId(null);
    }
  };

  // Color palette for provider badges and progress bars
  const providerColors = [
    { bg: "bg-indigo-500", text: "text-indigo-400", border: "border-indigo-500/30", fill: "bg-indigo-500/10" },
    { bg: "bg-emerald-500", text: "text-emerald-400", border: "border-emerald-500/30", fill: "bg-emerald-500/10" },
    { bg: "bg-amber-500", text: "text-amber-400", border: "border-amber-500/30", fill: "bg-amber-500/10" },
    { bg: "bg-sky-500", text: "text-sky-400", border: "border-sky-500/30", fill: "bg-sky-500/10" },
    { bg: "bg-rose-500", text: "text-rose-400", border: "border-rose-500/30", fill: "bg-rose-500/10" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-300">
              <CircleDollarSign className="h-7 w-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-white tracking-tight">Rekapan Keuangan</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  {isToday ? "Hari Ini" : selectedDate}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300 max-w-xl leading-relaxed">
                Rekapan penggunaan saldo provider, total transaksi harian, serta penjabaran modal per provider dengan pemantauan saldo real-time.
              </p>
            </div>
          </div>

          {/* Quick Date Selector */}
          <div className="flex items-center gap-2 flex-wrap self-start md:self-auto">
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                isToday
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(getYesterdayString())}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                selectedDate === getYesterdayString()
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Kemarin
            </button>
            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 rounded-xl px-2.5 py-1 text-xs text-slate-200">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs text-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Realtime Status Bar & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="relative flex h-3.5 w-3.5 items-center justify-center">
            {autoRefresh && isToday && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex rounded-full h-3 w-3 ${
                !isToday
                  ? "bg-indigo-500 shadow-sm shadow-indigo-500/50"
                  : autoRefresh
                  ? "bg-emerald-500 shadow-sm shadow-emerald-500/50"
                  : "bg-slate-600"
              }`}
            ></span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">
                {isToday ? "Monitoring Saldo Real-Time" : "Arsip Saldo Pergantian Hari"}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  !isToday
                    ? "bg-indigo-500/10 text-indigo-300 border border-indigo-500/30"
                    : autoRefresh
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                    : "bg-slate-800 text-slate-400 border border-slate-700"
                }`}
              >
                {!isToday ? `Snapshot 23:59:55 · ${selectedDate}` : autoRefresh ? "● Realtime Aktif (12s)" : "Manual"}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {!isToday
                ? "Menampilkan sisa saldo yang tersimpan saat pergantian hari (23:59:55 WIB)"
                : lastRefreshedAt
                ? `Terakhir diperbarui: ${lastRefreshedAt.toLocaleTimeString("id-ID")}`
                : "Memperbarui secara otomatis"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isToday && (
            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                autoRefresh
                  ? "bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
                  : "bg-emerald-950/40 border-emerald-600/40 text-emerald-300 hover:bg-emerald-900/40"
              }`}
            >
              {autoRefresh ? "Jeda Auto-Sync" : "Nyalakan Auto-Sync"}
            </button>
          )}

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isRefreshing || isValidating}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing || isValidating ? "animate-spin" : ""}`} />
            {isRefreshing
              ? "Menyinkronkan..."
              : isToday
              ? "Refresh Saldo & Data Realtime"
              : "Muat Ulang Data Arsip"}
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice("")} className="text-slate-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {(summaryState === "stale" || summaryState === "error") && (
        <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          {data ? "Ringkasan gagal diperbarui; menampilkan data terakhir" : "Ringkasan keuangan gagal dimuat"}
          {data ? (lastRefreshedAt ? ` (${lastRefreshedAt.toLocaleString("id-ID")})` : " (waktu pembaruan tidak diketahui)") : ""}.
        </p>
      )}
      {(summaryState === "loading" || summaryState === "unavailable") && <p role="status" className="text-sm text-slate-400">{summaryState === "loading" ? "Memuat ringkasan keuangan…" : "Ringkasan keuangan belum tersedia."}</p>}
      {data && <>
      {data.manual_without_cost > 0 && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          {data.manual_without_cost} order manual sukses belum memiliki harga modal. Biayanya belum masuk total penggunaan saldo.
        </p>
      )}
      {/* 4 Main Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: TOTAL PENGGUNAAN SALDO (Highlight) */}
        <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 p-5 shadow-xl">
          <div className="flex items-center justify-between text-xs text-emerald-400">
            <span className="font-bold uppercase tracking-wider text-[11px]">
              Total Penggunaan Saldo {isToday ? "Hari Ini" : ""}
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-black text-emerald-400 tracking-tight">
              {formatRupiah(totalSpentIdr)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 leading-tight">
              Termasuk modal order manual yang sukses
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-emerald-500/20 flex items-center justify-between text-[11px] text-slate-400">
            <span>Provider Aktif:</span>
            <span className="font-bold text-white">
              {data?.providers?.filter((p) => p.is_active).length || 0} Provider
            </span>
          </div>
        </div>

        {/* Card 2: TOTAL TRANSAKSI */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider text-[11px]">
                Total Transaksi {isToday ? "Hari Ini" : ""}
              </span>
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
                <Receipt className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-black text-white tracking-tight">
                {(data?.total_transactions || 0).toLocaleString("id-ID")}{" "}
                <span className="text-sm font-semibold text-slate-400">Tx</span>
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400 flex-wrap">
                <span className="text-emerald-400 font-semibold">
                  {data?.success_transactions || 0} Sukses
                </span>
                <span>•</span>
                <span className="text-amber-400 font-semibold">
                  {data?.pending_transactions || 0} Pending
                </span>
                <span>•</span>
                <span className="text-rose-400 font-semibold">
                  {data?.failed_transactions || 0} Gagal
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>Success Rate:</span>
            <span className="font-bold text-emerald-400">
              {data?.total_transactions
                ? ((data.success_transactions / data.total_transactions) * 100).toFixed(1)
                : 0}
              %
            </span>
          </div>
        </div>

        {/* Card 3: PENGGUNAAN SALDO ALEX GAMING */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider text-[11px]">
                Penggunaan Saldo {alexUsage.displayName ?? "Alex Gaming"} {isToday ? "Hari Ini" : ""}
              </span>
              <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400">
                <User className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-black text-sky-400 tracking-tight">
                {formatRupiah(alexUsage.total)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Modal provider terpotong dari transaksi sukses Alex Gaming
              </p>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>Transaksi Sukses:</span>
            <span className="font-bold text-slate-200">
              {alexUsage.count.toLocaleString("id-ID")} Tx
            </span>
          </div>
        </div>

        {/* Card 4: PENGGUNAAN SALDO BOT JOSJIS */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider text-[11px]">
                Penggunaan Saldo {josjisUsage.displayName ?? "Bot Josjis"} {isToday ? "Hari Ini" : ""}
              </span>
              <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
                <Bot className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-black text-purple-400 tracking-tight">
                {formatRupiah(josjisUsage.total)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Modal provider terpotong dari transaksi sukses Bot Josjis
              </p>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>Transaksi Sukses:</span>
            <span className="font-bold text-slate-200">
              {josjisUsage.count.toLocaleString("id-ID")} Tx
            </span>
          </div>
        </div>
      </div>

      {/* SECTION: PENJABARAN PENGGUNAAN SALDO PER PROVIDER */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">
                Penjabaran Penggunaan Saldo per Provider {isToday ? "Hari Ini" : ""}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {isToday
                ? "Rincian modal yang terpotong di masing-masing provider dan sisa saldo live saat ini."
                : `Rincian modal yang terpotong di masing-masing provider dan sisa saldo akhir hari pada ${selectedDate}.`}
            </p>
          </div>
          {canOpenProviders && (
            <Link
              href="/providers"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition"
            >
              Buka Providers Center <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {/* Visual Share Bar (Stacked Progress) */}
        {data && totalSpentIdr > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Distribusi Penggunaan Saldo:</span>
              <span className="font-mono text-emerald-400 font-bold">
                Total: {formatRupiah(totalSpentIdr)}
              </span>
            </div>
            <div className="h-4 w-full rounded-full bg-slate-950 p-0.5 overflow-hidden flex border border-slate-800">
              {sortedProviders.map((p, idx) => {
                if (p.percentage <= 0) return null;
                const col = providerColors[idx % providerColors.length];
                return (
                  <div
                    key={p.provider_id}
                    style={{ width: `${Math.max(p.percentage, 3)}%` }}
                    className={`${col.bg} h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full`}
                    title={`${p.provider_name}: ${formatRupiah(p.spent_idr)} (${p.percentage}%)`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Provider Cards Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sortedProviders.map((provider, idx) => {
            const col = providerColors[idx % providerColors.length];
            const isChecking = checkingProviderId === provider.provider_id;

            return (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedProviderReport(provider)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedProviderReport(provider); }}
                key={provider.provider_id}
                className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5 space-y-4 flex flex-col justify-between text-left hover:border-indigo-500/50 hover:bg-slate-900 transition"
                title="Lihat rincian penggunaan saldo per game"
              >
                <div className="space-y-4">
                  {/* Provider Header */}
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${col.bg}`}></span>
                        <h3 className="font-bold text-white text-base">{provider.provider_name}</h3>
                      </div>
                      <p className="font-mono text-xs text-indigo-300 mt-0.5">{provider.provider_code}</p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        provider.is_active
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-slate-700 bg-slate-800 text-slate-400"
                      }`}
                    >
                      {provider.is_active ? "AKTIF" : "NONAKTIF"}
                    </span>
                  </div>

                  {/* Penggunaan Saldo Box */}
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs text-emerald-300">
                      <span className="font-medium">
                        {isToday ? "Penggunaan Saldo Hari Ini:" : "Penggunaan Saldo:"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 font-bold text-[10px]">
                        {provider.percentage}%
                      </span>
                    </div>
                    <div className="text-xl font-black text-emerald-400">
                      {formatRupiah(provider.spent_idr)}
                    </div>
                    {provider.rate !== 1 && (
                      <p className="text-[10px] text-slate-500">
                        {(provider.total_spent ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 4 })} {provider.balance_symbol || provider.balance_unit} × {provider.rate}
                      </p>
                    )}
                    {/* Proportion bar */}
                    <div className="w-full h-1.5 rounded-full bg-emerald-950 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${Math.min(provider.percentage, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Sisa Saldo Provider Saat Ini (Real-time live atau Snapshot Akhir Hari) */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Zap className="h-3.5 w-3.5 text-indigo-400" />
                        Sisa Saldo Real-Time
                        {!isToday && (
                          <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-indigo-300 border border-indigo-500/30">
                            Akhir Hari
                          </span>
                        )}
                      </span>
                      {isToday && (
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); handleRefreshProvider(provider.provider_id); }}
                          disabled={isChecking}
                          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-50"
                          title="Perbarui Saldo Provider Ini"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? "animate-spin text-indigo-400" : ""}`} />
                        </button>
                      )}
                    </div>
                    {!isToday && provider.has_balance_snapshot === false ? (
                      <div className="py-1 text-xs text-slate-500">
                        Snapshot saldo belum tersedia untuk tanggal ini
                      </div>
                    ) : (
                      <>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-lg font-black text-white">
                            {formatRupiah(provider.balance_idr)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {provider.balance_checked_at ? formatDate(provider.balance_checked_at) : "Belum dicek"}
                          </span>
                        </div>
                        {provider.rate !== 1 && (
                          <p className="text-[10px] text-slate-500">
                            {formatBalance(provider.balance, provider.balance_unit, provider.balance_symbol)} × {provider.rate}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Rincian Transaksi */}
                  <div className="space-y-1.5 text-xs text-slate-400 pt-1">
                    <div className="flex items-center justify-between">
                      <span>Total Transaksi:</span>
                      <span className="font-semibold text-slate-200">
                        {provider.total_transactions} Transaksi
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Transaksi Sukses:</span>
                      <span className="font-semibold text-emerald-400">
                        {provider.success_transactions} Sukses
                      </span>
                    </div>
                    {provider.failed_transactions > 0 && (
                      <div className="flex items-center justify-between">
                        <span>Transaksi Gagal:</span>
                        <span className="font-semibold text-rose-400">
                          {provider.failed_transactions} Gagal
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800">
                      <span>Omzet Penjualan:</span>
                      <span className="font-semibold text-sky-300">
                        {formatRupiah(provider.total_revenue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Profit Provider:</span>
                      <span className="font-semibold text-purple-300">
                        {formatRupiah(provider.total_profit)}
                      </span>
                    </div>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      </section>

      </>}

      {data && selectedProviderReport && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setSelectedProviderReport(null)}>
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between border-b border-slate-800 pb-4">
              <div><h3 className="text-base font-bold text-white">Rincian {selectedProviderReport.provider_name}</h3><p className="mt-1 text-xs text-slate-400">Penggunaan saldo per game pada {selectedDate}</p></div>
              <button onClick={() => setSelectedProviderReport(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">×</button>
            </div>
            <div className="max-h-[55vh] space-y-2 overflow-y-auto">
              {providerCategoryReport.length ? providerCategoryReport.map((item) => (
                <div key={item.name} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs"><div><p className="font-semibold text-slate-200">{item.name}</p><p className="mt-0.5 text-slate-500">{item.count} transaksi sukses</p></div><span className="font-mono font-bold text-emerald-400">{formatRupiah(item.total)}</span></div>
              )) : <p className="py-10 text-center text-xs text-slate-500">Belum ada transaksi sukses untuk provider ini.</p>}
            </div>
          </div>
        </div>, document.body
      )}
    </div>
  );
}
