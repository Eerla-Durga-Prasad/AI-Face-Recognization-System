"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Camera,
  ShieldCheck,
  CalendarCheck,
  BarChart3,
  FileSpreadsheet,
  Users,
  ArrowRight,
  Menu,
  X,
  ScanFace,
  CheckCircle2,
  Building2,
  Cpu,
  Lock,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

interface PublicStats {
  studentsCount: number;
  enrolledFacesCount: number;
  departmentsCount: number;
  attendanceCount: number;
  sessionsCount: number;
}

const NAV_ITEMS = [
  { id: "features", label: "Features" },
  { id: "how-it-works", label: "How It Works" },
  { id: "about", label: "About" },
];

const FEATURES = [
  {
    icon: Camera,
    title: "Real-time Face Recognition",
    description:
      "Detects and matches enrolled student faces in-browser using TensorFlow.js and face-api.js with configurable distance thresholds.",
    accent: "from-blue-500 to-cyan-400",
  },
  {
    icon: ShieldCheck,
    title: "Secure Face Registration",
    description:
      "Multi-sample 128-d face descriptor enrollment with explicit consent confirmation and Row-Level Security protection.",
    accent: "from-cyan-500 to-emerald-400",
  },
  {
    icon: CalendarCheck,
    title: "Attendance Tracking",
    description:
      "Session-bound attendance logging with atomic duplicate prevention, manual correction workflow, and real-time updates.",
    accent: "from-violet-500 to-purple-400",
  },
  {
    icon: BarChart3,
    title: "Analytics Dashboard",
    description:
      "Monitor daily, weekly, monthly, and department-wise attendance patterns backed directly by live database records.",
    accent: "from-blue-600 to-violet-500",
  },
  {
    icon: FileSpreadsheet,
    title: "Attendance Reports",
    description:
      "Generate formatted PDF, Excel (.xlsx), and CSV attendance summaries filtered by date range, department, or student.",
    accent: "from-purple-500 to-fuchsia-400",
  },
  {
    icon: Users,
    title: "Multi-Role Support",
    description:
      "Dedicated permissions for Administrators, Teachers, and Students enforced across both API routes and Supabase RLS.",
    accent: "from-emerald-500 to-cyan-400",
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Register Students",
    description:
      "Register student details and capture authorized face samples with consent validation.",
  },
  {
    step: "02",
    title: "Start Face Scanner",
    description:
      "Open the camera, detect faces, identify enrolled students and mark attendance after validation.",
  },
  {
    step: "03",
    title: "Analyze Attendance",
    description:
      "View attendance records, statistics and downloadable reports.",
  },
];

