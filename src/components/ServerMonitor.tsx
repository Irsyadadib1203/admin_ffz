"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDown, Cpu, Database, HardDrive, MemoryStick, Network, Pause, Play, Search, Terminal, Trash2 } from "lucide-react";
import { API_BASE_URL, api } from "@/lib/api";

type Snapshot = {
  t: number;
  cpu: number;
  cores: number;
  load1: number;
  load5: number;
  load15: number;
  mem_pct: number;
  mem_used_mb: number;
  mem_total_mb: number;
  swap_pct: number;
  disk_pct: number;
  disk_free_gb: number;
  net_rx_kbps: number;
  net_tx_kbps: number;
  uptime_sec: number;
  goroutines: number;
  heap_mb: number;
  db_open: number;
  db_in_use: number;
  db_idle: number;
  db_wait_count: number;
};

type ConnectionStatus = "connecting" | "realtime" | "reconnecting";

type LogEntry = {
  id: number;
  ts: number;
  text: string;
};

function logLineClass(text: string) {
  const lower = text.toLowerCase();
  if (
    lower.includes("panic") ||
    lower.includes("fatal") ||
    lower.includes("error") ||
    lower.includes("gagal") ||
    /\|\s*5\d\d\s*\|/.test(text)
  ) {
    return "text-rose-400";
  }
  if (
    lower.includes("warn") ||
    lower.includes("timeout") ||
    lower.includes("skipped") ||
    /\|\s*4\d\d\s*\|/.test(text)
  ) {
    return "text-amber-300";
  }
  if (
    text.includes("[Scheduler]") ||
    text.includes("[PriceSync]") ||
    text.includes("[BalanceSync]") ||
    text.includes("[DailyBalanceSnapshot]") ||
    text.includes("[KiosgamerKeepAlive]") ||
    text.includes("[TelegramAlert]")
  ) {
    return "text-sky-300";
  }
  if (/\|\s*2\d\d\s*\|/.test(text) || lower.includes("berhasil") || lower.includes("completed")) {
    return "text-emerald-300";
  }
  return "text-slate-300";
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days > 0 ? `${days}d ${hours}j ${minutes}m` : `${hours}j ${minutes}m`;
}

function valueColor(percent: number) {
  if (percent >= 90) return "text-red-400";
  if (percent >= 70) return "text-amber-400";
  return "text-emerald-400";
}

function indicatorColor(percent: number) {
  if (percent >= 90) return "bg-red-500";
  if (percent >= 70) return "bg-amber-400";
  return "bg-emerald-500";
}

function Sparkline({ values, color, max }: { values: number[]; color: string; max?: number }) {
  const recent = values.slice(-30);
  if (recent.length < 2) return null;
  const top = max ?? Math.max(...recent, 1);
  const points = recent
    .map((value, index, list) => {
      const x = (index / (list.length - 1)) * 180;
      const y = 42 - Math.min(value / top, 1) * 34;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 180 44" className="h-11 w-full" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MetricCard({
  title,
  icon,
  value,
  detail,
  percent,
  history,
}: {
  title: string;
  icon: React.ReactNode;
  value: string;
  detail: string;
  percent?: number;
  history: number[];
}) {
  const color = percent === undefined ? "#60a5fa" : percent >= 90 ? "#f87171" : percent >= 70 ? "#fbbf24" : "#34d399";
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-slate-400">
          {icon}
          <span className="text-xs font-semibold uppercase tracking-wide">{title}</span>
        </div>
        {percent !== undefined && <span className={`h-2.5 w-2.5 rounded-full ${indicatorColor(percent)}`} />}
      </div>
      <div className={`mt-3 text-3xl font-bold ${percent === undefined ? "text-blue-400" : valueColor(percent)}`}>{value}</div>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
      <div className="mt-3"><Sparkline values={history} color={color} max={percent !== undefined ? 100 : undefined} /></div>
    </div>
  );
}

