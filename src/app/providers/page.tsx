"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  RefreshCw,
  Save,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { isOtomaxMember as isOtomaX } from "@/lib/otomax-response";
import ManualReferenceSettings from "@/components/ManualReferenceSettings";
import {
  CurrencyEntry,
  convertToIDR,
  formatNativeAmount,
  formatRupiah,
  resolveProviderCurrency,
} from "@/lib/currency";

const fetcher = (url: string) => api.get(url).then((res) => res.data.data);

const memberSettingsPath = (code: string) =>
  isOtomaX(code) ? `/admin/providers/otomax/${code.toLowerCase()}` : "/admin/providers/sipas";

type ProviderItem = {
  id: number;
  name: string;
  code: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
  balance?: number;
  currency_code?: string;
  balance_unit?: string;
  balance_symbol?: string;
  rate_to_idr?: number;
  balance_idr?: number;
  balance_checked_at?: string | null;
  last_price_sync_at?: string | null;
  supports_catalog?: boolean;
};

type Reference = {
  invoice_template: string;
  ref_id_template: string;
  tokens: string[];
};

type FFZSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
};

type DigiflazzSettings = {
  configured: boolean;
  id?: number;
  name: string;
  base_url: string;
  username: string;
  is_active: boolean;
  api_key_configured: boolean;
  secret_configured?: boolean;
};

type ExcellentStoreSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
  secret_configured: boolean;
};

type VocaSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  merchant_id: string;
  is_active: boolean;
  secret_key_configured: boolean;
  callback_key_configured: boolean;
};

const keyProviderCodes = ["ASMARKET", "JOSJISDIFFA", "BOSTGAME", "EXCELLSTORE", "ISYANASTORE", "NEKOMON"];

type ASMarketSettings = {
  secret_configured?: boolean;
  callback_url?: string;
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
};

type OnoystoreSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
};

type TopupKuySettings = {
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
};

type VexagameSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  is_active: boolean;
  api_key_configured: boolean;
  pin_configured: boolean;
   webhook_secret_configured: boolean; 
};

type MemberSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  member_id: string;
  is_active: boolean;
  password_configured: boolean;
  pin_configured: boolean;
};

type IDVSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  partner_id: string;
  idv_user_id: string;
  is_active: boolean;
  secret_token_configured: boolean;
};

type DenstrixSettings = {
  configured: boolean;
  name: string;
  base_url: string;
  username: string;
  is_active: boolean;
  api_key_configured: boolean;
};

type KiosgamerStatus = {
  configured: boolean;
  status: string;
  username?: string;
  uid?: string;
  oauth_expiry_time?: number;
  has_totp_secret: boolean;
  last_checked_at?: string | null;
  last_recovered_at?: string | null;
};
export default function ProvidersPage() {
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);

  const { data: providers, mutate } = useSWR<ProviderItem[]>(
    "/admin/providers",
    fetcher,
    {
      refreshInterval: autoRefresh ? 10000 : 0,
      onSuccess: () => setLastRefreshedAt(new Date()),
    }
  );
  const { data: currencies } = useSWR<CurrencyEntry[]>("/admin/currencies", fetcher);
  const sortedProviders = useMemo(() => {
    if (!providers) return [];
    return [...providers].sort((a, b) => {
      const ca = resolveProviderCurrency(a, currencies);
      const cb = resolveProviderCurrency(b, currencies);
      const foreignDiff = Number(ca.code !== "IDR") - Number(cb.code !== "IDR");
      if (foreignDiff !== 0) return foreignDiff;
      const aIDR = convertToIDR(a.balance ?? 0, ca.rate_to_idr);
      const bIDR = convertToIDR(b.balance ?? 0, cb.rate_to_idr);
      if (bIDR !== aIDR) return bIDR - aIDR;
      return a.name.localeCompare(b.name);
    });
  }, [providers, currencies]);
  const { data: refData, mutate: mutateReference } = useSWR<Reference>(
    "/admin/settings/transaction-reference",
    fetcher
  );

  const [reference, setReference] = useState<Reference>({
    invoice_template: "",
    ref_id_template: "",
    tokens: [],
  });
  const [selected, setSelected] = useState<ProviderItem | null>(null);

  // Common Form States
  const [name, setName] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [providerCurrencyCode, setProviderCurrencyCode] = useState("");
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [apiKey, setAPIKey] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [referenceSaveResult, setReferenceSaveResult] = useState<{ success: boolean; message: string } | null>(null);

  // FFZStore State
  const [ffz, setFFZ] = useState<FFZSettings | null>(null);

  // Digiflazz State
  const [digi, setDigi] = useState<DigiflazzSettings | null>(null);
  const [digiUsername, setDigiUsername] = useState("");
  const [digiSecret, setDigiSecret] = useState("");

  // Voca State
const [voca, setVoca] = useState<VocaSettings | null>(null);
const [vocaMerchantId, setVocaMerchantId] = useState("");
const [vocaSecretKey, setVocaSecretKey] = useState("");
const [vocaCallbackKey, setVocaCallbackKey] = useState("");

// ExcellentStore State
  const [excellent, setExcellent] = useState<ExcellentStoreSettings | null>(null);
  const [excellentSecret, setExcellentSecret] = useState("");

    // ASMarket State
  const [asmarket, setAsmarket] = useState<ASMarketSettings | null>(null);
  const [isyanaSecret, setIsyanaSecret] = useState("");
  // Onoystore State
  const [onoystore, setOnoystore] = useState<OnoystoreSettings | null>(null);

  // TopupKuy State
  const [topupkuy, setTopupkuy] = useState<TopupKuySettings | null>(null);

  // Vexagame State
  const [vexagame, setVexagame] = useState<VexagameSettings | null>(null);
  const [vexagamePin, setVexagamePin] = useState(""); 
  const [vexagameWebhookSecret, setVexagameWebhookSecret] = useState("");

  // SIPAS & OtomaX
  const [memberSettings, setMemberSettings] = useState<MemberSettings | null>(null);
  const [memberId, setMemberId] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [memberPin, setMemberPin] = useState("");

    // IDV State
  const [idv, setIdv] = useState<IDVSettings | null>(null);
  const [idvPartnerId, setIdvPartnerId] = useState("");
  const [idvSecretToken, setIdvSecretToken] = useState("");
  const [idvUserId, setIdvUserId] = useState("");

  // Denstrix State
