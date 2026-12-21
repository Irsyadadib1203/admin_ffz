"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import NextImage from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Gamepad2,
  Tags,
  Zap,
  Flame,
  ShieldCheck,
  Receipt,
  Users,
  Settings,
  LogOut,
  BookOpen,
  X,
  ShieldAlert,
  CircleDollarSign,
  Scale,
  Coins,
  ChevronDown,
  ChevronRight,
  Layers,
  Ticket,
  Send,
  Activity,
} from "lucide-react";
import { clearAuthSession, getStoredUser } from "@/lib/auth";
import { useMyPermissions } from "@/lib/permissions";

interface SubNavItem {
  name: string;
  href: string;
  resource: string;
}

interface NavItem {
  name: string;
  href?: string;
  icon: any;
  resource: string;
  children?: SubNavItem[];
}

const allNavItems: NavItem[] = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard, resource: "dashboard" },
  { name: "Monitoring Server", href: "/server", icon: Activity, resource: "server_monitor" },
  { name: "Keuangan", href: "/keuangan", icon: CircleDollarSign, resource: "finance" },
  { name: "Transactions", href: "/transactions", icon: Receipt, resource: "transactions" },
  { name: "Games Catalog", href: "/games", icon: Gamepad2, resource: "games" },
  { name: "Nominals & Prices", href: "/nominals", icon: Tags, resource: "nominals" },
  { name: "Perbandingan Harga", href: "/price-compare", icon: Scale, resource: "nominals" },
  { name: "Provider", href: "/providers", icon: Zap, resource: "settings" },
  { name: "Order Manual", href: "/manual-order", icon: Send, resource: "manual_orders" },
  {
    name: "Provider Center",
    icon: Layers,
    resource: "settings",
    children: [
      { name: "Kiosgamer Center", href:"/kiosgamer", resource: "kiosgamer" },
      { name: "Voca Center", href: "/voca", resource: "settings" },
      { name: "TopupKuy Center", href: "/topupkuy", resource: "settings" },
    ],
  },
  {
    name: "Redeem Center",
    icon: Ticket,
    resource: "settings",
    children: [
      { name: "IDV Redeem", href: "/redeem-center/idv", resource: "settings" },
      { name: "Deposit Provider", href: "/redeem-center/provider-deposit", resource: "provider_deposit_view" },
    ],
  },
  { name: "Mata Uang & Kurs", href: "/currencies", icon: Coins, resource: "settings" },
  { name: "IP Whitelist & Security", href: "/ip-whitelist", icon: ShieldCheck, resource: "ip_whitelist" },
  { name: "Users & Resellers", href: "/users", icon: Users, resource: "users" },
  { name: "Hak Akses & Role", href: "/roles", icon: ShieldAlert, resource: "roles" },
  { name: "API Docs (H2H)", href: "/docs", icon: BookOpen, resource: "docs" },
  { name: "Logs & Settings", href: "/settings", icon: Settings, resource: "settings" },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const currentUser = getStoredUser();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const open: Record<string, boolean> = {};
    for (const item of allNavItems) {
      if (item.children?.some((c) => pathname.startsWith(c.href))) {
        open[item.name] = true;
      }
    }
    if (Object.keys(open).length > 0) {
      setExpanded((prev) => ({ ...prev, ...open }));
    }
  }, [pathname]);

  const { role: serverRole, permissions, isSuperAdmin } = useMyPermissions(
    Boolean(currentUser) && pathname !== "/login"
  );

  // Hide sidebar on login page
  if (pathname === "/login") return null;

  // Filter accessible navigation items using server-verified role & permissions
  const accessibleItems = allNavItems.filter((item) => {
    if (item.children) {
      if (isSuperAdmin) return true;
      return (
        item.children.some((child) => permissions?.includes(child.resource)) ||
        Boolean(permissions?.includes(item.resource))
      );
    }
    // Roles management is strictly for superadmin
    if (item.resource === "roles") {
      return isSuperAdmin;
    }
    // Superadmin has access to everything
    if (isSuperAdmin) {
      return true;
    }
    // If permission data is still loading, allow dashboard and finance as safe fallback
    if (!permissions) {
      return item.resource === "dashboard" || item.resource === "finance";
    }
    if (item.resource === "finance") {
      return (
        permissions.includes("finance") ||
        permissions.includes("dashboard") ||
        permissions.includes("transactions")
      );
    }
    return permissions.includes(item.resource);
  });

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`bg-slate-900 border-r border-slate-800 flex flex-col h-screen fixed left-0 top-0 z-50 transition-all duration-300 ease-in-out ${
          isOpen
            ? "w-64 translate-x-0 shadow-2xl shadow-black/80 md:shadow-none"
            : "w-64 -translate-x-full md:w-20 md:translate-x-0"
        }`}
      >
        {/* Brand header */}
        <div
          className={`h-16 flex items-center border-b border-slate-800 ${
            isOpen ? "justify-between px-6" : "justify-center px-3"
          }`}
        >
          {isOpen ? (
            <>
              <div className="flex items-center gap-3">
                <NextImage
                  src="/logo.png"
                  alt="IRXPlay Logo"
                  width={34}
                  height={34}
                  className="object-contain"
                  priority
                />
                <div>
                  <h1 className="font-bold text-sm text-white leading-none">IRXPlay Admin</h1>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[10px] text-indigo-400 font-medium">Golang Engine</span>
                    {(serverRole || currentUser?.role) && (
                      <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-slate-800 text-slate-300 border border-slate-700">
                        {serverRole || currentUser?.role}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Close button */}
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Tutup sidebar"
                aria-label="Tutup sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          ) : (
            <Link
              href="/"
              title="IRXPlay Admin"
              aria-label="IRXPlay Admin"
              className="flex items-center justify-center p-1.5 rounded-xl hover:bg-slate-800/60 transition-colors"
            >
              <NextImage
                src="/logo.png"
                alt="IRXPlay Logo"
                width={34}
                height={34}
                className="object-contain"
                priority
              />
            </Link>
          )}
        </div>

        {/* Navigation Links */}
        <nav className={`flex-1 py-4 space-y-1 overflow-y-auto custom-scrollbar ${isOpen ? "px-3" : "px-2"}`}>
          {accessibleItems.map((item) => {
            if (item.children) {
              const isParentActive = item.children.some((c) => pathname.startsWith(c.href));
              const Icon = item.icon;
              const topChild =
                (isSuperAdmin
                  ? item.children[0]
                  : item.children.find((child) => permissions?.includes(child.resource)) ??
                    item.children[0]) || item.children[0];

              if (!isOpen) {
                return (
                  <Link
                    key={item.name}
                    href={topChild.href}
                    title={`${item.name} → ${topChild.name}`}
                    aria-label={item.name}
                    className={`w-11 h-11 mx-auto flex items-center justify-center rounded-xl transition-all ${
                      isParentActive
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${isParentActive ? "text-white" : "text-slate-400"}`} />
                  </Link>
                );
              }

              return (
                <div key={item.name} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [item.name]: !prev[item.name] }))}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                      isParentActive
                        ? "text-white bg-slate-800/80"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isParentActive ? "text-amber-400" : "text-slate-400"}`} />
                      <span>{item.name}</span>
                    </div>
                    {expanded[item.name] ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 transition-transform" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 transition-transform" />
                    )}
                  </button>

                  {expanded[item.name] && (
                    <div className="pl-6 pr-1 space-y-1 py-1 border-l border-slate-800 ml-4">
                      {item.children
                        .filter(
                          (child) =>
                            isSuperAdmin ||
                            !permissions ||
                            permissions.includes(child.resource)
                        )
                        .map((child) => {
                        const isChildActive = pathname === child.href;
                        return (
                          <Link
                            key={child.name}
                            href={child.href}
                            onClick={() => {
                              if (typeof window !== "undefined" && window.innerWidth < 768) {
                                onClose?.();
                              }
                            }}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                              isChildActive
                                ? "bg-indigo-600 text-white font-semibold shadow-sm shadow-indigo-600/30"
                                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isChildActive ? "bg-white" : "bg-slate-500"
                              }`}
                            />
                            <span>{child.name}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            const isActive = pathname === item.href;
            const Icon = item.icon;
            const isRoleItem = item.resource === "roles";

            if (!isOpen) {
              return (
                <Link
                  key={item.name}
                  href={item.href!}
                  title={item.name}
                  aria-label={item.name}
                  className={`w-11 h-11 mx-auto flex items-center justify-center rounded-xl transition-all ${
                    isActive
                      ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                      : isRoleItem
                      ? "text-indigo-400 hover:text-indigo-300 hover:bg-indigo-950/40"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${
                      isActive
                        ? "text-white"
                        : isRoleItem
                        ? "text-indigo-400"
                        : "text-slate-400"
                    }`}
                  />
                </Link>
              );
            }

            return (
              <Link
                key={item.name}
                href={item.href!}
                onClick={() => {
                  if (typeof window !== "undefined" && window.innerWidth < 768) {
                    onClose?.();
                  }
                }}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive
                    ? isRoleItem
                      ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                      : "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                    : isRoleItem
                    ? "text-indigo-400 hover:text-indigo-300 hover:bg-indigo-950/40"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${
                    isActive
                      ? "text-white"
                      : isRoleItem
                      ? "text-indigo-400"
                      : "text-slate-400"
                  }`}
                />
                <span className="flex-1">{item.name}</span>
                {isRoleItem && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300">
                    Super
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer / Logout */}
        <div className={`border-t border-slate-800 ${isOpen ? "p-4" : "p-2"}`}>
          <button
            onClick={clearAuthSession}
            title={!isOpen ? "Log Out" : undefined}
            aria-label="Log Out"
            className={`flex items-center rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors ${
              isOpen ? "w-full gap-3 px-3 py-2.5" : "w-11 h-11 mx-auto justify-center"
            }`}
          >
            <LogOut className={isOpen ? "w-4 h-4" : "w-5 h-5"} />
            {isOpen && <span>Log Out</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
