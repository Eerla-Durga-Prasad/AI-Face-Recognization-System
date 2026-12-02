import { getAccessToken } from "@/lib/supabase";

export interface ApiEnvelope<T = unknown> {
  success?: boolean;
  error?: string;
  message?: string;
  data: T;
  [key: string]: any;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<{
  ok: boolean;
  status: number;
  data: ApiEnvelope<T>;
}> {
  const token = await getAccessToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (
    options.body &&
    typeof options.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  let parsed: any = {};
  try {
    parsed = await response.json();
  } catch {
    parsed = { error: response.statusText || "Request failed" };
  }

  return {
    ok: response.ok,
    status: response.status,
    data: parsed as ApiEnvelope<T>,
  };
}
