"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { createPortal } from "react-dom";
import {
  AlertCircle, CheckCircle2, Code2, Download, Loader2, RefreshCw, Search, Send, StopCircle, Trash2, X,
} from "lucide-react";
import { api } from "@/lib/api";
import { otomaxResponse } from "@/lib/otomax-response";
import ConfirmModal from "@/components/ConfirmModal";
import Pagination from "@/components/Pagination";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);
const paginatedFetcher = (url: string) => api.get(url).then((res) => res.data);

type DeleteScope = { all: boolean; ids?: number[] };
type DeletePreview = { total: number; processing: number; max_id: number };
type IDVCategory = "game" | "voucher";
const idvLabels: Record<IDVCategory, string> = { game: "Game", voucher: "Voucher" };

type ManualProvider = {
  id: number; name: string; code: string; is_active: boolean; supports_manual: boolean;
  currency_code: string; currency_symbol: string;
};
type ManualOrder = {
  idv_category?: IDVCategory;
  id: number; batch_id: number; sequence: number; provider_code: string; product_code: string;
  target: string; server_id: string; ref_id: string; provider_order_id: string; status: string;
  provider_status: string; message: string; sn: string; raw_response: string; cost_idr: number;
  created_at: string;
};
type ActiveBatch = {
  id: number; mode: string; provider_code: string; product_code: string; qty: number; status: string;
  stop_reason: string; counts: Record<string, number>;
};
type Preview = { count: number; first: string[]; last: string[]; need_2fa: boolean; max_qty: number };
type BulkCheckStatus = {
  running: boolean;
  cancelled: boolean;
  total: number;
  checkable: number;
  dispatched: number;
  completed: number;
  success: number;
  failed: number;
  processing: number;
  skipped: number;
  errors: number;
  started_at?: string | null;
  finished_at?: string | null;
};

const todayWIB = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
const canRehit = (order: ManualOrder) =>
  order.status === "cancelled" && !order.provider_order_id && !order.raw_response;

