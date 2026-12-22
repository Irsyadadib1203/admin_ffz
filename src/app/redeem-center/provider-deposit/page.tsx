"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { AlertTriangle, Copy, Eye, RefreshCw, Search, Trash2, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { useMyPermissions } from "@/lib/permissions";
import ConfirmModal from "@/components/ConfirmModal";
import Pagination from "@/components/Pagination";

type ProviderOption = { id: number; name: string; code: string; min_amount: number; max_amount: number; payment_methods: string[] };
type Deposit = {
  id: number; reference_id: string; provider_id: number; requested_amount: number; transfer_amount: number;
  bank: string; owner_name: string; payment_method: string; account_no: string; payment_notes: string;
  response_code: string; status: string; created_by: number; confirmed_at?: string | null; confirmation_notes?: string;
  failure_reason?: string; created_at: string; provider?: { name: string; code: string };
};
type Balance = { provider_id: number; balance: number; checked_at: string };
const fetcher = (url: string) => api.get(url).then((res) => res.data.data);
const paginatedFetcher = (url: string) => api.get(url).then((res) => res.data);
const quickAmounts = [100000, 250000, 500000, 1000000, 2000000, 5000000];
const rupiah = (value?: number) => value == null ? "—" : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits ? new Intl.NumberFormat("id-ID").format(Number(digits)) : "";
};
const rawAmount = (value: string) => Number(value.replace(/\D/g, ""));
const idempotencyKey = () => typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `deposit-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function ProviderDepositPage() {
  const { permissions, isSuperAdmin } = useMyPermissions();
  const canCreate = isSuperAdmin || Boolean(permissions?.includes("provider_deposit_create"));
  const canDelete = isSuperAdmin || Boolean(permissions?.includes("provider_deposit_confirm"));
  const [providerID, setProviderID] = useState("");
  const [amount, setAmount] = useState("");
  const [bank, setBank] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteIDs, setDeleteIDs] = useState<number[]>([]);
  const [selectedIDs, setSelectedIDs] = useState<number[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [payment, setPayment] = useState<Deposit | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState("");
  const [historyProvider, setHistoryProvider] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const { data: providers = [], error: providersError } = useSWR<ProviderOption[]>("/admin/provider-deposits/providers", fetcher);
  const selected = providers.find((item) => item.id === Number(providerID));
  const balanceURL = providerID ? `/admin/provider-deposits/${providerID}/balance` : null;
  const { data: balance, error: balanceError, isValidating: isBalanceLoading, mutate: refreshBalance } = useSWR<Balance>(balanceURL, fetcher, { revalidateOnFocus: false });
  const historyURL = `/admin/provider-deposits?page=${page}&limit=${limit}&provider_id=${historyProvider}&search=${encodeURIComponent(search)}&from=${fromDate}&to=${toDate}`;
  const { data: historyResponse, mutate: refreshHistory, isLoading: historyLoading } = useSWR(historyURL, paginatedFetcher);
  const deposits: Deposit[] = Array.isArray(historyResponse?.data) ? historyResponse.data : [];
  const total = historyResponse?.meta?.total ?? 0;
  const eligibleQuickAmounts = useMemo(() => selected ? quickAmounts.filter((value) => value >= selected.min_amount && value <= selected.max_amount) : [], [selected]);

  const copy = async (value: string | number) => { await navigator.clipboard.writeText(String(value)); setNotice("Disalin ke clipboard."); };
  const selectProvider = (value: string) => { setProviderID(value); setBank(""); setAmount(""); setError(""); };
  const requestCreate = () => {
    setError(""); setNotice("");
    const value = rawAmount(amount);
    if (!selected || !bank || !ownerName.trim() || !Number.isSafeInteger(value)) { setError("Lengkapi provider, nominal, metode pembayaran, dan nama pemilik rekening."); return; }
    if (value < selected.min_amount || value > selected.max_amount) { setError(`Nominal harus antara ${rupiah(selected.min_amount)} dan ${rupiah(selected.max_amount)}.`); return; }
    setConfirmCreate(true);
  };
  const create = async () => {
    setCreating(true); setError("");
    try {
      const response = await api.post("/admin/provider-deposits", { provider_id: Number(providerID), amount: rawAmount(amount), bank, owner_name: ownerName.trim() }, { headers: { "Idempotency-Key": idempotencyKey() } });
      const item = response.data.data as Deposit;
      setPayment(item); setNotice(item.status === "AWAITING_PAYMENT" ? "Tiket deposit berhasil dibuat." : "Permintaan tiket membutuhkan rekonsiliasi sebelum membuat tiket pengganti.");
      setConfirmCreate(false); refreshHistory(); refreshBalance();
    } catch {
      setError("Tiket deposit tidak dapat dibuat. Periksa data atau hubungi administrator.");
    } finally { setCreating(false); }
  };
  const deleteHistory = async () => {
    if (!deleteIDs.length) return;
    setDeleting(true);
    try {
      if (deleteIDs.length === 1) await api.delete(`/admin/provider-deposits/${deleteIDs[0]}`);
      else await api.delete("/admin/provider-deposits", { data: { ids: deleteIDs } });
      setNotice(`${deleteIDs.length} riwayat deposit dihapus permanen.`); setDeleteIDs([]); setSelectedIDs([]); refreshHistory();
    }
    catch { setError("Riwayat deposit tidak dapat dihapus."); }
    finally { setDeleting(false); }
  };
  const toggleSelected = (id: number) => setSelectedIDs((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  const toggleAll = () => setSelectedIDs((items) => items.length === deposits.length ? [] : deposits.map((item) => item.id));
  const allSelected = deposits.length > 0 && selectedIDs.length === deposits.length;

  return <div className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><div className="flex items-center gap-2"><Wallet className="h-6 w-6 text-indigo-400" /><h1 className="text-xl font-bold text-white">Deposit Provider</h1></div><p className="mt-1 text-sm text-slate-400">Buat tiket deposit Digiflazz dan simpan riwayat rekonsiliasi internal.</p></div>
      <button onClick={() => { refreshBalance(); refreshHistory(); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"><RefreshCw className={`h-4 w-4 ${isBalanceLoading || historyLoading ? "animate-spin" : ""}`} />Refresh saldo</button>
    </div>
    {(notice || error || providersError) && <div className={`rounded-xl border px-4 py-3 text-sm ${error || providersError ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"}`}>{error || (providersError ? "Daftar provider tidak dapat dimuat." : notice)}</div>}

    <section className="grid gap-6 lg:grid-cols-[1fr_1.5fr]">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-semibold text-white">Saldo Provider</h2>{selected ? <div className="mt-4 space-y-2 text-sm"><p className="text-slate-400">{selected.name} <span className="font-mono text-xs">({selected.code})</span></p>{balanceError ? <p className="text-rose-300">Saldo tidak diketahui. Coba refresh kembali.</p> : <p className="text-2xl font-bold text-emerald-400">{balance ? rupiah(balance.balance) : "Memuat…"}</p>}<p className="text-xs text-slate-500">{balance?.checked_at ? `Diperbarui ${new Date(balance.checked_at).toLocaleString("id-ID")}` : ""}</p></div> : <p className="mt-4 text-sm text-slate-500">Pilih provider untuk melihat saldo terkini.</p>}</div>
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-semibold text-white">Buat Tiket Deposit</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-400">Provider<select value={providerID} onChange={(e) => selectProvider(e.target.value)} disabled={!canCreate} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Pilih provider</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="text-xs text-slate-400">Metode pembayaran<select value={bank} onChange={(e) => setBank(e.target.value)} disabled={!selected || !canCreate} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Pilih metode</option>{selected?.payment_methods.map((method) => <option key={method}>{method}</option>)}</select></label>
        <label className="text-xs text-slate-400">Nominal deposit<input inputMode="numeric" value={amount} onChange={(e) => setAmount(formatAmountInput(e.target.value))} disabled={!canCreate} placeholder="Contoh: 100.000" className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" /></label>
        <label className="text-xs text-slate-400">Nama pemilik rekening<input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} disabled={!canCreate} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" /></label>
      </div><div className="mt-3 flex flex-wrap gap-2">{eligibleQuickAmounts.map((value) => <button key={value} disabled={!canCreate} onClick={() => setAmount(formatAmountInput(String(value)))} className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-200 hover:bg-indigo-500/20">{rupiah(value)}</button>)}</div>{selected && <p className="mt-3 text-xs text-slate-500">Batas internal: {rupiah(selected.min_amount)}–{rupiah(selected.max_amount)}.</p>}<button disabled={!canCreate} onClick={requestCreate} className="mt-5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40">Buat Tiket Deposit</button>{!canCreate && <p className="mt-2 text-xs text-amber-300">Akun Anda hanya dapat melihat riwayat deposit.</p>}</div>
    </section>

    <section className="rounded-2xl border border-slate-800 bg-slate-900"><div className="border-b border-slate-800 p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-white">Riwayat Deposit</h2>{canDelete && <button disabled={!selectedIDs.length} onClick={() => setDeleteIDs(selectedIDs)} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="h-4 w-4" />Hapus ({selectedIDs.length})</button>}</div><div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end"><label className="w-full text-xs text-slate-500 lg:w-44">Provider<select value={historyProvider} onChange={(e) => { setHistoryProvider(e.target.value); setPage(1); setSelectedIDs([]); }} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="">Semua provider</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="w-full text-xs text-slate-500 lg:w-36">Dari<input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); setSelectedIDs([]); }} className="mt-1 block w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" /></label><label className="w-full text-xs text-slate-500 lg:w-36">Sampai<input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); setSelectedIDs([]); }} className="mt-1 block w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" /></label><div className="relative w-full lg:flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); setSelectedIDs([]); }} placeholder="Cari reference ID" className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white" /></div></div></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-950/50 text-slate-400"><tr>{canDelete && <th className="w-10 p-3 text-center"><input aria-label="Pilih semua" type="checkbox" checked={allSelected} onChange={toggleAll} className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-950" /></th>}<th className="p-3">Reference ID</th><th className="p-3">Provider</th><th className="p-3">Nominal</th><th className="p-3">Transfer</th><th className="p-3">Bank</th><th className="p-3">Tanggal</th><th className="p-3">Aksi</th></tr></thead><tbody className="divide-y divide-slate-800">{deposits.map((item) => <tr key={item.id} className="text-slate-300">{canDelete && <td className="p-3 text-center"><input aria-label={`Pilih ${item.reference_id}`} type="checkbox" checked={selectedIDs.includes(item.id)} onChange={() => toggleSelected(item.id)} className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-950" /></td>}<td className="p-3 font-mono text-slate-100">{item.reference_id}</td><td className="p-3">{item.provider?.name ?? item.provider_id}</td><td className="p-3">{rupiah(item.requested_amount)}</td><td className="p-3">{item.transfer_amount ? rupiah(item.transfer_amount) : "—"}</td><td className="p-3">{item.bank}</td><td className="p-3 whitespace-nowrap">{new Date(item.created_at).toLocaleString("id-ID")}</td><td className="p-3"><div className="flex gap-2"><button title="Lihat detail" aria-label="Lihat detail" onClick={() => setPayment(item)} className="rounded p-1.5 text-indigo-300 hover:bg-indigo-500/10 hover:text-indigo-200"><Eye className="h-4 w-4" /></button>{canDelete && <button title="Hapus riwayat" aria-label="Hapus riwayat" onClick={() => setDeleteIDs([item.id])} className="rounded p-1.5 text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"><Trash2 className="h-4 w-4" /></button>}</div></td></tr>)}{!deposits.length && <tr><td colSpan={canDelete ? 8 : 7} className="p-10 text-center text-slate-500">{historyLoading ? "Memuat riwayat…" : "Belum ada riwayat deposit."}</td></tr>}</tbody></table></div><Pagination currentPage={page} totalItems={total} limit={limit} onPageChange={(next) => { setPage(next); setSelectedIDs([]); }} onLimitChange={(value) => { setLimit(value); setPage(1); setSelectedIDs([]); }} isLoading={historyLoading} /></section>

    {payment && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"><div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"><div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-white">Informasi Pembayaran</h3><p className="mt-1 text-xs text-slate-400">Tiket berhasil dibuat; pembayaran belum dikonfirmasi.</p></div><button onClick={() => setPayment(null)} className="text-slate-400">Tutup</button></div>{payment.status === "UNKNOWN" && <div className="mt-4 flex gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"><AlertTriangle className="h-4 w-4 shrink-0" />Hasil permintaan tidak pasti. Rekonsiliasi dengan Digiflazz sebelum membuat tiket pengganti.</div>}<div className="mt-5 space-y-3 text-sm">{[{ label: "Reference ID", value: payment.reference_id, copyValue: payment.reference_id }, { label: "Provider", value: payment.provider?.name ?? String(payment.provider_id), copyValue: payment.provider?.name ?? String(payment.provider_id) }, { label: "Nominal diminta", value: rupiah(payment.requested_amount), copyValue: String(payment.requested_amount) }, { label: "Nominal wajib transfer", value: rupiah(payment.transfer_amount), copyValue: String(payment.transfer_amount) }, { label: "Bank tujuan", value: payment.bank, copyValue: payment.bank }, { label: "Metode pembayaran", value: payment.payment_method, copyValue: payment.payment_method }, { label: "Nomor rekening / VA", value: payment.account_no, copyValue: payment.account_no }, { label: "Berita transfer", value: payment.payment_notes, copyValue: payment.payment_notes }].map(({ label, value, copyValue }) => <div key={label} className="flex items-center justify-between gap-4 border-b border-slate-800 pb-2"><span className="text-slate-400">{label}</span><span className="flex items-center gap-2 text-right font-medium text-white break-all">{value}<button aria-label={`Salin ${label}`} onClick={() => copy(copyValue)} className="text-indigo-300"><Copy className="h-3.5 w-3.5" /></button></span></div>)}</div><p className="mt-4 text-xs text-amber-300">Transfer tepat sesuai nominal akhir dari Digiflazz. Pembatalan di halaman ini hanya menutup tiket secara internal.</p></div></div>}
    <ConfirmModal isOpen={confirmCreate} onClose={() => !creating && setConfirmCreate(false)} onConfirm={create} isLoading={creating} title="Buat tiket deposit?" confirmText="Buat Tiket" message={`Provider ${selected?.name ?? "-"}, nominal ${rupiah(rawAmount(amount))}, metode ${bank || "-"}, atas nama ${ownerName || "-"}. Tiket yang dibuat belum berarti pembayaran berhasil.`} />
    <ConfirmModal isOpen={deleteIDs.length > 0} onClose={() => !deleting && setDeleteIDs([])} onConfirm={deleteHistory} isLoading={deleting} variant="danger" title="Hapus riwayat deposit?" confirmText="Hapus Permanen" message={`${deleteIDs.length} riwayat deposit akan dihapus permanen dari database. Tindakan ini tidak dapat dibatalkan.`} />
  </div>;
}
