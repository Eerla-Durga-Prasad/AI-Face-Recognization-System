"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  UserPlus,
  ScanFace,
  FileText,
  BarChart3,
  Building2,
  Settings,
  HelpCircle,
  LogOut,
  Menu,
  X,
  UserCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Home,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { Avatar, Badge } from "@/components/ui";
import { BrandLogo } from "@/components/BrandLogo";
import NotificationBell from "@/components/NotificationBell";
import type { UserRole } from "@/types";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Attendance", href: "/attendance", icon: CalendarCheck },
  {
    name: "Students",
    href: "/students",
    icon: Users,
    roles: ["admin", "teacher"],
  },
  {
    name: "Register Students",
    href: "/students/register",
    icon: UserPlus,
    roles: ["admin", "teacher"],
  },
  {
    name: "Live Face Scanner",
    href: "/face-recognition",
    icon: ScanFace,
    roles: ["admin", "teacher"],
  },
  { name: "Reports", href: "/reports", icon: FileText },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
  {
    name: "Departments",
    href: "/departments",
    icon: Building2,
    roles: ["admin", "teacher"],
  },
  { name: "Settings", href: "/settings", icon: Settings },
  { name: "Help", href: "/help", icon: HelpCircle },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const userMenuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loading, signOut } = useAuth();

  const role: UserRole = (profile?.role as UserRole) || "student";

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role)),
    [role]
  );

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setUserMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut();
    } finally {
      router.replace("/login");
    }
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;

    const matchedNav = visibleNavItems.find((item) =>
      item.name.toLowerCase().includes(q)
    );
    if (matchedNav) {
      router.push(matchedNav.href);
      setSearchQuery("");
      return;
    }

    if (role !== "student") {
      router.push(`/students?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      router.push(`/attendance?q=${encodeURIComponent(searchQuery.trim())}`);
    }
    setSearchQuery("");
  };

  if (loading || !user) {
    return null;
  }

  const displayName = profile?.full_name || user.email?.split("@")[0] || "User";

  const isNavActive = (href: string) => {
    if (href === "/students") {
      return pathname === "/students";
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  return (
    <div className="min-h-screen bg-navy-950 text-[#F8FAFC] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar (Desktop fixed collapsible + Mobile slide-over drawer) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col bg-navy-900 border-r border-slate-800/80 transition-all duration-300",
          collapsed ? "lg:w-19" : "lg:w-64",
          "w-64",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* Sidebar Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
          {!collapsed ? (
            <BrandLogo href="/dashboard" size="sm" />
          ) : (
            <Link
              href="/dashboard"
              className="mx-auto w-9 h-9 rounded-xl bg-linear-to-br from-primary-600 to-purple-500 flex items-center justify-center shadow-lg shadow-blue-600/20"
              aria-label="FaceTrack AI Dashboard"
            >
              <ScanFace className="h-5 w-5 text-white" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Dashboard navigation">
          {visibleNavItems.map((item) => {
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.name : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150",
                  active
                    ? "bg-linear-to-r from-primary-600/20 via-[#6366F1]/15 to-violet-500/15 text-white border border-cyan-500/30 shadow-sm"
                    : "text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/5 border border-transparent",
                  collapsed && "lg:justify-center lg:px-2"
                )}
              >
                <item.icon
                  className={cn(
                    "h-5 w-5 shrink-0",
                    active ? "text-cyan-400" : "text-slate-400"
                  )}
                />
                <span className={cn("truncate", collapsed && "lg:hidden")}>
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Logout & Collapse Controls */}
        <div className="p-3 border-t border-slate-800/80 space-y-1.5">
          <button
            type="button"
            onClick={handleSignOut}
            title={collapsed ? "Logout" : undefined}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer",
              collapsed && "lg:justify-center lg:px-2"
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            <span className={cn(collapsed && "lg:hidden")}>Logout</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="hidden lg:flex w-full items-center justify-center gap-2 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={cn(
          "flex-1 min-w-0 flex flex-col transition-all duration-300",
          collapsed ? "lg:pl-19" : "lg:pl-64"
        )}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-navy-950/85 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-xl text-slate-300 hover:text-white hover:bg-white/6 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleQuickSearch} className="hidden sm:block w-64 md:w-80">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to page or search student..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-navy-900 border border-slate-800 text-xs sm:text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                />
              </div>
            </form>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Badge
              variant={
                role === "admin"
                  ? "violet"
                  : role === "teacher"
                  ? "info"
                  : "success"
              }
              className="capitalize hidden sm:inline-flex"
            >
              {role}
            </Badge>

            <Link
              href="/"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-navy-900 border border-slate-800 text-xs text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
            >
              <Home className="h-3.5 w-3.5" />
              Site
            </Link>

            <NotificationBell />

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 p-1.5 pr-2.5 rounded-xl hover:bg-white/6 transition-colors cursor-pointer"
                aria-label="User menu"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <Avatar src={profile?.avatar_url} name={displayName} size="sm" />
                <span className="hidden md:block text-sm font-medium text-slate-200 max-w-30 truncate">
                  {displayName}
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400 hidden md:block" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-navy-800 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="p-3.5 border-b border-slate-800">
                    <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                      {displayName}
                    </p>
                    <p className="text-xs text-[#94A3B8] truncate">{profile?.email}</p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <Link
                      href="/profile"
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-300 hover:text-white hover:bg-white/6"
                    >
                      <UserCircle className="h-4 w-4" />
                      My Profile
                    </Link>
                    <Link
                      href="/settings"
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-300 hover:text-white hover:bg-white/6"
                    >
                      <Settings className="h-4 w-4" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
