"use client";

import Link from "next/link";
import { Card, Badge, Button } from "@/components/ui";
import {
  HelpCircle,
  ScanFace,
  UserPlus,
  Camera,
  ShieldCheck,
  FileSpreadsheet,
  Database,
} from "lucide-react";

export default function HelpPage() {
  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
          <HelpCircle className="h-7 w-7 text-cyan-400" />
          Help & Operational Guide
        </h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Setup guidance, camera troubleshooting, face recognition tips, and role permissions
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center gap-2.5 text-cyan-400 font-semibold">
            <UserPlus className="h-5 w-5" />
            <h2>1. Enrolling Students & Face Samples</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
            Navigate to <strong className="text-white">Register Students</strong>, complete the
            academic fields, confirm biometric consent, and capture 1–3 front-facing camera frames
            (or upload a clear portrait image). The browser extracts 128-d face descriptors and
            averages them securely before saving to Supabase.
          </p>
          <Link href="/students/register" className="inline-block">
            <Button size="sm" variant="secondary">
              Go to Register Students
            </Button>
          </Link>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2.5 text-violet-400 font-semibold">
            <ScanFace className="h-5 w-5" />
            <h2>2. Running the Live Face Scanner</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
            Open <strong className="text-white">Live Face Scanner</strong>, select or start a
            session, enable your webcam, and press Start Scanner. If a single face matches an
            enrolled student below the distance threshold (default 0.52), attendance is logged
            once per session. Duplicate marks are prevented by the database.
          </p>
          <Link href="/face-recognition" className="inline-block">
            <Button size="sm" variant="secondary">
              Open Live Scanner
            </Button>
          </Link>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2.5 text-amber-400 font-semibold">
            <Camera className="h-5 w-5" />
            <h2>3. Camera & Lighting Troubleshooting</h2>
          </div>
          <ul className="text-xs sm:text-sm text-[#94A3B8] space-y-1.5 list-disc list-inside">
            <li>Camera requires HTTPS (like Vercel) or localhost in modern browsers.</li>
            <li>If permission was denied, click the lock/camera icon in the browser URL bar.</li>
            <li>Close other apps (Zoom, Meet, Teams) if the camera reports &quot;already in use&quot;.</li>
            <li>Ensure balanced front lighting and keep only one person in frame during capture.</li>
          </ul>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2.5 text-emerald-400 font-semibold">
            <FileSpreadsheet className="h-5 w-5" />
            <h2>4. Reports & Manual Corrections</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
            Faculty and Administrators can review or correct any attendance entry directly inside{" "}
            <strong className="text-white">Attendance</strong>, and export Daily, Weekly,
            Monthly, Department, or Individual Student reports to PDF, Excel (.xlsx), or CSV under{" "}
            <strong className="text-white">Reports</strong>.
          </p>
        </Card>
      </div>

      <Card className="space-y-4">
        <div className="flex items-center gap-2.5 text-blue-400 font-semibold">
          <ShieldCheck className="h-5 w-5" />
          <h2>Role-Based Access Matrix</h2>
        </div>
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 space-y-2">
            <Badge variant="violet">Admin</Badge>
            <p className="text-slate-300 leading-relaxed">
              Full access: manage students, enroll faces, mark/correct/delete attendance, manage
              departments, configure thresholds, and assign user roles.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 space-y-2">
            <Badge variant="info">Teacher</Badge>
            <p className="text-slate-300 leading-relaxed">
              Manage student rosters, run live face scanner, start attendance sessions, mark/correct
              attendance, view analytics, and export reports.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 space-y-2">
            <Badge variant="success">Student</Badge>
            <p className="text-slate-300 leading-relaxed">
              View personal dashboard, attendance percentage, session history, personal reports, and
              profile settings only.
            </p>
          </div>
        </div>
      </Card>

      <Card className="space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Database className="h-4 w-4 text-cyan-400" />
          Database Migration Note
        </div>
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          To enable standalone student metadata fields (name, email, registration number without
          pre-creating an auth login) and dedicated <code className="text-cyan-300">attendance_sessions</code>{" "}
          tracking, execute <code className="text-cyan-300">supabase/migrations/001_enhancements.sql</code>{" "}
          in your Supabase SQL Editor.
        </p>
      </Card>
    </div>
  );
}
