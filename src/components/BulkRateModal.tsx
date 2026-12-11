"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { api } from "@/lib/api";
import { CurrencyEntry, resolveProviderCurrency } from "@/lib/currency";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

type Scope = "game" | "category" | "provider" | "nominals";
type CoverageRow = {
  game_id: number;
  game_name: string;
  category: string;
  total: number;
  with_override: number;
};

interface Props {
  providers: any[];
  games: any[];
  currencies?: CurrencyEntry[];
  selectedIds: number[];
  defaultGameId?: number;
  onClose: () => void;
  onDone: () => void;
}

export default function BulkRateModal({
  providers,
  games,
  currencies,
  selectedIds,
  defaultGameId,
  onClose,
  onDone,
}: Props) {
  const firstForeign =
    providers.find((p) => resolveProviderCurrency(p, currencies).code !== "IDR") || providers[0];
  const [providerId, setProviderId] = useState<number>(firstForeign?.id || 0);
  const [scope, setScope] = useState<Scope>(selectedIds.length > 0 ? "nominals" : "game");
  const [gameId, setGameId] = useState<number>(defaultGameId || games[0]?.id || 0);
  const [category, setCategory] = useState<string>("");
  const [rate, setRate] = useState("");
  const [clear, setClear] = useState(false);
  const [saving, setSaving] = useState(false);

  const provider = providers.find((p) => p.id === providerId);
  const providerCurrency = resolveProviderCurrency(provider, currencies);
  const isIDR = providerCurrency.code === "IDR";

  const { data: coverage, mutate: mutateCoverage } = useSWR<CoverageRow[]>(
    providerId ? `/admin/provider-products/rate-coverage?provider_id=${providerId}` : null,
    fetcher
  );
  const rows = Array.isArray(coverage) ? coverage : [];

  const categories = useMemo(
    () => Array.from(new Set(games.map((g) => g.category).filter(Boolean))) as string[],
    [games]
  );
  const effectiveCategory = category || categories[0] || "";

  const impacted = useMemo(() => {
    switch (scope) {
      case "game":
        return rows.find((r) => r.game_id === gameId)?.total ?? 0;
      case "category":
        return rows.filter((r) => r.category === effectiveCategory).reduce((s, r) => s + r.total, 0);
      case "provider":
        return rows.reduce((s, r) => s + r.total, 0);
      default:
        return selectedIds.length;
    }
  }, [scope, rows, gameId, effectiveCategory, selectedIds.length]);

  const rateNum = parseFloat(rate);
  const rateValid = Number.isFinite(rateNum) && rateNum > 0;
  const canSubmit =
    !saving && !!providerId && (clear || (rateValid && !isIDR)) && (scope !== "nominals" || selectedIds.length > 0);

  const submit = async () => {
    const label = clear ? "menghapus rate khusus" : `mengisi rate ${rateNum}`;
    if (!confirm(`Anda akan ${label} pada ±${impacted} SKU ${provider?.name}. Lanjutkan?`)) return;
    setSaving(true);
    try {
      const payload: any = { provider_id: providerId, scope, rate: clear ? null : rateNum };
      if (scope === "game") payload.game_id = gameId;
      if (scope === "category") payload.category = effectiveCategory;
      if (scope === "nominals") payload.nominal_ids = selectedIds;
      const res = await api.put("/admin/provider-products/bulk-rate", payload);
      const d = res.data?.data;
      alert(`Selesai. ${d?.affected ?? 0} SKU diubah, ${d?.repriced ?? 0} harga dasar dihitung ulang.`);
      await mutateCoverage();
      onDone();
      onClose();
    } catch (err: any) {
      alert("Gagal: " + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const scopeBtn = (value: Scope, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setScope(value)}
      className={`p-2 rounded-xl border text-center text-xs transition-all disabled:opacity-40 ${
        scope === value
          ? "bg-indigo-600/10 border-indigo-500 text-indigo-300 font-bold"
          : "bg-slate-950 border-slate-800 text-slate-400"
      }`}
    >
      {label}
    </button>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-5 sm:p-6 shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-white">Atur Rate Massal</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Isi atau hapus rate khusus SKU. Urutan disarankan: scope luas dulu, lalu yang lebih sempit.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block text-slate-300 font-medium mb-1">Provider</label>
            <select
              value={providerId}
              onChange={(e) => setProviderId(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({resolveProviderCurrency(p, currencies).code})
                </option>
              ))}
            </select>
            {isIDR && !clear && (
              <p className="text-[10px] text-amber-400 mt-1">
                Provider bermata uang IDR tidak mendukung rate khusus. Hanya penghapusan yang diizinkan.
              </p>
            )}
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1.5">Cakupan</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {scopeBtn("game", "Game")}
              {scopeBtn("category", "Kategori")}
              {scopeBtn("provider", "Seluruh Provider")}
              {scopeBtn("nominals", `Terpilih (${selectedIds.length})`, selectedIds.length === 0)}
            </div>
          </div>

          {scope === "game" && (
            <select
              value={gameId}
              onChange={(e) => setGameId(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          {scope === "category" && (
            <select
              value={effectiveCategory}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Rate ke IDR (per 1 {providerCurrency.code})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                disabled={clear}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="contoh: 0.8"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-emerald-300 font-mono disabled:opacity-40"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-300 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={clear}
                onChange={(e) => setClear(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-slate-900"
              />
              Hapus rate khusus (ikut kurs mata uang)
            </label>
          </div>

          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-200 text-[11px]">
            SKU yang akan terdampak: <strong>{impacted}</strong>
          </div>

          <div>
            <h4 className="text-slate-300 font-semibold mb-1.5">Cakupan rate per game ({provider?.name})</h4>
            <div className="max-h-48 overflow-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-slate-950 text-slate-400">
                  <tr>
                    <th className="p-2">Game</th>
                    <th className="p-2">Kategori</th>
                    <th className="p-2 text-right">SKU aktif</th>
                    <th className="p-2 text-right">Punya rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-3 text-center text-slate-500">
                        Belum ada SKU.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const partial = r.with_override > 0 && r.with_override < r.total;
                      return (
                        <tr key={r.game_id} className={partial ? "bg-amber-950/20" : ""}>
                          <td className="p-2 text-slate-200">
                            {partial && (
                              <AlertTriangle
                                className="inline w-3 h-3 text-amber-400 mr-1"
                                aria-label="Cakupan sebagian"
                              />
                            )}
                            {r.game_name}
                          </td>
                          <td className="p-2 text-slate-400">{r.category}</td>
                          <td className="p-2 text-right font-mono">{r.total}</td>
                          <td className={`p-2 text-right font-mono ${partial ? "text-amber-300" : "text-slate-300"}`}>
                            {r.with_override}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              Tanda peringatan: sebagian SKU game punya rate khusus, sebagian lain mengikuti kurs mata uang.
              Jalankan ulang bulk setelah menambah nominal baru.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : clear ? "Hapus Rate" : "Terapkan Rate"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}