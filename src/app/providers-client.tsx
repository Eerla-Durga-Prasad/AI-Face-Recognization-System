"use client";

import { Toaster } from "sonner";

export default function RootProviders({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Toaster
        position="top-right"
        richColors
        closeButton
        theme="dark"
        toastOptions={{
          style: {
            background: "#111B32",
            border: "1px solid rgba(148, 163, 184, 0.2)",
            color: "#F8FAFC",
          },
        }}
      />
      {children}
    </>
  );
}
