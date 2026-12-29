"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";

export type BulkAction = {
  kind: "active" | "cutoff" | "schedule";
  ids: number[];
  scheduled: number;
  empty: number;
};

const titles = { active: "Status Nominal", cutoff: "Status Cut-Off", schedule: "Atur Jadwal Cut-Off" };
const field = "mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 focus:border-sky-500";

export default function BulkSettingsModal({ action, onClose, onSaved }: {
  action: BulkAction;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { kind, ids, scheduled, empty } = action;
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [onlyEmpty, setOnlyEmpty] = useState(empty > 0);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const count = kind === "cutoff" ? scheduled : kind === "schedule" && onlyEmpty ? empty : ids.length;
  const ready = kind === "schedule" ? Boolean(start && end && start !== end) : enabled !== null;

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose, saving]);

  async function save() {
    if (!ready || saving || !count) return;
    setSaving(true);
    setError("");
    const settings = kind === "schedule"
      ? { cutoff_start: start, cutoff_end: end, only_unscheduled: onlyEmpty }
      : kind === "cutoff" ? { cutoff_enabled: enabled } : { is_active: enabled };
    try {
      const res = await api.post("/admin/nominals/bulk-settings", { nominal_ids: ids, ...settings });
      const { applied, skipped } = res.data.data;
      onSaved(titles[kind] + " diterapkan ke " + applied + " nominal. " + skipped + " dilewati.");
    } catch (e: any) {
      setError(e.response?.data?.message || "Gagal memperbarui nominal.");
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => !saving && onClose()}>
      <form role="dialog" aria-modal="true" aria-labelledby="bulk-title"
        className="max-h-[90vh] w-full max-w-md space-y-5 overflow-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 text-xs text-slate-300"
        onSubmit={(event) => { event.preventDefault(); void save(); }}
        onClick={(event) => event.stopPropagation()}>
        <h2 id="bulk-title" className="text-base font-bold text-white">{titles[kind]}</h2>
        {kind === "schedule" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label>Mulai (WIB)
                <input autoFocus required type="time" className={field} value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label>Selesai (WIB)
                <input required type="time" className={field} value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
            {start && end && start === end && <p role="alert" className="text-rose-300">Jam mulai dan selesai harus berbeda.</p>}
            {start && end && end < start && <p className="text-sky-300">Cut-off berakhir keesokan harinya.</p>}
            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold text-white">Terapkan jadwal ke</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="scope" checked={onlyEmpty} disabled={!empty} onChange={() => setOnlyEmpty(true)} />
                Hanya yang belum punya jadwal ({empty})
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="scope" checked={!onlyEmpty} onChange={() => setOnlyEmpty(false)} />
                Semua nominal terpilih ({ids.length})
              </label>
            </fieldset>
            {!onlyEmpty && ids.length > empty && (
              <p className="text-amber-300">{ids.length - empty} jadwal lama akan ditimpa, termasuk yang nonaktif.</p>
            )}
            <p className="text-slate-400">Status nominal dan status cut-off masing-masing tetap.</p>
          </>
        ) : (
          <>
            {kind === "cutoff" ? (
              <p>{scheduled} dari {ids.length} nominal punya jadwal valid. Nominal lainnya dilewati. Jam cut-off tetap.</p>
            ) : (
              <p>Ubah status penjualan {ids.length} nominal terpilih. Pengaturan cut-off tetap.</p>
            )}
            <div className="grid grid-cols-2 gap-3">
              {[true, false].map((value) => (
                <label key={String(value)} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 p-3 has-[:checked]:border-sky-500 has-[:checked]:bg-sky-500/10">
                  <input type="radio" name="status" checked={enabled === value} onChange={() => setEnabled(value)} />
                  {value ? "Aktifkan" : "Nonaktifkan"}
                </label>
              ))}
            </div>
          </>
        )}
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl bg-slate-800 px-4 py-2.5" disabled={saving} onClick={onClose}>Batal</button>
          <button className="rounded-xl bg-sky-600 px-4 py-2.5 font-semibold text-white disabled:opacity-40" disabled={saving || !ready || !count}>
            {saving ? "Menyimpan..." : "Terapkan ke " + count + " nominal"}
          </button>
        </div>
      </form>
    </div>, document.body
  );
}
