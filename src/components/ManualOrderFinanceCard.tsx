"use client";

import useSWR from "swr";
import { api } from "@/lib/api";
import { formatRupiah } from "@/lib/currency";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

type Row = {
  provider_id: number; provider_code: string; total: number; success: number; failed: number;
  pending: number; success_cost_idr: number; success_without_cost: number;
};

export default function ManualOrderFinanceCard({ date }: { date?: string }) {
  const { data } = useSWR<{
    providers: Row[]; total_cost_idr: number; success_count: number; success_without_cost: number;
  }>(`/admin/finance/manual-orders${date ? `?date=${date}` : ""}`, fetcher, { refreshInterval: 30000 });

  if (!data) return null;
  const providers = Array.isArray(data.providers) ? data.providers : [];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-white text-sm">Pengeluaran Order Manual</h2>
        <span className="text-emerald-400 font-black">{formatRupiah(data.total_cost_idr ?? 0)}</span>
      </div>
      {(data.success_without_cost ?? 0) > 0 && (
        <p className="text-[11px] text-amber-300">
          {data.success_without_cost} order sukses belum memiliki harga modal, sehingga belum masuk total.
        </p>
      )}
      <table className="w-full text-xs text-left">
        <thead className="text-slate-400">
          <tr><th className="py-1">Provider</th><th>Sukses</th><th>Gagal</th><th>Proses</th><th className="text-right">Biaya (IDR)</th></tr>
        </thead>
         <tbody className="divide-y divide-slate-800">
          {providers.length === 0 ? (
            <tr><td colSpan={5} className="py-3 text-center text-slate-500">Tidak ada order manual pada tanggal ini.</td></tr>
          ) : providers.map((r) => (
            <tr key={r.provider_id}>
              <td className="py-1.5 font-semibold text-slate-200">{r.provider_code}</td>
              <td className="text-emerald-400">{r.success}</td>
              <td className="text-rose-400">{r.failed}</td>
              <td className="text-amber-300">{r.pending}</td>
              <td className="text-right font-mono">{formatRupiah(r.success_cost_idr)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}