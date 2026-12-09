"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Coins,
  Copy,
  Eye,
  EyeOff,
  FileText,
  History,
  Loader2,
  RefreshCw,
  Search,
  StopCircle,
  Ticket,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import ConfirmModal from "@/components/ConfirmModal";
import Pagination from "@/components/Pagination";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);
const paginatedFetcher = (url: string) => api.get(url).then((res) => res.data);

const VOUCHER_REGEX = /^[A-Za-z0-9\-]{4,64}$/;
const MAX_CODES = 5000;

type BatchInfo = {
  id: number;
  total_codes: number;
  processed_count: number;
  success_count: number;
  failed_count: number;
  skipped_count: number;
  status: string; // running | completed | stopped_error | cancelled
  stop_reason?: string;
  started_at?: string | null;
  finished_at?: string | null;
};

type HistoryRow = {
  id: number;
  batch_id?: number | null;
  sequence: number;
  voucher_code: string;
  status: string; // pending | processing | success | failed | cancelled
  error_code?: string;
  message: string;
  idv_user_id?: string;
  amount: number;
  balance: number;
  voucher_trx_id?: string;
  redeem_time?: string;
  raw_response: string;
  redeemed_at?: string | null;
  created_at: string;
};

const maskCode = (code: string) => {
  if (!code) return "-";
  if (code.length <= 6) return code;
  return `${code.slice(0, 3)}${"•".repeat(Math.min(10, code.length - 6))}${code.slice(-3)}`;
};

const prettyJSON = (raw: string) => {
  if (!raw) return "{}";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
};

