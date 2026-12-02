"use client";

import { cn } from "@/lib/utils";
import { Loader2, X, AlertTriangle } from "lucide-react";
import { useEffect, type ReactNode, type ButtonHTMLAttributes, type SelectHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-all duration-200 cursor-pointer",
        "focus:outline-none focus:ring-2 focus:ring-cyan-400/50 focus:ring-offset-2 focus:ring-offset-[#070B18]",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        {
          "bg-gradient-to-r from-[#2563EB] via-[#6366F1] to-[#8B5CF6] text-white hover:brightness-110 shadow-lg shadow-blue-600/25 active:scale-[0.98]":
            variant === "primary",
          "bg-[#182440] text-[#F8FAFC] border border-slate-700/70 hover:bg-[#1e2d50] hover:border-slate-600":
            variant === "secondary",
          "border border-slate-700/80 text-[#F8FAFC] bg-transparent hover:bg-[#182440]/70 hover:border-cyan-500/40":
            variant === "outline",
          "text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.06]":
            variant === "ghost",
          "bg-[#EF4444] text-white hover:bg-red-600 shadow-lg shadow-red-600/20 active:scale-[0.98]":
            variant === "danger",
          "px-3 py-1.5 text-xs sm:text-sm min-h-[34px]": size === "sm",
          "px-4 py-2.5 text-sm min-h-[40px]": size === "md",
          "px-6 py-3 text-base min-h-[48px]": size === "lg",
          "cursor-wait": loading,
        },
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />}
      {!loading && icon}
      {children}
    </button>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  rightElement?: ReactNode;
}

export function Input({
  className,
  label,
  error,
  hint,
  icon,
  rightElement,
  type = "text",
  ...props
}: InputProps) {
  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label className="block text-sm font-medium text-slate-300">
          {label}
          {props.required && <span className="text-cyan-400 ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            {icon}
          </div>
        )}
        <input
          type={type}
          className={cn(
            "flex h-11 w-full rounded-xl border border-slate-700/70 bg-[#0D1426] px-3.5 py-2.5 text-sm text-[#F8FAFC]",
            "placeholder:text-slate-500",
            "focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500/70",
            "disabled:cursor-not-allowed disabled:opacity-60",
            "transition-all duration-200",
            icon && "pl-10",
            rightElement && "pr-11",
            error && "border-red-500/70 focus:ring-red-500/20 focus:border-red-500",
            className
          )}
          {...props}
        />
        {rightElement && (
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({
  className,
  label,
  error,
  children,
  ...props
}: SelectProps) {
  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label className="block text-sm font-medium text-slate-300">
          {label}
          {props.required && <span className="text-cyan-400 ml-1">*</span>}
        </label>
      )}
      <select
        className={cn(
          "flex h-11 w-full rounded-xl border border-slate-700/70 bg-[#0D1426] px-3.5 py-2.5 text-sm text-[#F8FAFC]",
          "focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500/70",
          "disabled:cursor-not-allowed disabled:opacity-60 transition-all duration-200",
          error && "border-red-500/70",
          className
        )}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

interface CardProps {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}

export function Card({ children, className, hover = false, onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "glass-card rounded-2xl p-5 sm:p-6",
        hover && "glass-card-hover cursor-pointer",
        className
      )}
    >
      {children}
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: ReactNode;
  color?: "blue" | "cyan" | "green" | "purple" | "orange" | "red";
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  color = "blue",
}: StatCardProps) {
  const iconColors = {
    blue: "bg-blue-500/15 text-blue-400 border-blue-500/25",
    cyan: "bg-cyan-500/15 text-cyan-400 border-cyan-500/25",
    green: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    purple: "bg-violet-500/15 text-violet-400 border-violet-500/25",
    orange: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    red: "bg-red-500/15 text-red-400 border-red-500/25",
  };

  return (
    <Card className="hover:border-slate-600/60 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-medium text-[#94A3B8] truncate">
            {title}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1.5 tracking-tight">
            {value}
          </p>
          {subtitle && (
            <p className="text-xs text-slate-400 mt-1.5 truncate">{subtitle}</p>
          )}
        </div>
        <div
          className={cn(
            "p-2.5 sm:p-3 rounded-xl border flex-shrink-0",
            iconColors[color]
          )}
        >
          {icon}
        </div>
      </div>
    </Card>
  );
}

interface SkeletonProps {
  className?: string;
  variant?: "text" | "circular" | "rectangular";
}

export function Skeleton({ className, variant = "rectangular" }: SkeletonProps) {
  return (
    <div
      className={cn(
        "animate-pulse bg-[#182440]",
        variant === "text" && "h-4 rounded",
        variant === "circular" && "rounded-full",
        variant === "rectangular" && "rounded-xl",
        className
      )}
    />
  );
}

interface BadgeProps {
  children: ReactNode;
  variant?: "default" | "success" | "warning" | "error" | "info" | "violet";
  className?: string;
}

export function Badge({ children, variant = "default", className }: BadgeProps) {
  const variants = {
    default: "bg-slate-800 text-slate-300 border-slate-700",
    success: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    error: "bg-red-500/15 text-red-300 border-red-500/30",
    info: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    violet: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap",
        variants[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      {icon && (
        <div className="mb-4 p-4 rounded-2xl bg-[#182440] text-slate-400 border border-slate-700/50">
          {icon}
        </div>
      )}
      <h3 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">{title}</h3>
      {description && (
        <p className="mt-1.5 text-sm text-[#94A3B8] max-w-md">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Avatar({ src, name, size = "md", className }: AvatarProps) {
  const initials = (name || "U")
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const sizes = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
  };

  return (
    <div
      className={cn(
        "rounded-full flex items-center justify-center bg-gradient-to-br from-blue-600 via-violet-600 to-purple-600 text-white font-semibold overflow-hidden flex-shrink-0",
        sizes[size],
        className
      )}
    >
      {src ? (
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl";
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "md",
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const widths = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={cn(
          "relative z-10 w-full bg-[#111B32] border border-slate-700/70 rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden",
          widths[maxWidth]
        )}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-slate-800">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#F8FAFC]">{title}</h2>
            {subtitle && (
              <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  variant = "danger",
  loading = false,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="sm">
      <div className="space-y-5">
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
          <AlertTriangle className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-slate-300 leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function LoadingSpinner({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("flex items-center justify-center", className)}
      role="status"
      aria-label="Loading"
    >
      <Loader2
        className="animate-spin text-cyan-400"
        style={{ width: size, height: size }}
      />
    </div>
  );
}
