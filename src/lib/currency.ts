export interface CurrencyEntry {
  id?: number;
  code: string;
  name?: string;
  symbol?: string;
  rate_to_idr: number;
  provider_code?: string;
  is_active?: boolean;
}

export interface ResolvedCurrency {
  code: string;
  symbol: string;
  rate_to_idr: number;
}

export const IDR_CURRENCY: ResolvedCurrency = {
  code: "IDR",
  symbol: "Rp",
  rate_to_idr: 1,
};

/**
 * Multiplies an amount in a provider's native currency by the exchange rate
 * and rounds UP (ceil) to the nearest whole Rupiah (e.g. 80000.1 -> 80001).
 * The rate itself is never rounded; a 1e-9 epsilon guards against float noise.
 */
export function convertToIDR(amount: number, rate: number): number {
  if (!amount || amount <= 0 || Number.isNaN(amount)) return 0;
  if (!rate || rate <= 0 || rate === 1) return Math.ceil(amount - 1e-9);
  return Math.ceil(amount * rate - 1e-9);
}

/**
 * Resolves the active currency & rate for any provider dynamically,
 * checking explicit provider.currency_code first, then provider.balance_unit,
 * then currency.provider_code (supports comma-separated lists).
 */
export function resolveProviderCurrency(
  provider?: {
    code?: string;
    currency_code?: string;
    balance_unit?: string;
    balance_symbol?: string;
    rate_to_idr?: number;
  } | null,
  currencies?: CurrencyEntry[] | null
): ResolvedCurrency {
  if (!provider) return IDR_CURRENCY;

  const list = Array.isArray(currencies) ? currencies : [];
  const active = list.filter((c) => c && c.is_active !== false && Number(c.rate_to_idr) > 0);

  const explicit = (provider.currency_code || "").trim().toUpperCase();
  if (explicit === "IDR") return IDR_CURRENCY;
  if (explicit) {
    const match = active.find((c) => (c.code || "").trim().toUpperCase() === explicit);
    if (match) {
      return {
        code: match.code.trim().toUpperCase(),
        symbol: (match.symbol || "").trim() || match.code.trim().toUpperCase(),
        rate_to_idr: Number(match.rate_to_idr),
      };
    }
  }

  const unit = (provider.balance_unit || "").trim().toUpperCase();
  if (unit && unit !== "IDR") {
    const match = active.find((c) => (c.code || "").trim().toUpperCase() === unit);
    if (match) {
      return {
        code: match.code.trim().toUpperCase(),
        symbol: (match.symbol || "").trim() || match.code.trim().toUpperCase(),
        rate_to_idr: Number(match.rate_to_idr),
      };
    }
    if (provider.rate_to_idr && Number(provider.rate_to_idr) > 0) {
      return {
        code: unit,
        symbol: (provider.balance_symbol || "").trim() || unit,
        rate_to_idr: Number(provider.rate_to_idr),
      };
    }
  }

  const provCode = (provider.code || "").trim().toUpperCase();
  if (provCode) {
    const match = active.find((c) =>
      (c.provider_code || "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && s !== "MANUAL")
        .includes(provCode)
    );
    if (match) {
      return {
        code: match.code.trim().toUpperCase(),
        symbol: (match.symbol || "").trim() || match.code.trim().toUpperCase(),
        rate_to_idr: Number(match.rate_to_idr),
      };
    }
  }

  return IDR_CURRENCY;
}

export function formatRupiah(val?: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val || 0);
}

export function formatRate(val?: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 6,
  }).format(val || 0);
}

export function formatNativeAmount(val?: number, info?: ResolvedCurrency | null): string {
  const num = Number(val || 0);
  if (!info || info.code === "IDR") {
    return formatRupiah(num);
  }
  const formatted = num.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
  return `${formatted} ${info.symbol || info.code}`;
}

/**
 * Menerapkan rate khusus SKU (provider_products.rate_override) di atas kurs
 * mata uang provider. Diabaikan untuk IDR dan nilai tidak valid, sama dengan backend.
 */
export function withRateOverride(
  info: ResolvedCurrency,
  override?: number | string | null
): ResolvedCurrency {
  if (!info || info.code === "IDR") return info;
  if (override === null || override === undefined || override === "") return info;
  const v = Number(override);
  if (!Number.isFinite(v) || v <= 0) return info;
  return { ...info, rate_to_idr: v };
}
