import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { FileText, ArrowLeft } from "lucide-react";

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-[#070B18] text-[#F8FAFC]">
      <header className="border-b border-slate-800/80 bg-[#070B18]/90 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div>
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-medium mb-4">
            <FileText className="h-3.5 w-3.5" />
            Terms of Use
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold">Terms of Service</h1>
          <p className="text-sm text-[#94A3B8] mt-2">
            Institutional usage terms for FaceTrack AI attendance management.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 space-y-4 text-sm text-[#94A3B8] leading-relaxed">
          <p>
            <strong className="text-white">1. Authorized Institutional Use:</strong> FaceTrack AI is
            provided for classroom and institutional attendance workflows. Only authorized
            administrators and faculty may operate live face recognition sessions or modify records.
          </p>
          <p>
            <strong className="text-white">2. Recognition Assistance & Manual Review:</strong> Automated
            facial matching assists faculty by comparing captured descriptors against enrolled student
            templates within configured distance thresholds. Automated matches do not guarantee
            absolute identity certainty; faculty and administrators retain authority to review and
            correct any attendance entry.
          </p>
          <p>
            <strong className="text-white">3. Account Responsibilities:</strong> Users must protect
            their login credentials and report unauthorized access immediately to their institution
            administrator.
          </p>
        </div>
      </main>
    </div>
  );
}