const [denstrix, setDenstrix] = useState<DenstrixSettings | null>(null);
const [denstrixUsername, setDenstrixUsername] = useState("");

  // Kiosgamer States
  const [kiosStatus, setKiosStatus] = useState<KiosgamerStatus | null>(null);
  const [kiosSessionKey, setKiosSessionKey] = useState("");
  const [kiosTotpSecret, setKiosTotpSecret] = useState("");
  const [showSessionKey, setShowSessionKey] = useState(false);
  const [showTotpSecret, setShowTotpSecret] = useState(false);
  const [isCheckingKios, setIsCheckingKios] = useState(false);
  const [isRecoveringKios, setIsRecoveringKios] = useState(false);

  // Per-card balance & price sync loading indicators
  const [checkingBalanceId, setCheckingBalanceId] = useState<number | null>(null);
  const [syncingPriceCode, setSyncingPriceCode] = useState<string | null>(null);
  const [isSyncingAllPrices, setIsSyncingAllPrices] = useState(false);
  const [cardNotice, setCardNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshAllBalances = async () => {
    setIsRefreshingAll(true);
    setNotice("");
    setCardNotice(null);
    try {
      const res = await api.post("/admin/providers/refresh-balances");
      if (res.data?.data) {
        await mutate(res.data.data, false);
      } else {
        await mutate();
      }
      setLastRefreshedAt(new Date());
      setNotice("Saldo seluruh provider berhasil diperbarui secara realtime!");
      setCardNotice({ ok: true, text: "Saldo seluruh provider berhasil diperbarui secara realtime!" });
    } catch (err: any) {
      const msg = err.response?.data?.message || "Gagal memperbarui saldo provider.";
      setNotice(msg);
      setCardNotice({ ok: false, text: msg });
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const syncAllProviderPrices = async () => {
    setIsSyncingAllPrices(true);
    setCardNotice(null);
    try {
      const res = await api.post("/admin/providers/sync-prices");
      await mutate();
      setCardNotice({
        ok: true,
        text: res.data?.message || "Sinkronisasi harga seluruh provider aktif berhasil dijalankan.",
      });
    } catch (err: any) {
      setCardNotice({
        ok: false,
        text: err.response?.data?.message || "Gagal menyinkronkan harga provider.",
      });
    } finally {
      setIsSyncingAllPrices(false);
    }
  };

  const syncProviderPrices = async (item: ProviderItem) => {
    setSyncingPriceCode(item.code);
    setCardNotice(null);
    try {
      const res = await api.post(`/admin/providers/${item.code}/sync-prices`);
      await mutate();
      setCardNotice({
        ok: true,
        text: res.data?.message || `Harga produk ${item.name} berhasil disinkronkan.`,
      });
    } catch (err: any) {
      setCardNotice({
        ok: false,
        text: err.response?.data?.message || `Gagal menyinkronkan harga ${item.name}.`,
      });
    } finally {
      setSyncingPriceCode(null);
    }
  };

  useEffect(() => {
    if (refData) setReference(refData);
  }, [refData]);

  const formatBalance = (item: ProviderItem) => {
    const info = resolveProviderCurrency(item, currencies);
    return formatNativeAmount(item.balance, info);
  };

  const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return "-";
  return new Date(dateStr).toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
};

  const formatUnixExpiry = (expiryUnix?: number) => {
    if (!expiryUnix || expiryUnix <= 0) return "-";
    const date = new Date(expiryUnix * 1000);
    const now = new Date();
    const isExpired = date < now;
    return `${date.toLocaleString("id-ID", {
      dateStyle: "short",
      timeStyle: "short",
    })} ${isExpired ? "(Kadaluarsa)" : ""}`;
  };

  const refreshProviderBalance = async (id: number) => {
    setCheckingBalanceId(id);
    setNotice("");
    setCardNotice(null);
    try {
      const res = await api.get(`/admin/providers/${id}/balance`);
      await mutate();
      const msg = `Saldo ${res.data.data?.name || "provider"} berhasil diperbarui.`;
      setNotice(msg);
      setCardNotice({ ok: true, text: msg });
    } catch (err: any) {
      const msg = err.response?.data?.message || "Gagal memperbarui saldo provider.";
      setNotice(msg);
      setCardNotice({ ok: false, text: msg });
    } finally {
      setCheckingBalanceId(null);
    }
  };

  const saveReference = async () => {
    setSaving(true);
    setNotice("");
    setReferenceSaveResult(null);
    try {
      const res = await api.put("/admin/settings/transaction-reference", reference);
      // Merge response with existing tokens so the token chip list is never undefined
      const saved = res.data.data;
      await mutateReference(
        { ...saved, tokens: saved.tokens ?? reference.tokens ?? [] },
        false
      );
      setReference((current) => ({ ...current, invoice_template: saved.invoice_template, ref_id_template: saved.ref_id_template, tokens: saved.tokens ?? current.tokens }));
      setNotice("Format invoice dan ref ID global tersimpan.");
      setReferenceSaveResult({ success: true, message: "Format invoice dan Ref ID global berhasil disimpan." });
    } catch (error: any) {
      const message = error.response?.data?.message || "Gagal menyimpan format global.";
      setNotice(message);
      setReferenceSaveResult({ success: false, message });
    } finally {
      setSaving(false);
    }
  };

  const manageRequest = useRef(0);
  const openManage = async (item: ProviderItem) => {
    const request = ++manageRequest.current;
    setSelected(item);
    setNotice("");
    setAPIKey("");
    setDigiSecret("");
    setExcellentSecret("");
    setExcellent(null);
    setAsmarket(null);
    setIsyanaSecret("");
    setOnoystore(null);
    setTopupkuy(null);
    setVoca(null);
    setVocaSecretKey("");
    setVocaCallbackKey("");
    setFFZ(null);
    setDigi(null);
    setVexagame(null);
    setMemberSettings(null);
    setMemberId("");
    setDenstrix(null);
    setVexagamePin("");
    setVexagameWebhookSecret("");
    setMemberPassword("");
    setMemberPin("");
    setIdv(null);
    setIdvSecretToken("");
    setName(item.name);
    setBaseURL(item.base_url);
    setProviderCurrencyCode(item.currency_code || "");
    setIsActive(item.is_active);

    const code = item.code.toUpperCase();
    if (code === "FFZSTORE") {
      try {
        const res = await api.get("/admin/providers/ffzstore");
        if (request !== manageRequest.current) return;
        const data: FFZSettings = res.data.data;
        setFFZ(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (code === "DIGIFLAZZ") {
      try {
        const res = await api.get("/admin/providers/digiflazz");
        if (request !== manageRequest.current) return;
        const data: DigiflazzSettings = res.data.data;
        setDigi(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setDigiUsername(data.username || "");
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
      } else if (code === "EXCELLENT" || code === "MUMTAZSHOP") {
      try {
        const res = await api.get(`/admin/providers/${code.toLowerCase()}`);
        if (request !== manageRequest.current) return;
        const data: ExcellentStoreSettings = res.data.data;
        setExcellent(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (keyProviderCodes.includes(code)) {
      try {
        const res = await api.get(`/admin/providers/${code.toLowerCase()}`);
        if (request !== manageRequest.current) return;
        const data: ASMarketSettings = res.data.data;
        setAsmarket(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (code === "VEXAGAME") {
      try {
        const res = await api.get("/admin/providers/vexagame");
        if (request !== manageRequest.current) return;
        const data: VexagameSettings = res.data.data;
        setVexagame(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
      } else if (code === "ONOYSTORE") {
      try {
        const res = await api.get("/admin/providers/onoystore");
        if (request !== manageRequest.current) return;
        const data: OnoystoreSettings = res.data.data;
        setOnoystore(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (code === "TOPUPKUY") {
      try {
        const res = await api.get("/admin/providers/topupkuy");
        if (request !== manageRequest.current) return;
        const data: TopupKuySettings = res.data.data;
        setTopupkuy(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (code === "SIPASTK" || isOtomaX(code)) {
      try {
        const res = await api.get(memberSettingsPath(code));
        if (request !== manageRequest.current) return;
        const data: MemberSettings = res.data.data;
        setMemberSettings(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setMemberId(data.member_id || "");
        setIsActive(data.is_active);
      } catch {
        if (request === manageRequest.current) setNotice("Pengaturan gagal dimuat. Tutup lalu buka kembali untuk mencoba lagi.");
      }
      } else if (code === "VOCA" || code === "VOCAGAME") {
      try {
        const res = await api.get("/admin/providers/voca");
        if (request !== manageRequest.current) return;
        const data: VocaSettings = res.data.data;
        setVoca(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setVocaMerchantId(data.merchant_id || "");
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
      } else if (code === "IDV") {
      try {
        const res = await api.get("/admin/providers/idv");
        if (request !== manageRequest.current) return;
        const data: IDVSettings = res.data.data;
        setIdv(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setIdvPartnerId(data.partner_id || "");
        setIdvUserId(data.idv_user_id || "");
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
      } else if (code === "DENSTRIX") {
      try {
        const res = await api.get("/admin/providers/denstrix");
        if (request !== manageRequest.current) return;
        const data: DenstrixSettings = res.data.data;
        setDenstrix(data);
        setName(data.name);
        setBaseURL(data.base_url);
        setDenstrixUsername(data.username || "");
        setIsActive(data.is_active);
      } catch {
        // fallback
      }
    } else if (code === "KIOSGAMER") {
      try {
        const res = await api.get("/admin/kiosgamer/status");
        setKiosStatus(res.data.data);
      } catch {
        // fallback
      }
      setKiosSessionKey("");
      setKiosTotpSecret("");
      setShowSessionKey(false);
      setShowTotpSecret(false);
    }
  };

  const saveFFZ = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/ffzstore", {
        name,
        base_url: baseURL,
        api_key: apiKey,
        is_active: isActive,
      });
      setAPIKey("");
      await mutate();
      setNotice("Konfigurasi FFZStore tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan FFZStore.");
    } finally {
      setSaving(false);
    }
  };

  const saveDigiflazz = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/digiflazz", {
        name,
        base_url: baseURL,
        username: digiUsername,
        api_key: apiKey,
        secret: digiSecret,
        is_active: isActive,
      });
      setAPIKey("");
      setDigiSecret("");
      const fresh = await api.get("/admin/providers/digiflazz");
      setDigi(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi Digiflazz tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan Digiflazz.");
    } finally {
      setSaving(false);
    }
  };
  const saveExcellentStore = async () => {
    setSaving(true);
    setNotice("");
    try {
      const code = (selected?.code || "EXCELLENT").toLowerCase();
      await api.put(`/admin/providers/${code}`, {
        name,
        base_url: baseURL,
        api_key: apiKey,
        secret: excellentSecret,
        is_active: isActive,
      });
      setAPIKey("");
      setExcellentSecret("");
     const fresh = await api.get(`/admin/providers/${code}`);
      setExcellent(fresh.data.data);
      await mutate();
     setNotice(`Konfigurasi ${selected?.name || "provider"} tersimpan.`);
    } catch (error: any) {
      setNotice(error.response?.data?.message || `Gagal menyimpan ${selected?.name || "provider"}.`);
    } finally {
      setSaving(false);
    }
  };

    const saveASMarket = async () => {
    setSaving(true);
    setNotice("");
    try {
      const code = (selected?.code || "ASMARKET").toLowerCase();
      await api.put(`/admin/providers/${code}`, {
        name,
        base_url: baseURL,
        api_key: apiKey,
        ...(code === "isyanastore" ? { secret: isyanaSecret } : {}),
        is_active: isActive,
      });
      setAPIKey("");
      setIsyanaSecret("");
      const fresh = await api.get(`/admin/providers/${code}`);
      setAsmarket(fresh.data.data);
      await mutate();
      setNotice(`Konfigurasi ${selected?.name || "provider"} tersimpan.`);
    } catch (error: any) {
      setNotice(error.response?.data?.message || `Gagal menyimpan ${selected?.name || "provider"}.`);
    } finally {
      setSaving(false);
    }
  };

  const saveOnoystore = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/onoystore", {
        name,
        base_url: baseURL,
        api_key: apiKey,
        is_active: isActive,
      });
      setAPIKey("");
      const fresh = await api.get("/admin/providers/onoystore");
      setOnoystore(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi Onoystore tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan Onoystore.");
    } finally {
      setSaving(false);
    }
  };

  const saveTopupKuy = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/topupkuy", {
        name,
        base_url: baseURL,
        api_key: apiKey,
        is_active: isActive,
      });
      setAPIKey("");
      const fresh = await api.get("/admin/providers/topupkuy");
      setTopupkuy(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi TopupKuy tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan TopupKuy.");
    } finally {
      setSaving(false);
    }
  };

  const saveVexagame = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/vexagame", {
        name,
        base_url: baseURL,
        api_key: apiKey,
        pin: vexagamePin,
        webhook_secret: vexagameWebhookSecret, 
        is_active: isActive,
      });
      setAPIKey("");
      setVexagamePin("");
      setVexagameWebhookSecret("");
      const fresh = await api.get("/admin/providers/vexagame");
      setVexagame(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi Vexagame tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan Vexagame.");
    } finally {
      setSaving(false);
    }
  };

  const saveMemberSettings = async () => {
    if (!selected) return;
    const path = memberSettingsPath(selected.code);
    const request = manageRequest.current;
    setSaving(true);
    setNotice("");
    try {
      const saved = await api.put(path, {
        name,
        base_url: baseURL,
        member_id: memberId,
        password: memberPassword,
        pin: memberPin,
        is_active: isActive,
      });
      await mutate();
      if (request !== manageRequest.current) return;
      setMemberPassword("");
      setMemberPin("");
      setMemberSettings(saved.data.data);
      setMemberId(saved.data.data.member_id);
      setNotice(`Konfigurasi ${selected.name} tersimpan.`);
    } catch (error: any) {
      if (request === manageRequest.current) setNotice(error.response?.data?.message || `Gagal menyimpan ${selected.name}.`);
    } finally {
      setSaving(false);
    }
  };

    const saveIDV = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/idv", {
        name,
        base_url: baseURL,
        partner_id: idvPartnerId,
        secret_token: idvSecretToken,
        idv_user_id: idvUserId,
        is_active: isActive,
      });
      setIdvSecretToken("");
      const fresh = await api.get("/admin/providers/idv");
      setIdv(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi IDV tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan IDV.");
    } finally {
      setSaving(false);
    }
  };

  const saveDenstrix = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/denstrix", {
        name,
        base_url: baseURL,
        username: denstrixUsername,
        api_key: apiKey,
        is_active: isActive,
      });
      setAPIKey("");
      const fresh = await api.get("/admin/providers/denstrix");
      setDenstrix(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi Denstrix tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan Denstrix.");
    } finally {
      setSaving(false);
    }
  };

  const saveVoca = async () => {
    setSaving(true);
    setNotice("");
    try {
      await api.put("/admin/providers/voca", {
        name,
        base_url: baseURL,
        merchant_id: vocaMerchantId,
        secret_key: vocaSecretKey,
        callback_key: vocaCallbackKey,
        is_active: isActive,
      });
      setVocaSecretKey("");
      setVocaCallbackKey("");
      const fresh = await api.get("/admin/providers/voca");
      setVoca(fresh.data.data);
      await mutate();
      setNotice("Konfigurasi Voca tersimpan.");
    } catch (error: any) {
      setNotice(error.response?.data?.message || "Gagal menyimpan Voca.");
    } finally {
      setSaving(false);
    }
  };
const saveKiosgamer = async () => {
    setSaving(true);
    setNotice("");
    try {
      if (kiosSessionKey || kiosTotpSecret) {
        await api.post("/admin/kiosgamer/credentials", {
          session_key: kiosSessionKey,
          totp_secret: kiosTotpSecret,
        });
      }
      if (selected) {
        await api.put(`/admin/providers/${selected.id}`, {
          name,
          base_url: baseURL,
          is_active: isActive,
        });
      }
      setKiosSessionKey("");
      setKiosTotpSecret("");
      await mutate();
      const res = await api.get("/admin/kiosgamer/status");
      setKiosStatus(res.data.data);
      setNotice("Konfigurasi dan kredensial Kiosgamer berhasil tersimpan.");
    } catch (err: any) {
      setNotice(err.response?.data?.message || "Gagal menyimpan kredensial Kiosgamer.");
    } finally {
      setSaving(false);
    }
  };

  const handleKiosHealthCheck = async () => {
    setIsCheckingKios(true);
    setNotice("");
    try {
      await api.post("/admin/kiosgamer/health-check");
      const res = await api.get("/admin/kiosgamer/status");
      setKiosStatus(res.data.data);
      setNotice("Pengecekan sesi Kiosgamer berhasil: Sesi aktif dan valid!");
    } catch (err: any) {
      setNotice(err.response?.data?.message || "Gagal mengecek sesi Kiosgamer.");
    } finally {
      setIsCheckingKios(false);
    }
  };

  const handleKiosRecover = async () => {
    setIsRecoveringKios(true);
    setNotice("");
    try {
      await api.post("/admin/kiosgamer/recover");
      const res = await api.get("/admin/kiosgamer/status");
      setKiosStatus(res.data.data);
      setNotice("Sesi Kiosgamer berhasil dipulihkan secara otomatis melalui SSO!");
    } catch (err: any) {
      setNotice(err.response?.data?.message || "Pemulihan sesi otomatis Kiosgamer gagal.");
    } finally {
      setIsRecoveringKios(false);
    }
  };

  const getKiosStatusBadge = (status?: string) => {
    switch (status) {
      case "ACTIVE":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" /> Sesi Aktif
          </span>
        );
      case "EXPIRED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" /> Sesi Kadaluarsa
          </span>
        );
      case "REAUTH_REQUIRED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/10 border border-rose-500/30 text-rose-400">
            <AlertCircle className="w-3.5 h-3.5" /> Perlu Login Manual
          </span>
        );
      case "CHALLENGE_REQUIRED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 border border-purple-500/30 text-purple-400">
            <ShieldCheck className="w-3.5 h-3.5" /> Perlu Challenge/Captcha
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 border border-slate-700 text-slate-400">
            <HelpCircle className="w-3.5 h-3.5" /> Belum Dikonfigurasi
          </span>
        );
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5">
        <div className="flex gap-3">
          <Server className="h-5 w-5 text-indigo-300" />
          <div>
            <h1 className="text-xl font-bold text-white">Providers Center</h1>
            <p className="mt-1 text-sm text-slate-300">
              Kelola seluruh provider, pantau saldo real-time, dan atur kredensial masing-masing provider secara langsung melalui popup.
            </p>
          </div>
        </div>
      </div>

      {/* Global Invoice & Ref ID Format */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="font-bold text-white">Format Invoice & Ref ID Global</h2>
          <p className="mt-1 text-xs text-slate-400">
            Berlaku untuk seluruh provider dan transaksi baru; tidak disimpan per provider.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-sm text-slate-200">
            Template Invoice
            <input
              value={reference.invoice_template}
              onChange={(e) => setReference({ ...reference, invoice_template: e.target.value })}
              placeholder="INV-{date}-{random}"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm"
            />
          </label>
          <label className="text-sm text-slate-200">
            Template Ref ID
            <input
              value={reference.ref_id_template}
              onChange={(e) => setReference({ ...reference, ref_id_template: e.target.value })}
              placeholder="REF-{timestamp}-{random}"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {(reference.tokens ?? []).map((token) => (
            <button
              key={token}
              type="button"
              onClick={() => navigator.clipboard.writeText(token)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-slate-300 hover:border-indigo-500"
            >
              <Copy className="h-3 w-3" />
              {token}
            </button>
          ))}
        </div>
        <div className="space-y-1 text-[11px] text-slate-400">
          <p>
            <code className="font-mono text-indigo-400">{"{seller_sku}"}</code> diganti SKU Seller/H2H nominal, sedangkan{" "}
            <code className="font-mono text-indigo-400">{"{prev_tx_id}"}</code> mengambil ID transaksi sebelumnya (mis. saat membuat transaksi ID 11, nilainya <code className="font-mono text-slate-200">10</code>).
          </p>
          <p className="text-slate-500">
            Jika template belum memakai <code className="font-mono text-slate-300">{"{random}"}</code> atau <code className="font-mono text-slate-300">{"{alnum}"}</code>, akhiran random ditambahkan otomatis tanpa tanda <code className="font-mono text-slate-300">-</code>.
          </p>
        </div>
        <button
          onClick={saveReference}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          Simpan Format Global
        </button>
      </section>

      {referenceSaveResult && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" onClick={() => setReferenceSaveResult(null)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${referenceSaveResult.success ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-rose-500/30 bg-rose-500/10 text-rose-400"}`}>
                {referenceSaveResult.success ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
              </div>
              <div><h3 className="text-base font-bold text-white">{referenceSaveResult.success ? "Format tersimpan" : "Format belum tersimpan"}</h3><p className="mt-1 text-xs leading-relaxed text-slate-400">{referenceSaveResult.message}</p></div>
            </div>
            <div className="mt-5 flex justify-end"><button onClick={() => setReferenceSaveResult(null)} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500">Tutup</button></div>
          </div>
        </div>, document.body
      )}

      <ManualReferenceSettings />

      {/* Realtime Saldo Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="relative flex h-3.5 w-3.5 items-center justify-center">
            {autoRefresh && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span className={`relative inline-flex rounded-full h-3 w-3 ${autoRefresh ? "bg-emerald-500 shadow-sm shadow-emerald-500/50" : "bg-slate-600"}`}></span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">Monitoring Saldo Provider Real-Time</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                autoRefresh ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30" : "bg-slate-800 text-slate-400 border border-slate-700"
              }`}>
                {autoRefresh ? "● Realtime Aktif (Auto-Sync 10s)" : "Manual"}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {lastRefreshedAt
                ? `Terakhir diperbarui: ${lastRefreshedAt.toLocaleTimeString("id-ID")}`
                : "Saldo diperbarui otomatis secara berkala"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
              autoRefresh
                ? "bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
                : "bg-emerald-950/40 border-emerald-600/40 text-emerald-300 hover:bg-emerald-900/40"
            }`}
          >
            {autoRefresh ? "Jeda Auto-Sync" : "Nyalakan Auto-Sync"}
          </button>

          <button
            type="button"
            onClick={syncAllProviderPrices}
            disabled={isSyncingAllPrices}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-amber-600/20 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncingAllPrices ? "animate-spin" : ""}`} />
            {isSyncingAllPrices ? "Menyinkronkan Semua Harga..." : "Bypass Get Price Semua"}
          </button>

          <button
            type="button"
            onClick={refreshAllBalances}
            disabled={isRefreshingAll}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingAll ? "animate-spin" : ""}`} />
            {isRefreshingAll ? "Mengecek Semua Saldo..." : "Refresh Semua Saldo Realtime"}
          </button>
        </div>
      </div>

      {cardNotice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            cardNotice.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {cardNotice.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{cardNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setCardNotice(null)}
            className="text-slate-400 hover:text-white p-0.5"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Provider Cards with Balance */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {sortedProviders.map((item) => (
          <div key={item.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-bold text-white text-base">{item.name}</h2>
                  <p className="font-mono text-xs text-indigo-300">{item.code}</p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                    item.is_active
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-700 bg-slate-800 text-slate-400"
                  }`}
                >
                  {item.is_active ? "AKTIF" : "NONAKTIF"}
                </span>
              </div>

              {/* Saldo Box */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Wallet className="h-3.5 w-3.5 text-indigo-400" />
                    Saldo Provider
                  </span>
                  <button
                    onClick={() => refreshProviderBalance(item.id)}
                    disabled={checkingBalanceId === item.id}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-50"
                    title="Cek Saldo Real-time"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        checkingBalanceId === item.id ? "animate-spin text-indigo-400" : ""
                      }`}
                    />
                  </button>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-lg font-black text-emerald-400 block">
                      {formatBalance(item)}
                    </span>
                    {(() => {
                      const info = resolveProviderCurrency(item, currencies);
                      if (info.code === "IDR") return null;
                      return (
                        <span className="text-[11px] font-mono text-amber-300/90 block">
                          ≈ {formatRupiah(convertToIDR(item.balance ?? 0, info.rate_to_idr))} (kurs {info.rate_to_idr})
                        </span>
                      );
                    })()}
                  </div>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {item.balance_checked_at ? formatDate(item.balance_checked_at) : "Belum dicek"}
                  </span>
                </div>
              </div>

              {/* Sinkron Harga Box (Bypass Get Price) */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <Tag className="h-3.5 w-3.5 text-amber-400" />
                    Harga Produk
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-0.5 truncate">
                    {item.supports_catalog
                      ? item.last_price_sync_at
                        ? `Sync: ${formatDate(item.last_price_sync_at)}`
                        : "Belum disinkron"
                      : isOtomaX(item.code) ? "Dari transaksi sukses" : "Katalog tidak didukung"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => syncProviderPrices(item)}
                  disabled={!item.supports_catalog || syncingPriceCode === item.code}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  title={
                    item.supports_catalog
                      ? "Bypass Get Price (Sinkron Harga Real-time)"
                      : "Provider ini tidak mendukung sinkron harga katalog"
                  }
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      syncingPriceCode === item.code ? "animate-spin text-amber-400" : ""
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Credential:</span>
                <span className={item.api_key_configured ? "text-emerald-400 font-medium" : "text-amber-400 font-medium"}>
                  {item.api_key_configured ? "Terkonfigurasi" : "Belum diisi"}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-500 truncate max-w-[150px]">
                {item.base_url}
              </span>
              <button
                onClick={() => openManage(item)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Kelola
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Kelola Provider */}
      {selected &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 my-auto max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="font-bold text-white text-lg">Kelola {selected.name}</h2>
                <p className="font-mono text-xs text-indigo-300">{selected.code}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-white p-1">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Notice Message */}
            {notice && (
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-400" />
                <span>{notice}</span>
              </div>
            )}

            {/* Dynamic Provider Currency Selector (applies to any provider) */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-amber-300">Mata Uang &amp; Kurs Provider</span>
                <span className="text-[10px] text-slate-400 font-mono">
                  Aktif: {resolveProviderCurrency({ ...selected, currency_code: providerCurrencyCode || selected.currency_code }, currencies).code}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  disabled={selected.code.toLowerCase() === "josjisdiffa"}
                  value={providerCurrencyCode}
                  onChange={(e) => setProviderCurrencyCode(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Otomatis (Cocokkan dari menu Mata Uang / Default IDR)</option>
                  <option value="IDR">IDR - Rupiah (Kurs 1)</option>
                  {(currencies || [])
                    .filter((c) => c.is_active !== false)
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} - {c.name || c.code} (1 {c.code} = Rp {c.rate_to_idr})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={savingCurrency || selected.code.toLowerCase() === "josjisdiffa"}
                  onClick={async () => {
                    setSavingCurrency(true);
                    setNotice("");
                    try {
                      await api.put(`/admin/providers/${selected.id}`, {
                        currency_code: providerCurrencyCode,
                      });
                      await mutate();
                      setSelected((prev) =>
                        prev ? { ...prev, currency_code: providerCurrencyCode } : prev
                      );
                      setNotice("Mata uang provider berhasil disimpan.");
                    } catch (err: any) {
                      setNotice(err.response?.data?.message || "Gagal menyimpan mata uang provider.");
                    } finally {
                      setSavingCurrency(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs disabled:opacity-50 shrink-0"
                >
                  {savingCurrency ? "Menyimpan..." : "Simpan Kurs"}
                </button>
              </div>
            </div>

            {/* DIGIFLAZZ MODAL CONTENT */}
            {selected.code.toUpperCase() === "DIGIFLAZZ" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL Digiflazz</label>
                  <input
                    type="url"
                    value={baseURL}
                    onChange={(e) => setBaseURL(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Username Digiflazz</label>
                  <input
                    type="text"
                    value={digiUsername}
                    onChange={(e) => setDigiUsername(e.target.value)}
                    placeholder="Username akun buyer Digiflazz"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Production API Key Digiflazz{" "}
                    {digi?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={
                        digi?.api_key_configured
                          ? "Kosongkan untuk mempertahankan API key saat ini"
                          : "Masukkan API key Digiflazz"
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  
                <label className="block text-slate-300 font-medium mb-1">
                  Webhook Secret Digiflazz{" "}
                  {digi?.secret_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                </label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                  <input
                    type="password"
                    value={digiSecret}
                    onChange={(e) => setDigiSecret(e.target.value)}
                    placeholder={
                      digi?.secret_configured
                        ? "Kosongkan untuk mempertahankan secret saat ini"
                        : "Masukkan secret webhook Digiflazz"
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100"
                  />
                </div>
              </div>

                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Aktifkan Provider Digiflazz</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <Link
                    href="/digiflazz"
                    className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    Buka Digiflazz Center & Sinkronisasi <ExternalLink className="h-3 w-3" />
                  </Link>

                  <button
                    onClick={saveDigiflazz}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Digiflazz"}
                  </button>
                </div>
              </div>
            )}

             {/* KIOSGAMER MODAL CONTENT (Mirip Kiosgamer Center) */}
            {selected.code.toUpperCase() === "KIOSGAMER" && (
              <div className="space-y-4 text-xs">
                {/* Session Status & Quick Actions */}
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Status Sesi Garena</span>
                      <div className="mt-1">{getKiosStatusBadge(kiosStatus?.status)}</div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleKiosHealthCheck}
                        disabled={isCheckingKios}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isCheckingKios ? "animate-spin" : ""}`} />
                        <span>{isCheckingKios ? "Memeriksa..." : "Cek Sesi"}</span>
                      </button>

                      <button
                        onClick={handleKiosRecover}
                        disabled={isRecoveringKios}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-semibold transition disabled:opacity-50"
                        title="Pulihkan sesi otomatis menggunakan Garena SSO"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{isRecoveringKios ? "Memulihkan..." : "Pulihkan SSO"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Summary Account Grid */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Akun / Username:</span>
                      <span className="font-bold text-white text-xs">{kiosStatus?.username || "-"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">UID Akun:</span>
                      <span className="font-mono font-bold text-amber-300 text-xs">{kiosStatus?.uid || "-"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">TOTP 2FA Secret:</span>
                      <span className={kiosStatus?.has_totp_secret ? "text-emerald-400 font-semibold" : "text-amber-400"}>
                        {kiosStatus?.has_totp_secret ? "Terpasang" : "Belum diisi"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Masa Berlaku OAuth:</span>
                      <span className="text-slate-300 text-[11px]">{formatUnixExpiry(kiosStatus?.oauth_expiry_time)}</span>
                    </div>
                  </div>
                </div>

                {/* Credential Inputs */}
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Garena Session Key / Cookie (sso_key)
                  </label>
                  <div className="relative">
                    <input
                      type={showSessionKey ? "text" : "password"}
                      value={kiosSessionKey}
                      onChange={(e) => setKiosSessionKey(e.target.value)}
                      placeholder="Tempel session key / cookie Garena baru di sini"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-3 pr-10 font-mono text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSessionKey(!showSessionKey)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-white"
                    >
                      {showSessionKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    TOTP 2FA Secret Key (16 karakter Base32)
                  </label>
                  <div className="relative">
                    <input
                      type={showTotpSecret ? "text" : "password"}
                      value={kiosTotpSecret}
                      onChange={(e) => setKiosTotpSecret(e.target.value)}
                      placeholder={
                        kiosStatus?.has_totp_secret
                          ? "Kosongkan untuk mempertahankan TOTP secret saat ini"
                          : "Contoh: JBSWY3DPEHPK3PXP"
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-3 pr-10 font-mono text-xs text-slate-100 uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTotpSecret(!showTotpSecret)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-white"
                    >
                      {showTotpSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Aktifkan Provider Kiosgamer</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <Link
                    href="/kiosgamer"
                    className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    Buka Kiosgamer Center Lengkap <ExternalLink className="h-3 w-3" />
                  </Link>

                  <button
                    onClick={saveKiosgamer}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Kredensial Kiosgamer"}
                  </button>
                </div>
              </div>
            )}

            {/* EXCELLENTSTORE MODAL CONTENT */}
           {["EXCELLENT", "MUMTAZSHOP"].includes(selected.code.toUpperCase()) && (
              <div className="space-y-4 text-xs">
                <div><label className="block text-slate-300 font-medium mb-1">Nama Provider</label><input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" /></div>
                <div><label className="block text-slate-300 font-medium mb-1">Base URL {selected.name}</label><input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="https://.../api/v1" className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" /></div>
                <div><label className="block text-slate-300 font-medium mb-1">API Key {excellent?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}</label><div className="relative"><KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" /><input type="password" value={apiKey} onChange={(e) => setAPIKey(e.target.value)} placeholder={excellent?.api_key_configured ? "Kosongkan untuk mempertahankan API key" : `Masukkan API key ${selected.name}`} className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" /></div></div>
                <div><label className="block text-slate-300 font-medium mb-1">Webhook Secret {excellent?.secret_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}</label><div className="relative"><ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" /><input type="password" value={excellentSecret} onChange={(e) => setExcellentSecret(e.target.value)} placeholder={excellent?.secret_configured ? "Kosongkan untuk mempertahankan secret" : "Masukkan webhook secret"} className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" /></div></div>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" /><span>Aktifkan {selected.name}</span></label>
                <div className="flex justify-end pt-2"><button onClick={saveExcellentStore} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"><Save className="h-4 w-4" /> {saving ? "Menyimpan..." : `Simpan ${selected.name}`}</button></div>
              </div>
            )}

            {/* VEXAGAME MODAL CONTENT */}
            {selected.code.toUpperCase() === "VEXAGAME" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL Vexagame</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://api.vexaagen.com/v2"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    API Key Vexagame{" "}
                    {vexagame?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={apiKey} onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={vexagame?.api_key_configured ? "Kosongkan untuk mempertahankan API key saat ini" : "Masukkan API key Vexagame"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    PIN Transaksi{" "}
                    {vexagame?.pin_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={vexagamePin} onChange={(e) => setVexagamePin(e.target.value)}
                      placeholder={vexagame?.pin_configured ? "Kosongkan untuk mempertahankan PIN saat ini" : "PIN akun Vexagame untuk membayar order"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                  <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Webhook Secret (Callback Token){" "}
                    {vexagame?.webhook_secret_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={vexagameWebhookSecret} onChange={(e) => setVexagameWebhookSecret(e.target.value)}
                      placeholder={vexagame?.webhook_secret_configured ? "Kosongkan untuk mempertahankan secret saat ini" : "Kosongkan jika sama dengan API key"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan Vexagame</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveVexagame} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Vexagame"}
                  </button>
                </div>
              </div>
            )}

            {/* ASMARKET MODAL CONTENT */}
            {keyProviderCodes.includes(selected.code.toUpperCase()) && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100"
                  />
                </div>

                <div>
                 <label className="block text-slate-300 font-medium mb-1">Base URL {selected.name}</label>
                  <input
                    type="url"
                    value={baseURL}
                    onChange={(e) => setBaseURL(e.target.value)}
                    readOnly={["josjisdiffa", "isyanastore"].includes(selected.code.toLowerCase())}
                    placeholder={
                      {
                        JOSJISDIFFA: "https://josjistopup.com/api/v2",
                        BOSTGAME: "https://api.bostgame.com",
                        EXCELLSTORE: "https://excellstore.id/api",
                        ASMARKET: "https://api.asmarket.id",
                      }[selected.code.toUpperCase()] ?? ""
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    {selected.code.toLowerCase() === "isyanastore" ? "Merchant ID" : "API Key"} {selected.name}{" "}
                    {asmarket?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={
                        asmarket?.api_key_configured
                          ? "Kosongkan untuk mempertahankan nilai saat ini"
                          : selected.code.toLowerCase() === "isyanastore" ? "Masukkan Merchant ID" : `Masukkan API key ${selected.name}`
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100"
                    />
                  </div>
                </div>
                {selected.code.toLowerCase() === "isyanastore" && (
                  <div>
                    <label htmlFor="isyana-secret" className="block text-slate-300 font-medium mb-1">
                      Secret Key {asmarket?.secret_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                    </label>
                    <input id="isyana-secret" type="password" autoComplete="new-password"
                      value={isyanaSecret} onChange={(e) => setIsyanaSecret(e.target.value)}
                      placeholder={asmarket?.secret_configured ? "Kosongkan untuk mempertahankan Secret Key" : "Masukkan Secret Key"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                    />
                  </div>
                )}
                {["isyanastore", "nekomon"].includes(selected.code.toLowerCase()) && (
                  <div className="space-y-1 text-[11px] text-slate-400">
                    {selected.code.toLowerCase() === "isyanastore"
                      ? "Daftarkan URL callback ini di dashboard IsyanaStore."
                      : "Nekomon menerima URL callback saat order dikirim."}
                    {asmarket?.callback_url
                      ? <code className="block break-all text-indigo-300">{asmarket.callback_url}</code>
                      : <p className="text-amber-400">Pastikan PUBLIC_API_URL di backend sudah diatur untuk callback.</p>}
                  </div>
                )}
                {selected.code.toLowerCase() === "josjisdiffa" && (
                  <p className="text-[11px] text-slate-400">
                    Daftarkan URL callback ini di Josjis Topup. Verifikasi menggunakan API key di atas.
                    <code className="block break-all">{asmarket?.callback_url || "/api/callback/provider/josjisdiffa"}</code>
                  </p>
                )}
                {selected.code.toUpperCase() === "BOSTGAME" && (
                  <p className="text-[11px] text-slate-500">
                    Signature callback BostGame (X-Signature) divalidasi memakai API key di atas, jadi tidak perlu webhook secret terpisah.
                  </p>
                )}

                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Aktifkan {selected.name}</span>
                </label>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={saveASMarket}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : `Simpan ${selected.name}`}
                  </button>
                </div>
              </div>
            )}

            {/* FFZSTORE MODAL CONTENT */}
            {selected.code.toUpperCase() === "FFZSTORE" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL FFZStore</label>
                  <input
                    type="url"
                    value={baseURL}
                    onChange={(e) => setBaseURL(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    API Key FFZStore{" "}
                    {ffz?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={
                        ffz?.api_key_configured
                          ? "Kosongkan untuk mempertahankan API key saat ini"
                          : "Masukkan API key FFZStore"
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Aktifkan FFZStore</span>
                </label>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={saveFFZ}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan FFZStore"}
                  </button>
                </div>
              </div>
            )}

            {/* ONOYSTORE MODAL CONTENT */}
            {selected.code.toUpperCase() === "ONOYSTORE" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL Onoystore</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://api.onoystore.id/v1/public"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    API Key Onoystore{" "}
                    {onoystore?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={apiKey} onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={onoystore?.api_key_configured ? "Kosongkan untuk mempertahankan API key saat ini" : "Masukkan API key Onoystore"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Signature callback Onoystore (X-Signature) divalidasi memakai API key di atas, jadi tidak perlu webhook secret terpisah.
                </p>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan Onoystore</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveOnoystore} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Onoystore"}
                  </button>
                </div>
              </div>
            )}

            {/* TOPUPKUY MODAL CONTENT */}
            {selected.code.toUpperCase() === "TOPUPKUY" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL TopupKuy</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://api.topupkuy.id/v1"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    API Key TopupKuy{" "}
                    {topupkuy?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={apiKey} onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={topupkuy?.api_key_configured ? "Kosongkan untuk mempertahankan API key saat ini" : "Masukkan API key TopupKuy"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Signature callback TopupKuy (X-Signature) divalidasi memakai API key di atas, jadi tidak perlu webhook secret terpisah.
                </p>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan TopupKuy</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveTopupKuy} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan TopupKuy"}
                  </button>
                </div>
              </div>
            )}

            {/* SIPAS & OtomaX */}
            {(selected.code.toUpperCase() === "SIPASTK" || isOtomaX(selected.code)) && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL {isOtomaX(selected.code) ? "OtomaX" : "SIPAS"}</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder={isOtomaX(selected.code) ? "http://103.150.195.148:6767" : "https://h2h.kioson.my.id"}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                  
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Member ID</label>
                  <input value={memberId} onChange={(e) => setMemberId(e.target.value)}
                    placeholder="ID Member Mitra"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Password H2H{" "}
                    {memberSettings?.password_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={memberPassword} onChange={(e) => setMemberPassword(e.target.value)}
                      placeholder={memberSettings?.password_configured ? "Kosongkan untuk mempertahankan password saat ini" : "Masukkan Password H2H"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    PIN Trx{" "}
                    {memberSettings?.pin_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={memberPin} onChange={(e) => setMemberPin(e.target.value)}
                      placeholder={memberSettings?.pin_configured ? "Kosongkan untuk mempertahankan PIN saat ini" : "Masukkan PIN Trx"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan {selected.name}</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveMemberSettings} disabled={saving || !memberSettings}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : `Simpan ${selected.name}`}
                  </button>
                </div>
              </div>
            )}

                        {/* IDV MODAL CONTENT */}
            {selected.code.toUpperCase() === "IDV" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL IDV</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://... (URL dari Nuon, tanpa /idv)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Partner ID</label>
                  <input value={idvPartnerId} onChange={(e) => setIdvPartnerId(e.target.value)}
                    inputMode="numeric" placeholder="Contoh: 99999"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Secret Token{" "}
                    {idv?.secret_token_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={idvSecretToken} onChange={(e) => setIdvSecretToken(e.target.value)}
                      placeholder={idv?.secret_token_configured ? "Kosongkan untuk mempertahankan Secret Token saat ini" : "Secret token dari Nuon"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">IDV User ID (akun reseller)</label>
                  <input value={idvUserId} onChange={(e) => setIdvUserId(e.target.value)}
                    placeholder="Akun IDV yang saldo Ucoin-nya dipakai belanja"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <p className="text-[11px] text-slate-500">
                  IDV tidak menyediakan callback. Status transaksi dipantau lewat cek status/reconciler.
                  Pastikan IP server sudah di-whitelist di Nuon, dan kode produk nominal berformat{" "}
                  <code className="font-mono text-indigo-400">product:item</code> (contoh{" "}
                  <code className="font-mono text-indigo-400">free_fire:freefire_5</code>).
                </p>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan IDV</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveIDV} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan IDV"}
                  </button>
                </div>
              </div>
            )}

            {/* VOCA MODAL CONTENT */}
            {["VOCA", "VOCAGAME"].includes(selected.code.toUpperCase()) && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL Voca</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://api-bisnis.vocagame.com/v1/core"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Merchant ID</label>
                  <input value={vocaMerchantId} onChange={(e) => setVocaMerchantId(e.target.value)}
                    placeholder="xxxx-xxx-xx-xxx-xxxxxx"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Secret Key{" "}
                    {voca?.secret_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={vocaSecretKey} onChange={(e) => setVocaSecretKey(e.target.value)}
                      placeholder={voca?.secret_key_configured ? "Kosongkan untuk mempertahankan Secret Key" : "Masukkan Secret Key"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Callback Key{" "}
                    {voca?.callback_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={vocaCallbackKey} onChange={(e) => setVocaCallbackKey(e.target.value)}
                      placeholder={voca?.callback_key_configured ? "Kosongkan untuk mempertahankan Callback Key" : "Dari dashboard Voca (header X-Callback-Key)"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan Voca</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveVoca} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Voca"}
                  </button>
                </div>
              </div>
            )}

            {/* DENSTRIX MODAL CONTENT */}
            {selected.code.toUpperCase() === "DENSTRIX" && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Base URL Denstrix</label>
                  <input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)}
                    placeholder="https://... (tanpa /v1, ditambahkan otomatis)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Username</label>
                  <input value={denstrixUsername} onChange={(e) => setDenstrixUsername(e.target.value)}
                    placeholder="Username akun Denstrix"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100" />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    API Key Denstrix{" "}
                    {denstrix?.api_key_configured && <span className="text-emerald-400">(sudah tersimpan)</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input type="password" value={apiKey} onChange={(e) => setAPIKey(e.target.value)}
                      placeholder={denstrix?.api_key_configured ? "Kosongkan untuk mempertahankan API key saat ini" : "Masukkan API key Denstrix"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 font-mono text-slate-100" />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Pastikan IP server sudah didaftarkan di Denstrix (RC 45 = IP tidak dikenal). Callback masuk ke{" "}
                  <code className="font-mono text-indigo-400">/api/callback/provider/denstrix</code> dan statusnya
                  diverifikasi ulang ke Denstrix, jadi tidak perlu webhook secret.
                </p>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded text-indigo-600" />
                  <span>Aktifkan Denstrix</span>
                </label>
                <div className="flex justify-end pt-2">
                  <button onClick={saveDenstrix} disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition">
                    <Save className="h-4 w-4" />
                    {saving ? "Menyimpan..." : "Simpan Denstrix"}
                  </button>
                </div>
              </div>
            )}

            {/* OTHER / CUSTOM PROVIDER FALLBACK */}
            {selected.code.toUpperCase() !== "DIGIFLAZZ" &&
              selected.code.toUpperCase() !== "KIOSGAMER" &&
              selected.code.toUpperCase() !== "FFZSTORE" &&
              selected.code.toUpperCase() !== "EXCELLENT" && 
              selected.code.toUpperCase() !== "MUMTAZSHOP" &&
              !keyProviderCodes.includes(selected.code.toUpperCase()) &&
              selected.code.toUpperCase() !== "ONOYSTORE" &&
              selected.code.toUpperCase() !== "TOPUPKUY" &&
              selected.code.toUpperCase() !== "VOCA" &&
              selected.code.toUpperCase() !== "VOCAGAME" &&
              selected.code.toUpperCase() !== "VEXAGAME" &&
              selected.code.toUpperCase() !== "SIPAS" &&
              selected.code.toUpperCase() !== "SIPASTK" &&
              !isOtomaX(selected.code) &&
              selected.code.toUpperCase() !== "IDV" &&
              selected.code.toUpperCase() !== "DENSTRIX" && (   
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">Nama Provider</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-medium mb-1">Base URL</label>
                    <input
                      type="url"
                      value={baseURL}
                      onChange={(e) => setBaseURL(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-slate-100"
                    />
                  </div>

                  <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="rounded text-indigo-600"
                    />
                    <span>Aktifkan Provider</span>
                  </label>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={async () => {
                        setSaving(true);
                        setNotice("");
                        try {
                          await api.put(`/admin/providers/${selected.id}`, {
                            name,
                            base_url: baseURL,
                            is_active: isActive,
                          });
                          await mutate();
                          setNotice("Konfigurasi provider tersimpan.");
                        } catch (err: any) {
                          setNotice(err.response?.data?.message || "Gagal menyimpan.");
                        } finally {
                          setSaving(false);
                        }
                      }}
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60 transition"
                    >
                      <Save className="h-4 w-4" />
                      {saving ? "Menyimpan..." : "Simpan Perubahan"}
                    </button>
                  </div>
                </div>
              )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