export default function LandingPage() {
  const { user, loading: authLoading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [statsVerified, setStatsVerified] = useState<boolean>(false);
  const [statsLoaded, setStatsLoaded] = useState<boolean>(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 16);
      const offsets = NAV_ITEMS.map((item) => {
        const el = document.getElementById(item.id);
        if (!el) return { id: item.id, top: Infinity };
        return { id: item.id, top: Math.abs(el.getBoundingClientRect().top - 120) };
      });
      const closest = offsets.reduce((a, b) => (b.top < a.top ? b : a));
      if (window.scrollY > 150) {
        setActiveSection(closest.id);
      } else {
        setActiveSection("");
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 768) setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/public-stats")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        setStatsVerified(Boolean(json.verified));
        setStats(json.data || null);
      })
      .catch(() => {
        if (!cancelled) {
          setStatsVerified(false);
          setStats(null);
        }
      })
      .finally(() => {
        if (!cancelled) setStatsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-navy-950 text-[#F8FAFC] flex flex-col">
      {/* Sticky Navbar */}
      <header
        className={cn(
          "sticky top-0 z-50 transition-all duration-300",
          scrolled
            ? "bg-navy-950/85 backdrop-blur-xl border-b border-slate-800/80 shadow-lg shadow-black/25"
            : "bg-navy-950/60 backdrop-blur-md border-b border-transparent"
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-16 flex items-center justify-between gap-4">
            <BrandLogo />

            <nav className="hidden md:flex items-center gap-8" aria-label="Primary">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={cn(
                    "text-sm font-medium transition-colors",
                    activeSection === item.id
                      ? "text-cyan-400"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  )}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="hidden md:flex items-center gap-3">
              {!authLoading && user ? (
                <Link href="/dashboard">
                  <Button size="sm">
                    Go to Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="px-3.5 py-2 text-sm font-medium text-[#94A3B8] hover:text-[#F8FAFC] transition-colors"
                  >
                    Sign In
                  </Link>
                  <Link href="/register">
                    <Button size="sm">Get Started</Button>
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-navy-900 border-t border-slate-800 px-4 py-4 space-y-2">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "block px-3 py-2.5 rounded-xl text-sm font-medium transition-colors",
                  activeSection === item.id
                    ? "bg-cyan-500/10 text-cyan-400"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                )}
              >
                {item.label}
              </a>
            ))}
            <div className="pt-3 mt-2 border-t border-slate-800 flex flex-col gap-2">
              {!authLoading && user ? (
                <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)}>
                  <Button className="w-full">Go to Dashboard</Button>
                </Link>
              ) : (
                <>
                  <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="secondary" className="w-full">
                      Sign In
                    </Button>
                  </Link>
                  <Link href="/register" onClick={() => setMobileMenuOpen(false)}>
                    <Button className="w-full">Get Started</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden py-14 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8">
          {/* Subtle ambient radial gradients */}
          <div
            className="pointer-events-none absolute -top-24 left-1/4 w-80 h-80 rounded-full bg-primary-600/15 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute bottom-0 right-1/5 w-96 h-96 rounded-full bg-violet-500/15 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative max-w-7xl mx-auto grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-6 text-center lg:text-left"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-800 border border-cyan-500/30 text-cyan-300 text-xs font-medium mb-6">
                <Sparkles className="h-3.5 w-3.5" />
                AI Facial Recognition Attendance Platform
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight leading-[1.1] text-[#F8FAFC] mb-5">
                Smart Attendance,
                <br />
                <span className="gradient-text">Zero Effort.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#94A3B8] max-w-xl mx-auto lg:mx-0 leading-relaxed mb-8">
                Revolutionize your classroom with AI-powered facial recognition. Mark attendance
                efficiently, reduce manual work and gain meaningful attendance insights.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5">
                <Link href={user ? "/dashboard" : "/register"} className="w-full sm:w-auto">
                  <Button size="lg" className="w-full sm:w-auto">
                    {user ? "Open Dashboard" : "Start Free Trial"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#how-it-works" className="w-full sm:w-auto">
                  <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                    Learn More
                  </Button>
                </a>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 text-xs sm:text-sm text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  In-browser TensorFlow.js models
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  Role-based RLS security
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  PDF & Excel exports
                </span>
              </div>
            </motion.div>

            {/* Right Interactive Facial Recognition Preview (Clickable -> /scanner) */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="lg:col-span-6"
            >
              <Link
                href="/scanner"
                aria-label="Open Live Face Recognition Scanner"
                className="block group rounded-3xl focus:outline-none focus:ring-2 focus:ring-cyan-400/60"
              >
                <div className="glass-card glass-card-hover gradient-border rounded-3xl p-4 sm:p-6 shadow-2xl transition-all group-hover:border-cyan-500/40">
                  <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-400/80" />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                      <span className="ml-2 text-xs font-medium text-slate-300 group-hover:text-white transition-colors">
                        Live Scanner Interface Preview
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium group-hover:bg-cyan-500/20 transition-colors">
                      Open Scanner
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-5 gap-4 items-stretch">
                    {/* Interactive Camera Launcher Panel (No fake animations or simulated results) */}
                    <div className="sm:col-span-3 relative rounded-2xl bg-navy-950 border border-slate-800 group-hover:border-cyan-500/30 p-5 flex flex-col items-center justify-center min-h-55 overflow-hidden transition-colors">
                      <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center">
                        <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-cyan-400 rounded-tl-md" />
                        <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-cyan-400 rounded-tr-md" />
                        <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-violet-400 rounded-bl-md" />
                        <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-violet-400 rounded-br-md" />

                        <div className="w-20 h-20 rounded-2xl bg-linear-to-br from-blue-600/20 to-violet-600/20 border border-cyan-500/30 flex items-center justify-center group-hover:scale-105 transition-transform">
                          <Camera className="h-9 w-9 text-cyan-300" />
                        </div>
                      </div>
                      <div className="relative mt-4 flex items-center gap-2 text-xs text-slate-300 bg-navy-800 px-3 py-1.5 rounded-lg border border-slate-700/70">
                        <ScanFace className="h-3.5 w-3.5 text-cyan-400" />
                        Click to Launch Live Webcam Scanner
                      </div>
                    </div>

                    {/* Real Pipeline Capabilities */}
                    <div className="sm:col-span-2 flex flex-col justify-between gap-2.5">
                      {[
                        {
                          label: "TinyFaceDetector",
                          sub: "Real webcam face detection box",
                          color: "text-cyan-400",
                        },
                        {
                          label: "Supabase Match",
                          sub: "Consented student records (staff)",
                          color: "text-blue-400",
                        },
                        {
                          label: "Session Guard",
                          sub: "Read-only preview, zero auto-mark",
                          color: "text-violet-400",
                        },
                      ].map((node) => (
                        <div
                          key={node.label}
                          className="rounded-xl bg-navy-900 border border-slate-800/90 p-3"
                        >
                          <p className={cn("text-xs font-semibold", node.color)}>
                            {node.label}
                          </p>
                          <p className="text-[11px] text-[#94A3B8] mt-0.5">{node.sub}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </Link>
            </motion.div>
          </div>
        </section>

        {/* Statistics Section (Database-Verified Only, Zero Fabricated Metrics) */}
        <section className="py-12 px-4 sm:px-6 lg:px-8 border-y border-slate-800/80 bg-navy-900/60">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                Live System Metrics
              </p>
              <p className="text-xs text-[#94A3B8]">
                {!statsLoaded
                  ? "Connecting to Supabase..."
                  : statsVerified
                  ? "Verified from live Supabase database records"
                  : "Demo status — run migration 001 or configure service role to publish live counts"}
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <div className="glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">Students Tracked</span>
                  <Users className="h-4 w-4 text-blue-400" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                  {!statsLoaded
                    ? "—"
                    : statsVerified && stats
                    ? stats.studentsCount
                    : "Demo"}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {statsVerified && stats
                    ? `${stats.enrolledFacesCount} biometric face(s) enrolled`
                    : "Verified after auth / DB sync"}
                </p>
              </div>

              <div className="glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">
                    Recognition Accuracy
                  </span>
                  <Cpu className="h-4 w-4 text-cyan-400" />
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#F8FAFC]">
                  Threshold-Based
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Euclidean distance (no unverified benchmark claimed)
                </p>
              </div>

              <div className="glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">Institutions</span>
                  <Building2 className="h-4 w-4 text-violet-400" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                  {!statsLoaded
                    ? "—"
                    : statsVerified && stats
                    ? `1 (${stats.departmentsCount} Depts)`
                    : "Campus Ready"}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Department & class multi-cohort schema
                </p>
              </div>

              <div className="glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">
                    System Availability
                  </span>
                  <Lock className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                  {statsLoaded ? "Online" : "Checking"}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Supabase Auth & Next.js API active
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="scroll-mt-16 py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                Platform Capabilities
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold mt-2 mb-4">
                Built for Real Classroom Attendance
              </h2>
              <p className="text-sm sm:text-base text-[#94A3B8]">
                Every module integrates directly with Supabase and client-side face recognition for
                accurate, auditable record keeping.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
              {FEATURES.map((feature, idx) => (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.05 }}
                  className="glass-card glass-card-hover rounded-2xl p-6"
                >
                  <div
                    className={cn(
                      "w-11 h-11 rounded-xl bg-linear-to-br flex items-center justify-center text-white mb-4 shadow-lg",
                      feature.accent
                    )}
                  >
                    <feature.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-semibold text-[#F8FAFC] mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {feature.description}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="scroll-mt-16 py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-navy-900/65 border-y border-slate-800/80"
        >
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
              <span className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                Workflow
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold mt-2 mb-4">How It Works</h2>
              <p className="text-sm sm:text-base text-[#94A3B8]">
                Three straightforward steps from student enrollment to verified reports.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {HOW_IT_WORKS.map((item) => (
                <div
                  key={item.step}
                  className="glass-card rounded-2xl p-6 sm:p-7 flex flex-col items-start"
                >
                  <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-linear-to-r from-blue-600/20 to-violet-600/20 border border-blue-500/30 text-cyan-300 text-xs font-bold tracking-widest mb-5">
                    {item.step}
                  </span>
                  <h3 className="text-xl font-semibold text-[#F8FAFC] mb-2.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* About Our College */}
        <section id="about" className="scroll-mt-16 py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                Academic Deployment
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold">About Our College</h2>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                FaceTrack AI is designed for academic institutions looking to replace manual
                roll-call sheets with structured, transparent attendance tracking across engineering
                and technical departments.
              </p>
              <ul className="space-y-3 pt-1">
                {[
                  "Supports academic departments including CSE, AIML, Data Science, ECE, EEE, Mechanical, and Civil Engineering.",
                  "Explicit student biometric consent with reversible sample purge and retention controls.",
                  "Teacher and administrator oversight for session verification and manual attendance corrections.",
                  "Responsive web interface accessible on classroom laptops, tablets, and mobile devices.",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-3 text-sm text-slate-300">
                    <CheckCircle2 className="h-5 w-5 text-[#10B981] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="glass-card rounded-3xl p-6 sm:p-8 space-y-6">
                <div className="rounded-2xl bg-navy-950 border border-slate-800 p-6 flex flex-col items-center text-center">
                  <div className="w-16 h-16 rounded-2xl bg-linear-to-br from-primary-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-blue-600/20">
                    <Building2 className="h-8 w-8 text-white" />
                  </div>
                  <h3 className="text-lg font-semibold text-[#F8FAFC]">
                    Campus Attendance Infrastructure
                  </h3>
                  <p className="text-xs sm:text-sm text-[#94A3B8] mt-1 max-w-md">
                    Configure institution details, departments, subjects, and recognition thresholds
                    inside Settings once signed in as an Administrator.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-navy-900 border border-slate-800 p-3.5">
                    <p className="text-lg sm:text-xl font-bold text-cyan-400">
                      {statsVerified && stats ? stats.departmentsCount : "7"}
                    </p>
                    <p className="text-[11px] text-[#94A3B8] mt-0.5">Default Depts</p>
                  </div>
                  <div className="rounded-xl bg-navy-900 border border-slate-800 p-3.5">
                    <p className="text-lg sm:text-xl font-bold text-violet-400">3 Roles</p>
                    <p className="text-[11px] text-[#94A3B8] mt-0.5">Admin / Faculty / Student</p>
                  </div>
                  <div className="rounded-xl bg-navy-900 border border-slate-800 p-3.5">
                    <p className="text-lg sm:text-xl font-bold text-emerald-400">3 Formats</p>
                    <p className="text-[11px] text-[#94A3B8] mt-0.5">PDF / XLSX / CSV</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto">
            <div className="relative overflow-hidden rounded-3xl bg-linear-to-r from-[#1E3A8A] via-[#4C1D95] to-[#581C87] border border-white/10 p-8 sm:p-12 text-center shadow-2xl">
              <h2 className="text-2xl sm:text-4xl font-bold text-white mb-4">
                Ready to Transform Your Attendance System?
              </h2>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl mx-auto mb-8">
                Create your account or sign in to register students, configure sessions, and launch
                real-time facial recognition attendance.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
                <Link href="/register" className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto bg-white text-navy-950 hover:bg-slate-100 bg-none shadow-lg"
                  >
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/login" className="w-full sm:w-auto">
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full sm:w-auto border-white/30 text-white hover:bg-white/10"
                  >
                    Sign In
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-navy-900 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-10">
            <div className="space-y-3">
              <BrandLogo />
              <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                AI-powered student attendance management system built with Next.js, Supabase, and
                in-browser facial recognition.
              </p>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC] mb-3">Product</h4>
              <ul className="space-y-2 text-sm text-[#94A3B8]">
                <li>
                  <a href="#features" className="hover:text-cyan-400 transition-colors">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-cyan-400 transition-colors">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href="#about" className="hover:text-cyan-400 transition-colors">
                    About
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC] mb-3">Access & Support</h4>
              <ul className="space-y-2 text-sm text-[#94A3B8]">
                <li>
                  <Link href="/login" className="hover:text-cyan-400 transition-colors">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="hover:text-cyan-400 transition-colors">
                    Create Account
                  </Link>
                </li>
                <li>
                  <Link href="/forgot-password" className="hover:text-cyan-400 transition-colors">
                    Reset Password
                  </Link>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-cyan-400 transition-colors">
                    Quick Start Guide
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC] mb-3">Legal & Security</h4>
              <ul className="space-y-2 text-sm text-[#94A3B8]">
                <li>
                  <Link href="/privacy" className="hover:text-cyan-400 transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:text-cyan-400 transition-colors">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <a
                    href="https://github.com/Eerla-Durga-Prasad/AI-Face-Recognization-System"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-cyan-400 transition-colors"
                  >
                    Project Repository
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94A3B8]">
            <p>© {currentYear} FaceTrack AI. All rights reserved.</p>
            <div className="flex items-center gap-6">
              <Link href="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white transition-colors">
                Terms of Service
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
