"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  DollarSign,
  ExternalLink,
  Layers,
  Package,
  RefreshCw,
  Search,
  Tag,
} from "lucide-react";
import { api } from "@/lib/api";
import { useMyPermissions } from "@/lib/permissions";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZE_OPTIONS = [50, 100, 200, 500];
const SEARCH_DEBOUNCE_MS = 250;
// Jumlah request pembuatan nominal yang berjalan bersamaan.
const CREATE_CONCURRENCY = 5;

type TopupKuyStatus = {
  configured: boolean;
  is_active: boolean;
  balance: number | null;
  balance_err?: string;
};

type CatalogItem = {
  product_code: string;
  name: string;
  base_price: number;
  is_active: boolean;
};

type IndexedProduct = {
  product: CatalogItem;
  // Teks pencarian huruf kecil yang dihitung sekali per katalog, bukan per ketikan.
  haystack: string;
};

type LocalGame = {
  id: number;
  name: string;
};

type CreationSummary = {
  created: number;
  skipped: number;
  failed: Array<{ productCode: string; message: string }>;
};

const errorMessage = (error: any) =>
  error?.response?.data?.message || error?.message || "Terjadi kesalahan yang tidak diketahui";

const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const formatRupiah = (value?: number) => rupiahFormatter.format(value || 0);
const numberFormatter = new Intl.NumberFormat("id-ID");

async function runInBatches<T, R>(items: T[], size: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    results.push(...(await Promise.all(chunk.map(task))));
  }
  return results;
}

type ProductRowProps = {
  product: CatalogItem;
  selected: boolean;
  copied: boolean;
  onToggle: (code: string) => void;
  onCopy: (code: string) => void;
};

// memo: saat satu baris dicentang / disalin, 99 baris lain tidak dirender ulang.
const ProductRow = memo(function ProductRow({ product, selected, copied, onToggle, onCopy }: ProductRowProps) {
  return (
    <tr className="transition-colors hover:bg-slate-800/30">
      <td className="px-3 py-3">
        <input type="checkbox" checked={selected} onChange={() => onToggle(product.product_code)} />
      </td>
      <td className="max-w-[340px] px-3 py-3 font-medium text-slate-100">
        <span className="block truncate">{product.name || "-"}</span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 font-mono text-slate-200">{formatRupiah(product.base_price)}</td>
      <td className="px-3 py-3">
        <span className="inline-flex max-w-[280px] items-center gap-1.5 rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-2.5 py-1 font-mono font-bold text-indigo-300">
          <Tag className="h-3 w-3 shrink-0 text-indigo-400" />
          <span className="truncate">{product.product_code}</span>
        </span>
      </td>
      <td className="px-3 py-3">
        <span
          className={
            product.is_active
              ? "rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-400"
              : "rounded-full border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-400"
          }
        >
          {product.is_active ? "Aktif" : "Nonaktif"}
        </span>
      </td>
      <td className="px-3 py-3 text-right">
        <button
          onClick={() => onCopy(product.product_code)}
          className={
            copied
              ? "inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300"
              : "inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
          }
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" />
              Tersalin
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Salin SKU
            </>
          )}
        </button>
      </td>
    </tr>
  );
});

