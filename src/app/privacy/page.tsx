import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { ShieldCheck, Lock, Trash2, ArrowLeft } from "lucide-react";

export default function PrivacyPolicyPage() {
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

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 text-xs font-medium mb-4">
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacy & Biometric Governance
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold">Privacy Policy</h1>
          <p className="text-sm text-[#94A3B8] mt-2">
            How FaceTrack AI handles student records, facial descriptors, and access control.
          </p>
        </div>

        <div className="grid gap-6">
          <section className="glass-card rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-cyan-400 font-semibold">
              <Lock className="h-5 w-5" />
              <h2>Biometric Data Collection & Processing</h2>
            </div>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              FaceTrack AI extracts 128-dimensional numerical face descriptors locally in the
              authorized browser using TensorFlow.js and face-api.js. Facial enrollment requires
              explicit consent confirmation before descriptors are persisted to Supabase. Raw camera
              video streams are never uploaded or broadcast.
            </p>
          </section>

          <section className="glass-card rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-violet-400 font-semibold">
              <ShieldCheck className="h-5 w-5" />
              <h2>Access Restrictions & Row-Level Security</h2>
            </div>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Biometric descriptors and student records are protected by Supabase Row-Level Security
              (RLS) and server-side role verification. Public users cannot read student rosters or
              descriptors. Students can view only their own profile and attendance records.
            </p>
          </section>

          <section className="glass-card rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-emerald-400 font-semibold">
              <Trash2 className="h-5 w-5" />
              <h2>Retention & Deletion Policy</h2>
            </div>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Administrators and teachers can purge a student&apos;s stored facial descriptors while
              preserving historical attendance logs, or administrators can permanently remove the
              student record and associated cascaded data when required by institutional retention rules.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
