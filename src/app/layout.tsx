import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import Providers from "@/app/providers";
import AuthGuard from "@/app/auth-guard";
import "./../styles/globals.css";

export const metadata: Metadata = {
  title: "FaceTrack AI — Smart Facial Recognition Attendance System",
  description:
    "AI-powered student attendance management system with real-time facial recognition, analytics, and role-based workflows.",
  keywords: [
    "face recognition",
    "attendance",
    "AI",
    "student management",
    "facial recognition",
    "FaceTrack AI",
  ],
  authors: [{ name: "FaceTrack AI" }],
  openGraph: {
    title: "FaceTrack AI — Smart Facial Recognition Attendance System",
    description:
      "Streamline classroom attendance with AI-powered facial recognition, analytics, and automated reports.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-[#070B18] text-[#F8FAFC] antialiased">
        <Providers>
          <AuthGuard>{children}</AuthGuard>
        </Providers>
      </body>
    </html>
  );
}
