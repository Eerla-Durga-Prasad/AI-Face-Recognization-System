import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070B18] p-4">
      <div className="glass-card rounded-2xl p-8 text-center max-w-md w-full">
        <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center mx-auto mb-5">
          <Compass className="h-8 w-8 text-cyan-400" />
        </div>
        <div className="text-6xl font-extrabold gradient-text mb-2">404</div>
        <h1 className="text-2xl font-bold text-[#F8FAFC] mb-2">Page Not Found</h1>
        <p className="text-sm text-[#94A3B8] mb-6">
          The route you requested does not exist or has been relocated.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#182440] text-slate-200 border border-slate-700 text-sm font-medium hover:bg-slate-800 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            Landing Page
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#8B5CF6] text-white text-sm font-medium hover:brightness-110 transition-all"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
