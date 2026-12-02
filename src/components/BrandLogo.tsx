import Link from "next/link";
import { ScanFace } from "lucide-react";

export function BrandLogo({
  href = "/",
  size = "md",
}: {
  href?: string;
  size?: "sm" | "md";
}) {
  const content = (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={
          size === "sm"
            ? "w-8 h-8 rounded-xl bg-linear-to-br from-primary-600 via-[#6366F1] to-purple-500 flex items-center justify-center shadow-lg shadow-blue-600/25"
            : "w-9 h-9 rounded-xl bg-linear-to-br from-primary-600 via-[#6366F1] to-purple-500 flex items-center justify-center shadow-lg shadow-blue-600/25"
        }
      >
        <ScanFace className={size === "sm" ? "h-4 w-4 text-white" : "h-5 w-5 text-white"} />
      </span>
      <span
        className={
          size === "sm"
            ? "text-base font-bold tracking-tight text-[#F8FAFC]"
            : "text-lg font-bold tracking-tight text-[#F8FAFC]"
        }
      >
        FaceTrack <span className="gradient-text">AI</span>
      </span>
    </span>
  );

  if (!href) return content;
  return <Link href={href}>{content}</Link>;
}
