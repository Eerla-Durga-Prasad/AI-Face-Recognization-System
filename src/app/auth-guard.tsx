"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePathname, useRouter } from "next/navigation";

const PUBLIC_EXACT_ROUTES = ["/"];
const PUBLIC_PREFIX_ROUTES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/scanner",
  "/privacy",
  "/terms",
];
const AUTH_GUEST_ONLY_ROUTES = ["/login", "/register", "/forgot-password"];
const STAFF_ONLY_ROUTES = ["/students", "/face-recognition", "/departments"];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_ROUTES.includes(pathname)) return true;
  return PUBLIC_PREFIX_ROUTES.some((route) => pathname.startsWith(route));
}

export default function AuthGuard({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loading) setReady(true);
  }, [loading]);

  useEffect(() => {
    if (!ready) return;

    const publicRoute = isPublicPath(pathname);

    if (!user) {
      if (!publicRoute) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      }
      return;
    }

    if (AUTH_GUEST_ONLY_ROUTES.some((route) => pathname.startsWith(route))) {
      router.replace("/dashboard");
      return;
    }

    if (
      profile?.role === "student" &&
      STAFF_ONLY_ROUTES.some((route) => pathname.startsWith(route))
    ) {
      router.replace("/dashboard");
    }
  }, [user, profile?.role, ready, router, pathname]);

  if (!ready || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-950">
        <div className="flex flex-col items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-linear-to-br from-blue-600 via-violet-600 to-purple-600 p-0.5 shadow-lg shadow-blue-500/20">
            <div className="w-full h-full rounded-[14px] bg-navy-950 flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            </div>
          </div>
          <span className="text-sm text-slate-400 font-medium tracking-wide">
            Initializing FaceTrack AI...
          </span>
        </div>
      </div>
    );
  }

  if (!user && !isPublicPath(pathname)) {
    return null;
  }

  if (
    user &&
    profile?.role === "student" &&
    STAFF_ONLY_ROUTES.some((route) => pathname.startsWith(route))
  ) {
    return null;
  }

  return <>{children}</>;
}