export default function IDVRedeemPage() {
  const {
    data: balance,
    error: balanceError,
    isValidating,
    mutate: mutateBalance,
  } = useSWR<{ balance: number; unit: string }>("/admin/redeem-center/idv/balance", fetcher, {
    revalidateOnFocus: false,
  });

  // Latest batch status (polls every 1.5s while running)
  const { data: latestBatch, mutate: mutateBatch } = useSWR<BatchInfo | null>(
    "/admin/redeem-center/idv/batches/latest",
    fetcher,
    {
      refreshInterval: (data) => (data?.status === "running" ? 1500 : 0),
    }
  );

  // History filters & pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const {
    data: historyRes,
    mutate: mutateHistory,
    isLoading: isHistoryLoading,
  } = useSWR(
    `/admin/redeem-center/idv/history?page=${page}&limit=${limit}&status=${statusFilter}&search=${encodeURIComponent(search)}`,
    paginatedFetcher,
    {
      refreshInterval: latestBatch?.status === "running" ? 2000 : 0,
    }
  );

  const histories: HistoryRow[] = Array.isArray(historyRes?.data) ? historyRes.data : [];
  const totalHistory: number = historyRes?.meta?.total ?? histories.length;

  // Refresh balance & history automatically when batch finishes
  const [prevBatchStatus, setPrevBatchStatus] = useState<string | undefined>(undefined);
  useEffect(() => {
    const cur = latestBatch?.status;
    if (prevBatchStatus === "running" && cur && cur !== "running") {
      mutateBalance();
      mutateHistory();
    }
    setPrevBatchStatus(cur);
  }, [latestBatch?.status, prevBatchStatus, mutateBalance, mutateHistory]);

  // Input state
  const [rawInput, setRawInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Reveal codes toggle
  const [showCodes, setShowCodes] = useState(false);

  // Selection for copy & deletion
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Modals
  const [confirmStartBulk, setConfirmStartBulk] = useState(false);
  const [confirmCancelBatch, setConfirmCancelBatch] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    isOpen: boolean;
    mode: "selected" | "all";
    isLoading: boolean;
  }>({ isOpen: false, mode: "selected", isLoading: false });

  const [responseModal, setResponseModal] = useState<HistoryRow | null>(null);
  const [copiedResp, setCopiedResp] = useState(false);
  const [copiedSelected, setCopiedSelected] = useState(false);

  // Parse pasted codes line by line (supports newline, comma, semicolon, whitespace)
  const parsedCodes = useMemo(() => {
    const lines = rawInput.split(/[\r\n,;]+/);
    const validUnique: string[] = [];
    const seen = new Set<string>();
    const invalid: { line: number; value: string }[] = [];
    let duplicates = 0;

    lines.forEach((line, idx) => {
      const trimmed = line.trim().toUpperCase();
      if (!trimmed) return;
      if (!VOUCHER_REGEX.test(trimmed)) {
        invalid.push({ line: idx + 1, value: trimmed });
        return;
      }
      if (seen.has(trimmed)) {
        duplicates++;
        return;
      }
      seen.add(trimmed);
      validUnique.push(trimmed);
    });

    return { validUnique, invalid, duplicates };
  }, [rawInput]);

  const isBatchRunning = latestBatch?.status === "running";

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setSubmitNotice({ type: "error", text: "Ukuran file maksimal 2 MB." });
      e.target.value = "";
      return;
    }
    try {
      const text = await file.text();
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
      setSubmitNotice(null);
    } catch {
      setSubmitNotice({ type: "error", text: "Gagal membaca file teks." });
    } finally {
      e.target.value = "";
    }
  };

  const handleSubmit = async () => {
    setSubmitNotice(null);
    if (parsedCodes.invalid.length > 0) {
      const sample = parsedCodes.invalid
        .slice(0, 3)
        .map((x) => `baris ${x.line}`)
        .join(", ");
      setSubmitNotice({
        type: "error",
        text: `Ada ${parsedCodes.invalid.length} kode tidak valid (${sample}). Kode harus 4-64 karakter huruf/angka/'-'.`,
      });
      return;
    }
    if (parsedCodes.validUnique.length === 0) {
      setSubmitNotice({ type: "error", text: "Masukkan minimal 1 kode voucher yang valid." });
      return;
    }
    if (parsedCodes.validUnique.length > MAX_CODES) {
      setSubmitNotice({
        type: "error",
        text: `Maksimal ${MAX_CODES} kode unik dalam satu antrean.`,
      });
      return;
    }

    if (parsedCodes.validUnique.length === 1) {
      await executeSingleRedeem(parsedCodes.validUnique[0]);
      return;
    }

    setConfirmStartBulk(true);
  };

  const executeSingleRedeem = async (code: string) => {
    setIsSubmitting(true);
    setSubmitNotice(null);
    try {
      const res = await api.post("/admin/redeem-center/idv/redeem", { voucher_code: code });
      const data = res.data?.data;
      setRawInput("");
      if (data?.balance != null) {
        mutateBalance({ balance: data.balance, unit: "UCOIN" }, false);
      } else {
        mutateBalance();
      }
      mutateHistory();
      setSubmitNotice({
        type: "success",
        text: `Voucher berhasil di-redeem (+${Number(data?.amount || 0).toLocaleString("id-ID")} Ucoin).`,
      });
    } catch (err: any) {
      mutateHistory();
      setSubmitNotice({
        type: "error",
        text: err.response?.data?.message || "Gagal redeem voucher.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeBulkRedeem = async () => {
    setIsSubmitting(true);
    setSubmitNotice(null);
    try {
      const res = await api.post("/admin/redeem-center/idv/redeem-bulk", {
        codes: parsedCodes.validUnique,
      });
      setConfirmStartBulk(false);
      setRawInput("");
      await mutateBatch();
      await mutateHistory();
      const accepted = res.data?.data?.accepted_count ?? parsedCodes.validUnique.length;
      setSubmitNotice({
        type: "success",
        text: `Antrean ${accepted} kode dimulai (diproses berurutan 1 per 1 dari atas).`,
      });
    } catch (err: any) {
      setConfirmStartBulk(false);
      setSubmitNotice({
        type: "error",
        text: err.response?.data?.message || "Gagal memulai antrean bulk redeem.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeCancelBatch = async () => {
    if (!latestBatch?.id) return;
    setIsCancelling(true);
    try {
      await api.post(`/admin/redeem-center/idv/batches/${latestBatch.id}/cancel`);
      setConfirmCancelBatch(false);
      await mutateBatch();
      await mutateHistory();
    } catch (err: any) {
      alert(err.response?.data?.message || "Gagal menghentikan antrean.");
    } finally {
      setIsCancelling(false);
    }
  };

  const deletableRows = histories.filter(
    (h) => h.status !== "pending" && h.status !== "processing"
  );

  // Salin kode berdasarkan daftar id (urutan mengikuti tabel, bukan urutan klik).
  // silent = true: tidak menampilkan alert jika gagal (dipakai oleh auto-copy).
  const copyCodesByIds = async (ids: number[], silent = false) => {
    const codes = histories
      .filter((h) => ids.includes(h.id))
      .map((h) => h.voucher_code);
    if (codes.length === 0) return;
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopiedSelected(true);
      setTimeout(() => setCopiedSelected(false), 2000);
    } catch {
      if (!silent) alert("Gagal menyalin kode.");
    }
  };

  const copySelectedCodes = () => copyCodesByIds(selectedIds);

  // Auto-copy dipanggil langsung di handler klik agar diizinkan oleh browser.
  const toggleSelectAll = () => {
    const next =
      selectedIds.length === deletableRows.length && deletableRows.length > 0
        ? []
        : deletableRows.map((h) => h.id);
    setSelectedIds(next);
    copyCodesByIds(next, true);
  };

  const toggleSelectOne = (id: number) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id];
    setSelectedIds(next);
    copyCodesByIds(next, true);
  };

  const executeDeleteHistory = async () => {
    setConfirmDelete((p) => ({ ...p, isLoading: true }));
    try {
      await api.delete("/admin/redeem-center/idv/history", {
        data:
          confirmDelete.mode === "all"
            ? { all: true }
            : { ids: selectedIds },
      });
      setConfirmDelete({ isOpen: false, mode: "selected", isLoading: false });
      setSelectedIds([]);
      await mutateHistory();
    } catch (err: any) {
      setConfirmDelete((p) => ({ ...p, isLoading: false }));
      alert(err.response?.data?.message || "Gagal menghapus riwayat.");
    }
  };

  const copyResponseJSON = async (raw: string) => {
    try {
      await navigator.clipboard.writeText(prettyJSON(raw));
      setCopiedResp(true);
      setTimeout(() => setCopiedResp(false), 2000);
    } catch {
      alert("Gagal menyalin response.");
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "success":
        return "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
      case "failed":
        return "bg-rose-500/10 text-rose-400 border-rose-500/30";
      case "processing":
        return "bg-sky-500/10 text-sky-300 border-sky-500/30";
      case "pending":
        return "bg-amber-500/10 text-amber-300 border-amber-500/30";
      case "cancelled":
        return "bg-slate-800 text-slate-400 border-slate-700";
      default:
        return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  const statusText = (status: string) => {
    switch (status) {
      case "success":
        return "Berhasil";
      case "failed":
        return "Gagal";
      case "processing":
        return "Memproses";
      case "pending":
        return "Antre";
      case "cancelled":
        return "Dibatalkan";
      default:
        return status;
    }
  };

  const batchProgressPct =
    latestBatch && latestBatch.total_codes > 0
      ? Math.round(
          ((latestBatch.processed_count + latestBatch.skipped_count) /
            latestBatch.total_codes) *
            100
        )
      : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5">
        <div className="flex gap-3">
          <Ticket className="h-5 w-5 text-indigo-300 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-xl font-bold text-white">IDV Redeem Center</h1>
            <p className="mt-1 text-sm text-slate-300">
              Redeem 1 atau ratusan/ribuan kode voucher IDV sekaligus ke saldo Ucoin. Semua kode diproses berurutan 1 per 1 dari baris paling atas dan riwayat tersimpan di database.
            </p>
          </div>
        </div>
      </div>

      {/* Saldo */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-950">
            <Coins className="h-5 w-5 text-indigo-400" />
          </div>
          <div>
            <p className="text-xs text-slate-400">Saldo akun IDV</p>
            <p className="text-lg font-black text-emerald-400">
              {balance
                ? `${balance.balance.toLocaleString("id-ID")} Ucoin`
                : balanceError
                ? "Gagal memuat"
                : "Memuat..."}
            </p>
          </div>
        </div>
        <button
          onClick={() => mutateBalance()}
          disabled={isValidating}
          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          title="Refresh saldo"
        >
          <RefreshCw className={`h-4 w-4 ${isValidating ? "animate-spin text-indigo-400" : ""}`} />
        </button>
      </div>

      {balanceError && (
        <p className="text-xs text-amber-400">
          {(balanceError as any).response?.data?.message ||
            "Saldo tidak bisa dimuat. Pastikan provider IDV sudah dikonfigurasi dan aktif."}
        </p>
      )}

      {/* Batch Progress Monitor */}
      {latestBatch && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {isBatchRunning ? (
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              ) : latestBatch.status === "completed" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-amber-400" />
              )}
              <div>
                <h2 className="text-sm font-bold text-white">
                  Antrean Bulk #{latestBatch.id} —{" "}
                  {isBatchRunning
                    ? "Sedang Berjalan (1 per 1 dari atas)"
                    : latestBatch.status === "completed"
                    ? "Selesai"
                    : latestBatch.status === "stopped_error"
                    ? "Berhenti Otomatis"
                    : "Dibatalkan"}
                </h2>
                {latestBatch.stop_reason && (
                  <p className="text-xs text-amber-300 mt-0.5">{latestBatch.stop_reason}</p>
                )}
              </div>
            </div>

            {isBatchRunning && (
              <button
                type="button"
                onClick={() => setConfirmCancelBatch(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 transition"
              >
                <StopCircle className="h-3.5 w-3.5" />
                Hentikan Antrean
              </button>
            )}
          </div>

          <div className="w-full h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isBatchRunning ? "bg-indigo-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, batchProgressPct)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Diproses:{" "}
              <strong className="text-white">
                {latestBatch.processed_count} / {latestBatch.total_codes}
              </strong>{" "}
              ({batchProgressPct}%)
            </span>
            <div className="flex items-center gap-3">
              <span className="text-emerald-400 font-semibold">
                {latestBatch.success_count} Berhasil
              </span>
              <span className="text-rose-400 font-semibold">
                {latestBatch.failed_count} Gagal
              </span>
              {latestBatch.skipped_count > 0 && (
                <span className="text-slate-400 font-semibold">
                  {latestBatch.skipped_count} Dibatalkan
                </span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Form Redeem (1 atau Banyak Kode) */}
      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Input Kode Voucher</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Masukkan 1 kode atau tempel ratusan hingga ribuan kode (1 kode per baris). Diproses berurutan dari baris teratas.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer transition">
            <Upload className="h-3.5 w-3.5 text-indigo-400" />
            <span>Impor .txt / .csv</span>
            <input
              type="file"
              accept=".txt,.csv,text/plain"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <textarea
          rows={6}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value.toUpperCase())}
          placeholder={"Contoh (1 kode per baris):\nPT1ZB3GCGDWWSRLJ\nAB2CD3EFGH45IJKL\n..."}
          autoComplete="off"
          spellCheck={false}
          disabled={isSubmitting || isBatchRunning}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500 disabled:opacity-60"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            <span>
              Kode valid siap proses:{" "}
              <strong className="text-emerald-400">{parsedCodes.validUnique.length}</strong>
            </span>
            {parsedCodes.duplicates > 0 && (
              <span className="text-amber-300">
                {parsedCodes.duplicates} duplikat diabaikan
              </span>
            )}
            {parsedCodes.invalid.length > 0 && (
              <span className="text-rose-400 font-semibold">
                {parsedCodes.invalid.length} baris tidak valid
              </span>
            )}
          </div>
          {rawInput && (
            <button
              type="button"
              onClick={() => setRawInput("")}
              className="text-slate-400 hover:text-white text-[11px]"
            >
              Kosongkan Input
            </button>
          )}
        </div>

        <p className="text-[11px] text-amber-300/80">
          Catatan keamanan: IDV memblokir akun sementara jika redeem gagal berturut-turut (error E013). Antrean backend akan otomatis berhenti jika mendeteksi E013 atau E100 agar akun tetap aman.
        </p>

        {submitNotice && (
          <div
            className={`rounded-xl border p-3.5 text-xs flex items-center gap-2 ${
              submitNotice.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {submitNotice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{submitNotice.text}</span>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={
              isSubmitting ||
              isBatchRunning ||
              parsedCodes.validUnique.length === 0 ||
              parsedCodes.invalid.length > 0
            }
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Ticket className="h-4 w-4" />
            {isSubmitting
              ? "Memproses..."
              : isBatchRunning
              ? "Antrean Sedang Berjalan..."
              : parsedCodes.validUnique.length > 1
              ? `Redeem ${parsedCodes.validUnique.length} Kode (Urut 1/1)`
              : "Redeem Voucher"}
          </button>
        </div>
      </section>

      {/* Riwayat Redeem Persisten */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-xl">
        <div className="p-5 border-b border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">Riwayat Redeem IDV</h2>
                <p className="text-xs text-slate-400">
                  Menyimpan status kode dan response lengkap dari IDV. Centang baris untuk menyalin kode otomatis. Hapus hanya dilakukan setelah konfirmasi.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCodes((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 border border-slate-700"
              >
                {showCodes ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showCodes ? "Sembunyikan Kode" : "Tampilkan Kode"}
              </button>

              {selectedIds.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={copySelectedCodes}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition"
                  >
                    {copiedSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin Terpilih ({selectedIds.length})
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({ isOpen: true, mode: "selected", isLoading: false })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Terpilih ({selectedIds.length})
                  </button>
                </>
              )}

              {totalHistory > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({ isOpen: true, mode: "all", isLoading: false })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Semua
                </button>
              )}
            </div>
          </div>

          {/* Filter & Search */}
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
                setSelectedIds([]);
              }}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="">Semua Status</option>
              <option value="success">Berhasil</option>
              <option value="failed">Gagal</option>
              <option value="pending">Antre</option>
              <option value="processing">Memproses</option>
              <option value="cancelled">Dibatalkan</option>
            </select>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari kode voucher, ID transaksi, error code, atau pesan..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-9 pr-4 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="button"
              onClick={() => mutateHistory()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs text-slate-200 border border-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isHistoryLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400">
                <th className="py-3 px-4 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      deletableRows.length > 0 && selectedIds.length === deletableRows.length
                    }
                    onChange={toggleSelectAll}
                    className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-indigo-600 focus:ring-0"
                  />
                </th>
                <th className="py-3 px-3">Kode Voucher</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Nominal / Trx ID</th>
                <th className="py-3 px-3">Pesan / Keterangan</th>
                <th className="py-3 px-3">Waktu</th>
                <th className="py-3 px-4 text-right">Response IDV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {histories.length > 0 ? (
                histories.map((h) => {
                  const locked = h.status === "pending" || h.status === "processing";
                  const checked = selectedIds.includes(h.id);
                  return (
                    <tr key={h.id} className="hover:bg-slate-800/20 transition-colors">
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={checked}
                          onChange={() => toggleSelectOne(h.id)}
                          className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-indigo-600 focus:ring-0 disabled:opacity-30"
                        />
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-100">
                        {showCodes ? h.voucher_code : maskCode(h.voucher_code)}
                        {h.batch_id && (
                          <span className="block text-[10px] text-slate-500">
                            Batch #{h.batch_id} · #{h.sequence}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadge(
                            h.status
                          )}`}
                        >
                          {statusText(h.status)}
                          {h.error_code && h.error_code !== "OK" ? ` (${h.error_code})` : ""}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {h.status === "success" ? (
                          <div>
                            <span className="font-bold text-emerald-400 block">
                              +{h.amount.toLocaleString("id-ID")} Ucoin
                            </span>
                            {h.voucher_trx_id && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {h.voucher_trx_id}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-300 max-w-xs truncate" title={h.message}>
                        {h.message || "-"}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-slate-400 whitespace-nowrap">
                        {new Date(h.redeemed_at || h.created_at).toLocaleString("id-ID", {
                          dateStyle: "short",
                          timeStyle: "medium",
                        })}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setResponseModal(h)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-indigo-300 border border-slate-700 transition"
                        >
                          <FileText className="h-3 w-3" />
                          Response
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    {isHistoryLoading ? "Memuat riwayat..." : "Belum ada riwayat redeem IDV."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalItems={totalHistory}
          limit={limit}
          onPageChange={(p) => {
            setPage(p);
            setSelectedIds([]);
          }}
          onLimitChange={(l) => {
            setLimit(l);
            setPage(1);
            setSelectedIds([]);
          }}
          isLoading={isHistoryLoading}
        />
      </section>

      {/* Modal Response IDV */}
      {responseModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setResponseModal(null)}
          >
            <div
              className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-indigo-400" />
                    Response IDV
                  </h3>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">
                    Kode: {showCodes ? responseModal.voucher_code : maskCode(responseModal.voucher_code)} ·{" "}
                    <span className={responseModal.status === "success" ? "text-emerald-400" : "text-rose-400"}>
                      {statusText(responseModal.status)}
                    </span>
                  </p>
                </div>
                <button
                  onClick={() => setResponseModal(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Raw JSON Response dari server IDV:</span>
                <button
                  type="button"
                  onClick={() => copyResponseJSON(responseModal.raw_response)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-slate-200"
                >
                  {copiedResp ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin JSON</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs font-mono text-emerald-300 whitespace-pre-wrap break-all max-h-80 overflow-auto">
                {prettyJSON(responseModal.raw_response)}
              </pre>
            </div>
          </div>,
          document.body
        )}

      {/* Konfirmasi Mulai Bulk Redeem */}
      <ConfirmModal
        isOpen={confirmStartBulk}
        onClose={() => !isSubmitting && setConfirmStartBulk(false)}
        onConfirm={executeBulkRedeem}
        variant="primary"
        isLoading={isSubmitting}
        title="Mulai Bulk Redeem IDV?"
        confirmText={`Proses ${parsedCodes.validUnique.length} Kode`}
        message={
          <span>
            Sistem akan memproses <strong>{parsedCodes.validUnique.length}</strong> kode voucher secara berurutan{" "}
            <strong>1 per 1 dari baris paling atas</strong>. Proses berjalan di server dan otomatis berhenti jika terjadi error blokir/limit (E013) atau maintenance (E100).
          </span>
        }
      />

      {/* Konfirmasi Hentikan Antrean */}
      <ConfirmModal
        isOpen={confirmCancelBatch}
        onClose={() => !isCancelling && setConfirmCancelBatch(false)}
        onConfirm={executeCancelBatch}
        variant="warning"
        isLoading={isCancelling}
        title="Hentikan Antrean Redeem?"
        confirmText="Ya, Hentikan"
        message="Sisa kode yang belum diproses pada antrean aktif akan dibatalkan. Kode yang sudah selesai tetap tersimpan di riwayat."
      />

      {/* Konfirmasi Hapus Riwayat (Persetujuan User) */}
      <ConfirmModal
        isOpen={confirmDelete.isOpen}
        onClose={() =>
          !confirmDelete.isLoading &&
          setConfirmDelete({ isOpen: false, mode: "selected", isLoading: false })
        }
        onConfirm={executeDeleteHistory}
        variant="danger"
        isLoading={confirmDelete.isLoading}
        title={
          confirmDelete.mode === "all"
            ? "Hapus Semua Riwayat Redeem?"
            : `Hapus ${selectedIds.length} Riwayat Terpilih?`
        }
        confirmText="Ya, Hapus Permanen"
        message={
          confirmDelete.mode === "all"
            ? "Semua riwayat redeem IDV yang sudah selesai (beserta response IDV-nya) akan dihapus permanen dari database."
            : `${selectedIds.length} data riwayat redeem IDV yang dipilih akan dihapus permanen dari database.`
        }
      />
    </div>
  );
}