const FINAL = ["success", "failed", "cancelled"];
const statusMeta: Record<string, { t: string; c: string }> = {
  queued: { t: "Antre", c: "bg-amber-500/10 text-amber-300 border-amber-500/30" },
  sending: { t: "Mengirim", c: "bg-sky-500/10 text-sky-300 border-sky-500/30" },
  processing: { t: "Diproses", c: "bg-sky-500/10 text-sky-300 border-sky-500/30" },
  success: { t: "Sukses", c: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
  failed: { t: "Gagal", c: "bg-rose-500/10 text-rose-400 border-rose-500/30" },
  cancelled: { t: "Dibatalkan", c: "bg-slate-800 text-slate-400 border-slate-700" },
};

export default function ManualOrderPage() {
  const { data: providers } = useSWR<ManualProvider[]>("/admin/manual-orders/providers", fetcher);
  const usable = (providers || []).filter((p) => p.supports_manual && p.is_active);

  // ---- form ----
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [providerId, setProviderId] = useState(0);
  const [idvCategory, setIdvCategory] = useState<IDVCategory | "">("");
  const [productCode, setProductCode] = useState("");
  const [target, setTarget] = useState("");
  const [serverId, setServerId] = useState("");
  const [qty, setQty] = useState("10");
  const [targetMode, setTargetMode] = useState<"same" | "sequential">("same");
  const [cost, setCost] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const pid = providerId || usable[0]?.id || 0;
  const prov = usable.find((p) => p.id === pid);
  const isIDV = prov?.code.toLowerCase() === "idv";
  const isIDVVoucher = isIDV && idvCategory === "voucher";

  // ---- batch aktif ----
  const { data: batches, mutate: mutateBatches } = useSWR<ActiveBatch[]>(
    "/admin/manual-orders/batches/active", fetcher,
    { refreshInterval: (d) => (d && d.length > 0 ? 2000 : 8000) }
  );
  const hasActive = (batches || []).length > 0;

  // ---- bulk check status ----
  const { data: bulkCheck, mutate: mutateBulkCheck } = useSWR<BulkCheckStatus>(
    "/admin/manual-orders/bulk-check-status",
    fetcher,
    { refreshInterval: (d) => (d?.running ? 1000 : 0) }
  );
  const [startingBulkCheck, setStartingBulkCheck] = useState(false);
  const [hideBulkCheckCard, setHideBulkCheckCard] = useState(false);
  const prevBulkRunning = useRef(false);

  // ---- riwayat ----
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState(todayWIB);
  const [endDate, setEndDate] = useState(todayWIB);
  const [retryOrders, setRetryOrders] = useState<ManualOrder[]>([]);
  const [retryCode, setRetryCode] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [checkingId, setCheckingId] = useState<number | null>(null);

  const filterQuery = () => {
    const q = new URLSearchParams();
    if (statusFilter) q.set("status", statusFilter);
    if (providerFilter) q.set("provider_id", providerFilter);
    if (search) q.set("search", search);
    if (startDate) q.set("start_date", startDate);
    if (endDate) q.set("end_date", endDate);
    return q;
  };
  const histQ = filterQuery();
  histQ.set("page", String(page));
  histQ.set("limit", String(limit));
  const { data: histRes, mutate: mutateHist, isLoading } = useSWR(
    `/admin/manual-orders/history?${histQ.toString()}`, paginatedFetcher,
    { refreshInterval: (result) =>
        hasActive || bulkCheck?.running || result?.data?.some((o: ManualOrder) => !FINAL.includes(o.status)) ? 2000 : 0 }
  );
  const rows: ManualOrder[] = Array.isArray(histRes?.data) ? histRes.data : [];
  const total: number = histRes?.meta?.total ?? rows.length;
  const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
  useEffect(() => {
    setSelectedIds([]);
  }, [statusFilter, providerFilter, search, startDate, endDate, page, limit]);
  const cancelledOrders = selectedRows.filter(canRehit);
  const deletableIds = selectedRows
    .filter((r) => FINAL.includes(r.status) || r.status === "processing")
    .map((r) => r.id);
  const selectedCheckableIds = selectedRows
    .filter((r) => r.status === "sending" || r.status === "processing")
    .map((r) => r.id);

  useEffect(() => {
    const isRunning = Boolean(bulkCheck?.running);
    if (isRunning) {
      setHideBulkCheckCard(false);
    } else if (prevBulkRunning.current && !isRunning) {
      void mutateHist();
    }
    prevBulkRunning.current = isRunning;
  }, [bulkCheck?.running, mutateHist]);

  const [responseModal, setResponseModal] = useState<ManualOrder | null>(null);
  const [del, setDel] = useState<{ scope: DeleteScope; preview: DeletePreview } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [delCode, setDelCode] = useState("");
  const [cancelId, setCancelId] = useState<number | null>(null);

  // ---- aksi form ----
  const previewPayload = () => ({
    mode, provider_id: pid, qty: mode === "bulk" ? Number(qty) : 1,
    ...(isIDV ? { idv_category: idvCategory } : {}),
    ...(!isIDVVoucher ? { target: target.trim(), target_mode: mode === "bulk" ? targetMode : "same" } : {}),
  });

  const buildPayload = () => ({
    ...previewPayload(), product_code: productCode.trim(),
    ...(!isIDVVoucher ? { server_id: serverId.trim() } : {}),
    cost_per_order: cost.trim() === "" ? null : Number(cost),
  });

  const openPreview = async () => {
    setNotice(null);
    if (!pid) return setNotice({ ok: false, text: "Pilih provider terlebih dahulu." });
    if (isIDV && !idvCategory) return setNotice({ ok: false, text: "Pilih kategori IDV Game atau Voucher." });
    if (!productCode.trim()) return setNotice({ ok: false, text: "Kode produk wajib diisi." });
    if (!isIDVVoucher && !target.trim()) return setNotice({ ok: false, text: "Nomor tujuan wajib diisi." });
    if (mode === "bulk" && !(Number(qty) >= 1)) return setNotice({ ok: false, text: "Qty tidak valid." });
    try {
      const res = await api.post("/admin/manual-orders/preview", previewPayload());
      setCode("");
      setPreview(res.data.data);
    } catch (e: any) {
      setNotice({ ok: false, text: e.response?.data?.message || "Gagal membuat pratinjau." });
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      await api.post("/admin/manual-orders", { ...buildPayload(), code });
      setPreview(null);
      setNotice({ ok: true, text: "Order dibuat dan sedang dikirim (10 trx/detik)." });
      if (mode === "bulk") setQty("10");
      await Promise.all([mutateBatches(), mutateHist()]);
    } catch (e: any) {
      setPreview(null);
      setNotice({ ok: false, text: e.response?.data?.message || "Gagal membuat order." });
    } finally {
      setSubmitting(false);
    }
  };

  const cancelBatch = async () => {
    if (!cancelId) return;
    try {
      await api.post(`/admin/manual-orders/batches/${cancelId}/cancel`);
      setCancelId(null);
      await Promise.all([mutateBatches(), mutateHist()]);
    } catch (e: any) {
      alert(e.response?.data?.message || "Gagal menghentikan batch.");
    }
  };

  const rehit = async () => {
    if (retrying || !retryOrders.length) return;
    setRetrying(true);
    try {
      await api.post("/admin/manual-orders/rehit", { ids: retryOrders.map((o) => o.id), code: retryCode });
      setRetryOrders([]);
      setSelectedIds([]);
      setStatusFilter("");
      setSearch("");
      setStartDate(todayWIB());
      setEndDate(todayWIB());
      setPage(1);
      setNotice({ ok: true, text: retryOrders.length + " order kembali masuk antrean." });
      void mutateBatches();
      void mutateHist();
    } catch (e: any) {
      alert(e.response?.data?.message || "Gagal melakukan rehit. Periksa riwayat sebelum mencoba lagi.");
      void mutateHist();
    } finally {
      setRetryCode("");
      setRetrying(false);
    }
  };

  const checkStatus = async (id: number) => {
    setCheckingId(id);
    try {
      await api.post(`/admin/manual-orders/${id}/check-status`);
      await mutateHist();
    } catch (e: any) {
      alert(e.response?.data?.message || "Gagal mengecek status.");
    } finally {
      setCheckingId((prev) => (prev === id ? null : prev));
    }
  };

  const startBulkCheck = async () => {
    if (selectedCheckableIds.length === 0) return;
    setStartingBulkCheck(true);
    setHideBulkCheckCard(false);
    try {
      const res = await api.post("/admin/manual-orders/bulk-check-status", {
        ids: selectedCheckableIds,
      });
      await mutateBulkCheck(res.data?.data, false);
      setSelectedIds([]);
      await mutateHist();
    } catch (e: any) {
      alert(e.response?.data?.message || "Gagal menjalankan bulk check status.");
    } finally {
      setStartingBulkCheck(false);
    }
  };

  const cancelBulkCheck = async () => {
    try {
      const res = await api.post("/admin/manual-orders/bulk-check-status/cancel");
      await mutateBulkCheck(res.data?.data, false);
      await mutateHist();
    } catch (e: any) {
      alert(e.response?.data?.message || "Gagal menghentikan bulk check status.");
    }
  };

  const previewDelete = async (scope: DeleteScope, changed = false) => {
    setDeleteBusy(true);
    setDelCode("");
    setDeleteError("");
    try {
      const res = await api.post("/admin/manual-orders/history/delete-preview", scope);
      const preview: DeletePreview = res.data.data;
      if (!preview.total) {
        setDel(null);
        alert("Tidak ada riwayat yang dapat dihapus. Order Antre dan Mengirim dilewati.");
        void mutateHist();
        return;
      }
      setDel({ scope, preview });
      if (changed) setDeleteError("Status order berubah. Periksa jumlah terbaru sebelum mengonfirmasi lagi.");
    } catch (e: any) {
      setDel(null);
      alert(e.response?.data?.message || "Gagal menghitung riwayat yang akan dihapus.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const doDelete = async () => {
    if (!del || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await api.delete("/admin/manual-orders/history", {
        data: { ...del.scope, confirmed: del.preview, code: del.scope.all ? delCode : undefined },
      });
      setDel(null);
      setDelCode("");
      setSelectedIds([]);
      if (del.scope.all || del.preview.total === rows.length) setPage(1);
      void mutateHist();
      void mutateBatches();
    } catch (e: any) {
      if (e.response?.status === 409) {
        await previewDelete(del.scope, true);
      } else {
        setDeleteError(e.response?.data?.message || "Gagal menghapus riwayat.");
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const exportXlsx = async () => {
    try {
      const q = selectedIds.length > 0 ? new URLSearchParams({ ids: selectedIds.join(",") }) : filterQuery();
      const res = await api.get(`/admin/manual-orders/export?${q.toString()}`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `riwayat-order-manual-${Date.now()}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Gagal mengunduh XLSX.");
    }
  };

  const toggleAll = () =>
    setSelectedIds(selectedIds.length === rows.length && rows.length > 0 ? [] : rows.map((r) => r.id));
  const toggleOne = (id: number) =>
    setSelectedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const pillBtn = (active: boolean) =>
    `p-2 rounded-xl border text-center text-xs transition-all ${
      active ? "bg-indigo-600/10 border-indigo-500 text-indigo-300 font-bold" : "bg-slate-950 border-slate-800 text-slate-400"
    }`;
  const input = "w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-xs text-slate-200 focus:outline-none focus:border-indigo-500";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
        <div className="flex gap-3">
          <Send className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-xl font-bold text-white">Order Manual ke Provider</h1>
            <p className="mt-1 text-sm text-slate-300">
              Kirim order langsung ke provider dengan kode produk bebas. Order ini memakai saldo provider dan <strong>tidak bisa dibatalkan</strong> setelah terkirim.
              {isIDVVoucher ? "Periksa kode produk dan jumlah voucher dengan teliti." : "Periksa kode produk dan nomor tujuan dengan teliti."}
            </p>
          </div>
        </div>
      </div>

      {/* Batch aktif */}
      {(batches || []).map((b) => {
        const done = (b.counts.success || 0) + (b.counts.failed || 0) + (b.counts.cancelled || 0);
        const pct = b.qty > 0 ? Math.round((done / b.qty) * 100) : 0;
        return (
          <section key={b.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Loader2 className={`h-4 w-4 text-indigo-400 ${b.status === "running" ? "animate-spin" : ""}`} />
                Batch #{b.id} · {b.provider_code} · {b.product_code}
                <span className="text-xs font-normal text-slate-400">
                  {b.status === "running" ? "mengirim" : b.status === "stopped_error" ? "berhenti otomatis" : "menunggu hasil provider"}
                </span>
              </div>
              {b.status === "running" && (
                <button onClick={() => setCancelId(b.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300">
                  <StopCircle className="h-3.5 w-3.5" /> Hentikan
                </button>
              )}
            </div>
            <div className="h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-400">
              <span>Selesai {done}/{b.qty}</span>
              <span className="text-emerald-400">{b.counts.success || 0} sukses</span>
              <span className="text-rose-400">{b.counts.failed || 0} gagal</span>
              <span className="text-sky-300">{(b.counts.processing || 0) + (b.counts.sending || 0)} diproses</span>
              <span className="text-amber-300">{b.counts.queued || 0} antre</span>
            </div>
            {b.stop_reason && <p className="text-xs text-amber-300">{b.stop_reason}</p>}
          </section>
        );
      })}

      {/* Form */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="grid grid-cols-2 gap-2 max-w-sm">
          <button className={pillBtn(mode === "single")} onClick={() => setMode("single")}>Single Order</button>
          <button className={pillBtn(mode === "bulk")} onClick={() => setMode("bulk")}>Bulk Order</button>
        </div>

        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <label className="text-slate-300">Provider *
            <select value={pid} onChange={(e) => {
              setProviderId(Number(e.target.value));
              setIdvCategory("");
            }} className={`${input} mt-1`}>
              {usable.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
            </select>
          </label>
          {isIDV && (
            <label className="text-slate-300">Kategori IDV *
              <select required value={idvCategory} onChange={(e) => {
                const selected = e.target.value as IDVCategory;
                setIdvCategory(selected);
                if (selected === "voucher") {
                  setTarget("");
                  setServerId("");
                  setTargetMode("same");
                }
              }} className={`${input} mt-1`}>
                <option value="" disabled>Pilih kategori</option>
                <option value="game">Game</option>
                <option value="voucher">Voucher</option>
              </select>
            </label>
          )}
          <label className="text-slate-300">Kode Produk / SKU Provider *
            <input value={productCode} onChange={(e) => setProductCode(e.target.value)} placeholder="Kode di sisi provider" className={`${input} mt-1 font-mono`} />
          </label>
          {!isIDVVoucher && (
            <>
              <label className="text-slate-300">{mode === "bulk" ? "Nomor Tujuan (awal) *" : "Nomor Tujuan *"}
                <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Nomor / ID tujuan" className={`${input} mt-1 font-mono`} />
              </label>
              <label className="text-slate-300">Server / Zone ID (opsional)
                <input value={serverId} onChange={(e) => setServerId(e.target.value)} className={`${input} mt-1 font-mono`} />
              </label>
            </>
          )}
          {mode === "bulk" && (
            <label className="text-slate-300">Qty (maks 500) *
              <input type="number" min={1} max={500} value={qty} onChange={(e) => setQty(e.target.value)} className={`${input} mt-1`} />
            </label>
          )}
          {mode === "bulk" && !isIDVVoucher && (
            <div className="text-slate-300">Mode Nomor Tujuan
              <div className="grid grid-cols-2 gap-2 mt-1">
                <button type="button" className={pillBtn(targetMode === "same")} onClick={() => setTargetMode("same")}>Sama semua</button>
                <button type="button" className={pillBtn(targetMode === "sequential")} onClick={() => setTargetMode("sequential")}>Berurutan (+1)</button>
              </div>
              {targetMode === "sequential" && (
                <p className="text-[10px] text-amber-300 mt-1">Hanya untuk nomor angka (pulsa, PLN, voucher). Jangan dipakai untuk ID game.</p>
              )}
            </div>
          )}
          <label className="text-slate-300">Harga modal per order (opsional{prov ? `, dalam ${prov.currency_code}` : ""})
            <input type="number" step="any" min="0" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Kosong = tidak dihitung di Keuangan" className={`${input} mt-1 font-mono`} />
          </label>
        </div>

        {notice && (
          <div className={`rounded-xl border p-3 text-xs flex items-center gap-2 ${notice.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200" : "border-rose-500/30 bg-rose-500/10 text-rose-200"}`}>
            {notice.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <AlertCircle className="h-4 w-4 text-rose-400" />}
            {notice.text}
          </div>
        )}
        <button onClick={openPreview} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500">
          <Send className="h-4 w-4" /> Periksa &amp; Kirim
        </button>
      </section>

      {/* Bulk check status progress */}
      {bulkCheck && bulkCheck.total > 0 && !hideBulkCheckCard && (
        <section className="rounded-2xl border border-sky-500/30 bg-slate-900 p-5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <RefreshCw className={`h-4 w-4 text-sky-400 ${bulkCheck.running ? "animate-spin" : ""}`} />
              Bulk Check Status
              <span className="text-xs font-normal text-slate-400">
                {bulkCheck.running
                  ? "berjalan 10 order/detik"
                  : bulkCheck.cancelled
                    ? "dihentikan"
                    : "selesai"}
              </span>
            </div>
            {bulkCheck.running ? (
              <button
                onClick={cancelBulkCheck}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300"
              >
                <StopCircle className="h-3.5 w-3.5" /> Hentikan
              </button>
            ) : (
              <button
                onClick={() => setHideBulkCheckCard(true)}
                className="text-slate-400 hover:text-white p-1"
                title="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-500 transition-all"
              style={{
                width: `${
                  bulkCheck.checkable > 0
                    ? Math.min(100, Math.round((bulkCheck.completed / bulkCheck.checkable) * 100))
                    : 100
                }%`,
              }}
            />
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-400">
            <span>
              Terkirim {bulkCheck.dispatched}/{bulkCheck.checkable} · Selesai {bulkCheck.completed}/{bulkCheck.checkable}
            </span>
            <span className="text-emerald-400">{bulkCheck.success} sukses</span>
            <span className="text-rose-400">{bulkCheck.failed} gagal</span>
            <span className="text-sky-300">{bulkCheck.processing} masih diproses</span>
            {bulkCheck.skipped > 0 && <span className="text-slate-500">{bulkCheck.skipped} dilewati</span>}
            {bulkCheck.errors > 0 && <span className="text-amber-300">{bulkCheck.errors} error koneksi</span>}
          </div>
        </section>
      )}

      {/* Riwayat */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Riwayat Order Manual</h2>
            <div className="flex flex-wrap gap-2">
              <button onClick={exportXlsx} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/20 border border-emerald-500/30 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                <Download className="h-3.5 w-3.5" /> Unduh XLSX {selectedIds.length > 0 ? `(${selectedIds.length} terpilih)` : "(sesuai filter)"}
              </button>
              {selectedIds.length > 0 && (
                <>
                  {cancelledOrders.length > 0 && (
                    <button onClick={() => setRetryOrders(cancelledOrders)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300">
                      <Send className="h-3.5 w-3.5" /> Rehit Dibatalkan ({cancelledOrders.length})
                    </button>
                  )}
                  <button
                    onClick={startBulkCheck}
                    disabled={startingBulkCheck || Boolean(bulkCheck?.running) || selectedCheckableIds.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600/20 border border-sky-500/30 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-600/30 disabled:opacity-40 disabled:cursor-not-allowed"
                    title={
                      selectedCheckableIds.length > 0
                        ? `Cek status ${selectedCheckableIds.length} order terpilih (10 order/detik)`
                        : "Pilih order berstatus Mengirim atau Diproses untuk cek status"
                    }
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${startingBulkCheck || bulkCheck?.running ? "animate-spin" : ""}`} />
                    Cek Status Terpilih ({selectedCheckableIds.length})
                  </button>
                  <button
                    onClick={() => previewDelete({ all: false, ids: deletableIds })}
                    disabled={deleteBusy || deletableIds.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed"
                    title={
                      deletableIds.length > 0
                        ? `Hapus ${deletableIds.length} riwayat terpilih`
                        : "Order Antre dan Mengirim belum bisa dihapus"
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus Terpilih ({deletableIds.length})
                  </button>
                </>
              )}
              {total > 0 && (
                <button disabled={deleteBusy} onClick={() => previewDelete({ all: true })} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white">
                  <Trash2 className="h-3.5 w-3.5" /> Hapus Semua
                </button>
              )}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-5">
            <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); setSelectedIds([]); }} className={input}>
              <option value="">Semua Status</option>
              <option value="success">Sukses</option><option value="failed">Gagal</option>
              <option value="processing">Antre/Diproses</option><option value="cancelled">Dibatalkan</option>
            </select>
            <select value={providerFilter} onChange={(e) => { setProviderFilter(e.target.value); setPage(1); setSelectedIds([]); }} className={input}>
              <option value="">Semua Provider</option>
              {(providers || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} className={input} />
            <input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} className={input} />
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Cari tujuan / ref / SKU..." className={`${input} pl-9`} />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[900px]">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400">
                <th className="py-3 px-4 w-10"><input type="checkbox" checked={rows.length > 0 && selectedIds.length === rows.length} onChange={toggleAll} /></th>
                <th className="py-3 px-3">Waktu</th><th className="py-3 px-3">Provider / SKU</th>
                <th className="py-3 px-3">Tujuan</th><th className="py-3 px-3">Ref ID</th>
                <th className="py-3 px-3">Status</th><th className="py-3 px-3">SN / Pesan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {rows.length > 0 ? rows.map((r) => {
                const m = statusMeta[r.status] || statusMeta.processing;
                const canCheck = r.status === "sending" || r.status === "processing";
                const checkTitle = canCheck
                  ? "Cek status ke provider"
                  : r.status === "queued"
                    ? "Order masih dalam antrean"
                    : r.status === "cancelled"
                      ? "Order sudah dibatalkan"
                      : "Status order sudah final";
                return (
                  <tr key={r.id} className="hover:bg-slate-800/20">
                    <td className="py-3 px-4"><input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => toggleOne(r.id)} /></td>
                    <td className="py-3 px-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "medium" })}
                      <span className="block text-slate-500">Batch #{r.batch_id} · #{r.sequence}</span>
                    </td>
                    <td className="py-3 px-3"><span className="font-semibold text-slate-200">{r.provider_code}{r.idv_category && ` · ${idvLabels[r.idv_category]}`}</span><span className="block font-mono text-[10px] text-slate-400">{r.product_code}</span></td>
                    <td className="py-3 px-3 font-mono text-slate-100">{r.target || "—"}{r.server_id ? ` (${r.server_id})` : ""}</td>
                    <td className="py-3 px-3 font-mono text-[10px] text-slate-400">{r.ref_id}</td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${m.c}`}>{m.t}</span>
                      {r.provider_status && <span className="block text-[10px] text-slate-500 mt-0.5">{r.provider_status}</span>}
                    </td>
                    <td className="py-3 px-3 max-w-xs text-slate-300">
                      {r.sn && <span className="block font-mono text-emerald-300 truncate" title={r.sn}>{r.sn}</span>}
                      <span className="block truncate text-slate-400" title={r.message}>{r.message || "-"}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canRehit(r) ? (
                        <button onClick={() => setRetryOrders([r])}
                          className="mr-1.5 inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-300">
                          <Send className="h-3 w-3" /> Rehit
                        </button>
                      ) : <button
                        onClick={() => checkStatus(r.id)}
                        disabled={!canCheck || checkingId === r.id}
                        title={checkTitle}
                        className="mr-1.5 inline-flex items-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-[11px] text-sky-300 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <RefreshCw className={`h-3 w-3 ${checkingId === r.id ? "animate-spin" : ""}`} /> Cek
                      </button>}
                      <button onClick={() => setResponseModal(r)} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-[11px] text-indigo-300">
                        <Code2 className="h-3 w-3" /> Response
                      </button>
                    </td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={8} className="py-12 text-center text-slate-500">{isLoading ? "Memuat riwayat..." : "Belum ada riwayat order manual."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination currentPage={page} totalItems={total} limit={limit}
          onPageChange={(p) => { setPage(p); setSelectedIds([]); }}
          onLimitChange={(l) => { setLimit(l); setPage(1); setSelectedIds([]); }} isLoading={isLoading} />
      </section>

      <ConfirmModal
        isOpen={retryOrders.length > 0}
        onClose={() => { if (!retrying) { setRetryOrders([]); setRetryCode(""); } }}
        onConfirm={rehit} variant="warning" isLoading={retrying}
        title={"Rehit " + retryOrders.length + " order dibatalkan?"}
        confirmText="Kirim ke Provider"
        message={
          <div className="space-y-3 text-left text-xs">
            <p>Order akan dikirim dengan referensi semula. Saldo provider dapat terpotong.</p>
            <ul className="max-h-40 overflow-auto rounded-lg bg-slate-950 p-3 font-mono">
              {retryOrders.map((o) => (
                <li key={o.id}>{o.provider_code}{o.idv_category && ` · ${idvLabels[o.idv_category]}`} · {o.product_code}{o.idv_category !== "voucher" && ` · ${o.target} ${o.server_id}`}</li>
              ))}
            </ul>
            {retryOrders.length > 20 && (
              <input value={retryCode} onChange={(e) => setRetryCode(e.target.value)}
                maxLength={6} inputMode="numeric" placeholder="Kode authenticator 6 digit" className={input} />
            )}
          </div>
        }
      />

      {/* Konfirmasi kirim */}
      <ConfirmModal
        isOpen={!!preview}
        onClose={() => !submitting && setPreview(null)}
        onConfirm={submit}
        variant="warning"
        isLoading={submitting}
        title="Kirim order ke provider?"
        confirmText={`Kirim ${preview?.count ?? 0} Order`}
        message={
          preview ? (
            <div className="space-y-2 text-left text-xs">
              <p>Provider: <strong>{prov?.name}</strong> · SKU: <strong className="font-mono">{productCode}</strong></p>
              {isIDV && idvCategory && <p>Kategori IDV · <strong>{idvLabels[idvCategory]}</strong></p>}
              <p>Jumlah order: <strong>{preview.count}</strong></p>
              {!isIDVVoucher && (
                <p className="font-mono break-all">
                  Tujuan: {preview.first.join(", ")}{preview.last.length > 0 ? ` … ${preview.last.join(", ")}` : ""}
                </p>
              )}
              <p className="text-amber-300">Order yang sudah terkirim tidak dapat dibatalkan. Bulk dikirim 10 trx/detik tanpa menunggu respons provider (berhenti otomatis jika 3 order berturut-turut bermasalah).</p>
              {preview.need_2fa && (
                <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} inputMode="numeric"
                  placeholder="Kode authenticator 6 digit" className={`${input} font-mono`} />
              )}
            </div>
          ) : ""
        }
      />

      <ConfirmModal
        isOpen={cancelId !== null} onClose={() => setCancelId(null)} onConfirm={cancelBatch}
        variant="warning" title="Hentikan batch?" confirmText="Ya, Hentikan"
        message="Order yang belum dikirim dibatalkan. Order yang sudah terkirim tetap berjalan di provider."
      />

      {del && (
        <ConfirmModal
          isOpen
          onClose={() => { if (!deleteBusy) { setDel(null); setDelCode(""); } }}
          onConfirm={doDelete} variant="danger" isLoading={deleteBusy}
          title={"Hapus " + del.preview.total + (del.scope.all ? " riwayat dari semua tanggal?" : " riwayat terpilih?")}
          confirmText="Ya, Hapus Riwayat"
          message={
            <div className="space-y-3 text-left text-xs">
              {del.scope.all && <p>Hapus Semua mencakup semua halaman dan tanggal, termasuk di luar filter.</p>}
              {del.preview.processing > 0 && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                  <strong>{del.preview.processing} dari {del.preview.total} transaksi masih Diproses.</strong>{" "}
                  Pengecekan otomatis akan berhenti. Order di provider tidak dibatalkan dan saldo tetap bisa terpotong jika order sukses.
                </p>
              )}
              <p>Order akan hilang dari riwayat dan ekspor. Jika provider mengirim hasil melalui callback, rekap keuangan tetap diperbarui.
                Order Antre dan Mengirim dilewati.</p>
              {del.scope.all && (
                <input value={delCode} onChange={(e) => setDelCode(e.target.value)} maxLength={6} inputMode="numeric"
                  placeholder="Kode authenticator 6 digit" className={input + " font-mono"} />
              )}
              {deleteError && <p role="alert" className="text-rose-300">{deleteError}</p>}
            </div>
          }
        />
      )}

      {responseModal && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-4" onClick={() => setResponseModal(null)}>
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Response Provider</h3>
                <p className="text-xs font-mono text-slate-400">{responseModal.ref_id}</p>
              </div>
              <button onClick={() => setResponseModal(null)} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <pre className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs font-mono text-emerald-300 whitespace-pre-wrap break-all max-h-80 overflow-auto">
              {otomaxResponse(responseModal.raw_response, responseModal.provider_code)?.text ??
                (() => { try { return JSON.stringify(JSON.parse(responseModal.raw_response), null, 2); } catch { return responseModal.raw_response || "{}"; } })()}
            </pre>
          </div>
        </div>, document.body
      )}
    </div>
  );
}
