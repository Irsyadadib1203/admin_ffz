"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { Copy, Save } from "lucide-react";
import { api } from "@/lib/api";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

export default function ManualReferenceSettings() {
  const { data, mutate } = useSWR<{ ref_id_template: string; tokens: string[] }>(
    "/admin/settings/manual-order-reference",
    fetcher
  );
  const [tpl, setTpl] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (data) setTpl(data.ref_id_template || "");
  }, [data]);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await api.put("/admin/settings/manual-order-reference", { ref_id_template: tpl });
      await mutate(res.data.data, false);
      setMsg({ ok: true, text: "Format ref ID order manual tersimpan." });
    } catch (e: any) {
      setMsg({ ok: false, text: e.response?.data?.message || "Gagal menyimpan format." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
      <div>
        <h2 className="font-bold text-white">Format Ref ID Order Manual</h2>
        <p className="mt-1 text-xs text-slate-400">
          Khusus fitur Order Manual, terpisah dari format transaksi H2H/web. Berlaku untuk semua provider.
        </p>
      </div>
      <label className="block text-sm text-slate-200">
        Template Ref ID
        <input
          value={tpl}
          onChange={(e) => setTpl(e.target.value)}
          placeholder="MN-{date_short}-{batch_id}-{seq}"
          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm"
        />
      </label>
      <div className="flex flex-wrap gap-2 text-xs">
        {(data?.tokens ?? []).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => navigator.clipboard.writeText(t)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-slate-300 hover:border-indigo-500"
          >
            <Copy className="h-3 w-3" />
            {t}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        <code className="font-mono text-indigo-400">{"{seq}"}</code> = nomor urut dalam batch (3 digit),{" "}
        <code className="font-mono text-indigo-400">{"{batch_id}"}</code> = ID batch,{" "}
        <code className="font-mono text-indigo-400">{"{customer_id}"}</code> = nomor tujuan. Jika tidak ada
        <code className="font-mono text-slate-300"> {"{random}"}</code>/<code className="font-mono text-slate-300">{"{alnum}"}</code>,
        akhiran acak ditambahkan otomatis. Kosong = pakai format bawaan <code className="font-mono">MN…</code>.
      </p>
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-400" : "text-rose-400"}`}>{msg.text}</p>}
      <button
        onClick={save}
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
      >
        <Save className="h-4 w-4" />
        {saving ? "Menyimpan..." : "Simpan Format Order Manual"}
      </button>
    </section>
  );
}