export default function TopupKuyPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [copiedCode, setCopiedCode] = useState("");
  // Kategori game lokal tempat nominal akan dibuat. Tidak memfilter katalog TopupKuy.
  const [gameId, setGameId] = useState("");
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [isCreatingNominals, setIsCreatingNominals] = useState(false);
  const [creationSummary, setCreationSummary] = useState<CreationSummary | null>(null);

  const {
    data: status,
    mutate: refreshStatus,
    isLoading: statusLoading,
  } = useSWR<TopupKuyStatus>("/admin/topupkuy/status", fetcher);
  const {
    data: products,
    error: productsError,
    mutate: refreshProducts,
    isLoading: productsLoading,
  } = useSWR<CatalogItem[]>("/admin/topupkuy/products", fetcher, { revalidateOnFocus: false });
  const { permissions, isSuperAdmin, isLoading: permissionsLoading } = useMyPermissions();
  const canReadGames = isSuperAdmin || permissions?.includes("games") === true;
  const canManageNominals = isSuperAdmin || permissions?.includes("nominals") === true;
  const { data: games } = useSWR<LocalGame[]>(canReadGames ? "/admin/games?limit=500" : null, fetcher);
  const { data: providers } = useSWR<any[]>("/admin/providers", fetcher);
  const selectedGame = games?.find((game) => String(game.id) === gameId);

  // Debounce: filter hanya berjalan setelah berhenti mengetik.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Index pencarian dibuat sekali setiap katalog berubah.
  const indexedProducts = useMemo<IndexedProduct[]>(
    () =>
      (products || []).map((product) => ({
        product,
        haystack: `${product.name} ${product.product_code}`.toLowerCase(),
      })),
    [products]
  );

  const filteredProducts = useMemo(() => {
    if (!search) return indexedProducts.map((item) => item.product);
    const tokens = search.split(/\s+/).filter(Boolean);
    return indexedProducts
      .filter((item) => tokens.every((token) => item.haystack.includes(token)))
      .map((item) => item.product);
  }, [indexedProducts, search]);

  const totalItems = filteredProducts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageItems = useMemo(
    () => filteredProducts.slice(pageStart, pageStart + pageSize),
    [filteredProducts, pageStart, pageSize]
  );

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
  const allPageSelected = pageItems.length > 0 && pageItems.every((item) => selectedSet.has(item.product_code));
  const allResultsSelected = totalItems > 0 && filteredProducts.every((item) => selectedSet.has(item.product_code));

  const toggleProduct = useCallback((code: string) => {
    setSelectedCodes((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code]
    );
  }, []);

  const togglePage = () => {
    const codes = pageItems.map((item) => item.product_code);
    setSelectedCodes((current) => {
      const currentSet = new Set(current);
      return codes.every((code) => currentSet.has(code))
        ? current.filter((code) => !codes.includes(code))
        : Array.from(new Set([...current, ...codes]));
    });
  };

  const toggleAllResults = () => {
    const codes = filteredProducts.map((item) => item.product_code);
    setSelectedCodes((current) => {
      const currentSet = new Set(current);
      return codes.every((code) => currentSet.has(code))
        ? current.filter((code) => !new Set(codes).has(code))
        : Array.from(new Set([...current, ...codes]));
    });
  };

  const createNominals = async () => {
    if (!canManageNominals) return alert("Akun ini belum memiliki izin Nominals & Prices untuk membuat nominal.");
    if (!gameId || selectedCodes.length === 0) return;
    const provider = providers?.find((item: any) => String(item.code).toUpperCase() === "TOPUPKUY");
    if (!provider) return alert("Provider TopupKuy belum tersedia. Atur dahulu pada Providers Center.");
    if (!provider.is_active) return alert("Provider TopupKuy masih nonaktif. Aktifkan dahulu pada Providers Center.");
    setIsCreatingNominals(true);
    setCreationSummary(null);
    try {
      const items = (products || []).filter((item) => selectedSet.has(item.product_code));
      const existingResponse = await api.get(
        `/admin/nominals?limit=5000&game_id=${gameId}&provider_id=${provider.id}`
      );
      const existingCodes = new Set(
        (existingResponse.data?.data || []).map((item: any) => item.provider_product_code)
      );
      const newItems = items.filter((item) => !existingCodes.has(item.product_code));
      const results = await runInBatches(newItems, CREATE_CONCURRENCY, async (item) => {
        try {
          await api.post("/admin/nominals", {
            game_id: Number(gameId),
            provider_id: provider.id,
            name: item.name,
            base_price: item.base_price,
            provider_product_code: item.product_code,
            seller_product_code: item.product_code,
            is_active: item.is_active,
          });
          return { item, error: null as string | null };
        } catch (error) {
          return { item, error: errorMessage(error) };
        }
      });
      const failed = results
        .filter((result) => result.error)
        .map((result) => ({ productCode: result.item.product_code, message: result.error || "Gagal dibuat" }));
      const created = results.length - failed.length;
      setCreationSummary({ created, skipped: items.length - newItems.length, failed });
      // SKU yang gagal tetap terpilih sehingga bisa dicoba ulang setelah masalahnya diperbaiki.
      setSelectedCodes(failed.map((item) => item.productCode));
    } catch (error: any) {
      setCreationSummary({
        created: 0,
        skipped: 0,
        failed: selectedCodes.map((productCode) => ({ productCode, message: errorMessage(error) })),
      });
    } finally {
      setIsCreatingNominals(false);
    }
  };

  const copyCode = useCallback(async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(""), 1800);
    } catch {
      window.prompt("Salin SKU TopupKuy berikut:", code);
    }
  }, []);

  const rangeStart = totalItems === 0 ? 0 : pageStart + 1;
  const rangeEnd = Math.min(pageStart + pageSize, totalItems);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-400">
              <Layers className="h-3.5 w-3.5" /> Provider Center
            </span>
            <span className="text-xs text-slate-500">/</span>
            <span className="text-xs font-medium text-slate-300">TopupKuy</span>
          </div>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            TopupKuy Center
            {status?.is_active ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Aktif
              </span>
            ) : status?.configured ? (
              <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-400">
                Nonaktif
              </span>
            ) : (
              <span className="rounded-full border border-rose-500/20 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-400">
                Belum Terhubung
              </span>
            )}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Cek saldo dan katalog TopupKuy, lalu petakan produk ke nominal lokal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 shadow-sm">
            <div className="rounded-xl bg-indigo-500/10 p-2 text-indigo-400">
              <DollarSign className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Saldo TopupKuy</div>
              <div className="font-mono text-sm font-bold text-slate-100">
                {statusLoading ? "Memuat..." : status?.balance == null ? "-" : formatRupiah(status.balance)}
              </div>
            </div>
            <button
              onClick={() => refreshStatus()}
              disabled={statusLoading}
              title="Perbarui saldo"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${statusLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
          <Link
            href="/providers"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
          >
            Kredensial <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-indigo-500/20 bg-indigo-950/20 p-4 text-xs">
        <p className="font-semibold text-slate-100">SKU TopupKuy langsung memakai Product Code.</p>
        <p className="mt-1 text-slate-300">
          Katalog menampilkan seluruh produk TopupKuy. Pilih game lokal sebagai kategori tujuan, centang produk, lalu
          buat nominal sekaligus dengan SKU dan harga modal TopupKuy.
        </p>
      </div>

      {!permissionsLoading && (!canReadGames || !canManageNominals) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
          Fitur pembuatan nominal memerlukan izin <strong>Games Catalog</strong> dan{" "}
          <strong>Nominals &amp; Prices</strong> selain akses TopupKuy Center. Minta SuperAdmin mengaktifkannya di Hak
          Akses &amp; Role.
        </div>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-white">Katalog Produk</h2>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
              {numberFormatter.format(totalItems)} produk
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={gameId}
              disabled={!canReadGames}
              title="Kategori game lokal tempat nominal akan dibuat"
              onChange={(event) => {
                setGameId(event.target.value);
                setCreationSummary(null);
              }}
              className="max-w-[220px] rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">{canReadGames ? "Game tujuan nominal..." : "Izin Games diperlukan"}</option>
              {games?.map((game) => (
                <option key={game.id} value={game.id}>
                  {game.name}
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama produk / SKU..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-indigo-500"
              />
            </div>
            <button
              onClick={() => refreshProducts()}
              disabled={productsLoading}
              title="Muat ulang katalog"
              className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-400 transition hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${productsLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {selectedCodes.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3">
            <span className="text-xs font-semibold text-indigo-200">
              {numberFormatter.format(selectedCodes.length)} produk dipilih
              {selectedGame ? `, nominal dibuat di ${selectedGame.name}` : ". Pilih game tujuan nominal terlebih dahulu"}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSelectedCodes([])}
                disabled={isCreatingNominals}
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Kosongkan pilihan
              </button>
              <button
                onClick={createNominals}
                disabled={!gameId || !canManageNominals || isCreatingNominals}
                className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isCreatingNominals ? "Membuat nominal..." : "Buat Nominal Terpilih"}
              </button>
            </div>
          </div>
        )}

        {creationSummary && (
          <div
            className={
              creationSummary.failed.length > 0
                ? "mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
                : "mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100"
            }
          >
            <p className="font-semibold">
              {creationSummary.created} nominal dibuat
              {creationSummary.skipped > 0 ? `, ${creationSummary.skipped} SKU sudah ada dan dilewati` : ""}
              {creationSummary.failed.length > 0 ? `, ${creationSummary.failed.length} gagal` : ""}.
            </p>
            {creationSummary.failed.length > 0 && (
              <p className="mt-1 text-amber-200">
                SKU gagal tetap dipilih untuk dicoba ulang:{" "}
                {creationSummary.failed
                  .slice(0, 3)
                  .map((item) => `${item.productCode} (${item.message})`)
                  .join(", ")}
                {creationSummary.failed.length > 3 ? `, dan ${creationSummary.failed.length - 3} lainnya` : ""}.
              </p>
            )}
          </div>
        )}

        {productsError ? (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-5 text-center text-xs text-rose-300">
            Gagal memuat katalog. Pastikan API Key dan URL TopupKuy sudah benar.
          </div>
        ) : productsLoading ? (
          <div className="py-16 text-center text-xs text-slate-500">
            <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-indigo-400" />
            Memuat katalog TopupKuy...
          </div>
        ) : totalItems === 0 ? (
          <div className="py-16 text-center text-xs text-slate-500">Tidak ada produk ditemukan.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-max min-w-full table-auto text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        title="Pilih semua produk di halaman ini"
                        checked={allPageSelected}
                        onChange={togglePage}
                      />
                    </th>
                    <th className="px-3 py-3">Produk</th>
                    <th className="px-3 py-3">Harga Modal</th>
                    <th className="px-3 py-3">SKU / Product Code</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {pageItems.map((product) => (
                    <ProductRow
                      key={product.product_code}
                      product={product}
                      selected={selectedSet.has(product.product_code)}
                      copied={copiedCode === product.product_code}
                      onToggle={toggleProduct}
                      onCopy={copyCode}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* Paginasi */}
            <div className="mt-4 flex flex-col gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Menampilkan {numberFormatter.format(rangeStart)}–{numberFormatter.format(rangeEnd)} dari{" "}
                  {numberFormatter.format(totalItems)}
                </span>
                {totalItems > pageSize && (
                  <button
                    onClick={toggleAllResults}
                    className="font-semibold text-indigo-400 hover:text-indigo-300"
                  >
                    {allResultsSelected
                      ? "Batalkan pilihan semua hasil"
                      : `Pilih semua ${numberFormatter.format(totalItems)} hasil`}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
                  Per halaman
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value));
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-slate-200 outline-none focus:border-indigo-500"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(1)}
                    disabled={currentPage === 1}
                    title="Halaman pertama"
                    className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 hover:text-white disabled:opacity-40"
                  >
                    <ChevronsLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    title="Sebelumnya"
                    className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 hover:text-white disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 font-mono text-slate-200">
                    {currentPage} / {numberFormatter.format(totalPages)}
                  </span>
                  <button
                    onClick={() => setPage(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    title="Berikutnya"
                    className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 hover:text-white disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setPage(totalPages)}
                    disabled={currentPage === totalPages}
                    title="Halaman terakhir"
                    className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 hover:text-white disabled:opacity-40"
                  >
                    <ChevronsRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}