export default function ServerMonitor() {
  const [latest, setLatest] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logFilter, setLogFilter] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [logsPaused, setLogsPaused] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [notice, setNotice] = useState<string | null>(null);

  const logsPausedRef = useRef(logsPaused);
  logsPausedRef.current = logsPaused;
  const logContainerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
    let stopped = false;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    const close = () => {
      source?.close();
      source = null;
      if (retry) {
        clearTimeout(retry);
        retry = null;
      }
    };

    const open = () => {
      if (stopped || source || document.visibilityState !== "visible") return;
      setStatus("connecting");
      const es = new EventSource(`${API_BASE_URL}/admin/server/stream`, { withCredentials: true });
      source = es;

      es.addEventListener("history", (event) => {
        retryAttempt = 0;
        setHistory(JSON.parse((event as MessageEvent).data) as Snapshot[]);
      });
      es.addEventListener("metric", (event) => {
        retryAttempt = 0;
        const sample = JSON.parse((event as MessageEvent).data) as Snapshot;
        setLatest(sample);
        setHistory((items) => [...items, sample].slice(-300));
        setStatus("realtime");
        setNotice(null);
      });
      es.addEventListener("log_history", (event) => {
        if (logsPausedRef.current) return;
        const initial = JSON.parse((event as MessageEvent).data) as LogEntry[];
        if (Array.isArray(initial)) {
          setLogs(initial.slice(-500));
        }
      });
      es.addEventListener("logs", (event) => {
        if (logsPausedRef.current) return;
        const batch = JSON.parse((event as MessageEvent).data) as LogEntry[];
        if (!Array.isArray(batch) || batch.length === 0) return;
        setLogs((prev) => {
          const lastId = prev.length > 0 ? prev[prev.length - 1].id : 0;
          const fresh = batch.filter((item) => item.id > lastId);
          if (fresh.length === 0) return prev;
          return [...prev, ...fresh].slice(-500);
        });
      });
      es.onopen = () => {
        retryAttempt = 0;
        setStatus("realtime");
      };
      es.onerror = () => {
        if (stopped) return;
        setStatus("reconnecting");
        if (es.readyState !== EventSource.CLOSED) return; // browser mencoba lagi sendiri

        // Ditolak server (401/403/429): EventSource berhenti total. Cari tahu penyebabnya.
        es.close();
        source = null;
        retryAttempt += 1;
        const delayMs = Math.min(5000 * Math.pow(2, retryAttempt - 1), 30000);
        api
          .get("/admin/server/metrics")
          .then((res) => {
            if (stopped) return;
            const payload = res.data?.data;
            if (payload?.latest) setLatest(payload.latest as Snapshot);
            if (Array.isArray(payload?.history)) setHistory(payload.history as Snapshot[]);
            retry = setTimeout(open, delayMs);
          })
          .catch((error: any) => {
            if (stopped) return;
            if (error?.response?.status === 403) {
              setNotice("Anda tidak punya akses monitoring server.");
            } else {
              retry = setTimeout(open, delayMs);
            }
          });
      };
    };

    const onVisibility = () => (document.visibilityState === "visible" ? open() : close());

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", close);
    open();

    return () => {
      stopped = true;
      close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", close);
    };
  }, []);

  const cpuHistory = history.map((item) => item.cpu);
  const memHistory = history.map((item) => item.mem_pct);
  const diskHistory = history.map((item) => item.disk_pct);
  const netHistory = history.map((item) => item.net_rx_kbps + item.net_tx_kbps);
  const dbHistory = history.map((item) => item.db_in_use);
  const goroutineHistory = history.map((item) => item.goroutines);
  const heapHistory = history.map((item) => item.heap_mb);

  const filteredLogs = useMemo(() => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((entry) => entry.text.toLowerCase().includes(q));
  }, [logs, logFilter]);

  useEffect(() => {
    if (!autoScroll || logsPaused) return;
    const el = logContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [filteredLogs, autoScroll, logsPaused]);

  const handleLogScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom > 40 && autoScroll) {
      setAutoScroll(false);
    } else if (distanceFromBottom <= 16 && !autoScroll) {
      setAutoScroll(true);
    }
  };

  const scrollToBottom = () => {
    setAutoScroll(true);
    const el = logContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  if (notice) {
    return (
      <div className="rounded-2xl border border-amber-800 bg-amber-950/30 p-6 text-sm text-amber-300">{notice}</div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Monitoring Server</h1>
          <p className="text-xs text-slate-500">Performa VPS dan backend secara realtime</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className={`h-2.5 w-2.5 rounded-full ${status === "realtime" ? "bg-emerald-500" : "bg-amber-400"}`} />
          <span>{status === "realtime" ? "Realtime" : status === "connecting" ? "Menyambung ke server" : "Menyambung ulang"}</span>
          {latest && <span>Uptime {formatUptime(latest.uptime_sec)} · {latest.cores} core</span>}
        </div>
      </div>

      {!latest ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
          Menyambung ke server...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard title="CPU" icon={<Cpu className="h-4 w-4" />} value={`${latest.cpu.toFixed(1)}%`} detail={`Load ${latest.load1.toFixed(2)} / ${latest.load5.toFixed(2)} / ${latest.load15.toFixed(2)}`} percent={latest.cpu} history={cpuHistory} />
            <MetricCard title="RAM" icon={<MemoryStick className="h-4 w-4" />} value={`${latest.mem_pct.toFixed(1)}%`} detail={`${latest.mem_used_mb} MB / ${latest.mem_total_mb} MB · Swap ${latest.swap_pct.toFixed(1)}%`} percent={latest.mem_pct} history={memHistory} />
            <MetricCard title="Disk" icon={<HardDrive className="h-4 w-4" />} value={`${latest.disk_pct.toFixed(1)}%`} detail={`${latest.disk_free_gb.toFixed(1)} GB tersisa`} percent={latest.disk_pct} history={diskHistory} />
            <MetricCard title="Network" icon={<Network className="h-4 w-4" />} value={`${(latest.net_rx_kbps + latest.net_tx_kbps).toFixed(1)} KB/s`} detail={`Masuk ${latest.net_rx_kbps.toFixed(1)} · Keluar ${latest.net_tx_kbps.toFixed(1)} KB/s`} history={netHistory} />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <MetricCard title="DB Pool" icon={<Database className="h-4 w-4" />} value={`${latest.db_in_use} / ${latest.db_open}`} detail={`Idle ${latest.db_idle} · Wait total ${latest.db_wait_count}`} history={dbHistory} />
            <MetricCard title="Goroutine" icon={<Activity className="h-4 w-4" />} value={String(latest.goroutines)} detail="Jumlah goroutine backend" history={goroutineHistory} />
            <MetricCard title="Heap" icon={<MemoryStick className="h-4 w-4" />} value={`${latest.heap_mb.toFixed(1)} MB`} detail="Heap backend terpakai" history={heapHistory} />
          </div>
        </>
      )}

      {/* Live VPS Log Stream */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-emerald-400">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Live Log Server VPS</h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    logsPaused
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : status === "realtime"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                      : "border-slate-700 bg-slate-800 text-slate-400"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${logsPaused ? "bg-amber-400" : status === "realtime" ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
                  {logsPaused ? "Dijeda" : status === "realtime" ? "Live" : "Menunggu"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Menampilkan {filteredLogs.length} dari {logs.length} baris log terbaru (maks 500 baris)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder="Filter log..."
                className="w-44 rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setLogsPaused((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                logsPaused
                  ? "border-emerald-600/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40"
                  : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
              }`}
            >
              {logsPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {logsPaused ? "Lanjut" : "Jeda"}
            </button>

            <button
              type="button"
              onClick={scrollToBottom}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                autoScroll
                  ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-300"
                  : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
              }`}
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Auto-scroll
            </button>

            <button
              type="button"
              onClick={() => setLogs([])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white transition"
              title="Bersihkan tampilan log di layar"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan
            </button>
          </div>
        </div>

        <div
          ref={logContainerRef}
          onScroll={handleLogScroll}
          className="h-[420px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11.5px] leading-relaxed"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-slate-600">
              {logs.length === 0 ? "Menunggu log dari server..." : "Tidak ada baris log yang cocok dengan filter."}
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div key={entry.id} className={`whitespace-pre-wrap break-all py-0.5 hover:bg-slate-900/70 px-1 rounded ${logLineClass(entry.text)}`}>
                {entry.text}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
