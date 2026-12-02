export interface ClassifiedAuthError {
  message: string;
  code: string;
  status: number;
}

/**
 * Normalizes Supabase Auth, network, and database trigger errors into clear,
 * actionable user-facing messages without exposing sensitive internals.
 */
export function classifyAuthError(
  err: unknown,
  fallback = "Authentication request failed. Please try again."
): ClassifiedAuthError {
  const anyErr = (err && typeof err === "object" ? err : {}) as {
    message?: string;
    name?: string;
    code?: string;
    status?: number;
    cause?: { code?: string; message?: string };
  };

  const rawMsg = String(anyErr.message || (typeof err === "string" ? err : "")).trim();
  const lower = rawMsg.toLowerCase();
  const code = String(anyErr.code || anyErr.cause?.code || "").toLowerCase();
  const status = typeof anyErr.status === "number" ? anyErr.status : 400;

  if (
    code === "supabase_not_configured" ||
    lower.includes("not configured") ||
    lower.includes("placeholder.supabase.co")
  ) {
    return {
      code: "supabase_not_configured",
      status: 503,
      message:
        "Supabase connection is not configured. Ensure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set in your environment variables.",
    };
  }

  if (code === "invalid_url" || lower.includes("invalid url")) {
    return {
      code: "invalid_supabase_url",
      status: 500,
      message:
        "Invalid Supabase project URL configuration. Verify NEXT_PUBLIC_SUPABASE_URL is a valid https://...supabase.co URL.",
    };
  }

  if (
    lower.includes("invalid api key") ||
    lower.includes("no api key found") ||
    lower.includes("invalid jwt") ||
    (status === 401 && lower.includes("api"))
  ) {
    return {
      code: "invalid_api_key",
      status: 500,
      message:
        "Invalid Supabase API key. Please check NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment settings.",
    };
  }

  if (
    lower.includes("failed to fetch") ||
    lower.includes("fetch failed") ||
    lower.includes("networkerror") ||
    lower.includes("err_name_not_resolved") ||
    code === "enotfound" ||
    code === "econnrefused" ||
    code === "etimedout" ||
    anyErr.name === "AuthRetryableFetchError"
  ) {
    return {
      code: "network_error",
      status: 503,
      message:
        "Unable to connect to the Supabase authentication service. Check your network connection and verify NEXT_PUBLIC_SUPABASE_URL is reachable.",
    };
  }

  if (
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    code === "user_already_exists" ||
    status === 409
  ) {
    return {
      code: "email_already_registered",
      status: 409,
      message:
        "An account with this email is already registered. Please sign in or use Forgot Password.",
    };
  }

  if (
    lower.includes("email not confirmed") ||
    code === "email_not_confirmed"
  ) {
    return {
      code: "email_verification_required",
      status: 403,
      message:
        "Email verification required. Please check your inbox and click the confirmation link before signing in.",
    };
  }

  if (
    lower.includes("unable to validate email") ||
    lower.includes("invalid email") ||
    (lower.includes("email address") && lower.includes("is invalid")) ||
    code === "invalid_email" ||
    code === "email_address_invalid"
  ) {
    return {
      code: "invalid_email",
      status: 400,
      message: "Please enter a valid email address.",
    };
  }

  if (
    lower.includes("password should be") ||
    lower.includes("weak password") ||
    code === "weak_password"
  ) {
    return {
      code: "weak_password",
      status: 400,
      message:
        "Password is too weak. Use at least 8 characters including letters and numbers.",
    };
  }

  if (
    lower.includes("database error saving new user") ||
    code === "23505" ||
    status === 500
  ) {
    return {
      code: "database_error",
      status: 500,
      message:
        "Database error saving user profile. Verify the profiles table and handle_new_user trigger exist in Supabase.",
    };
  }

  if (
    status === 429 ||
    lower.includes("rate limit") ||
    code === "over_email_send_rate_limit"
  ) {
    return {
      code: "rate_limited",
      status: 429,
      message:
        "Too many authentication attempts or emails sent. Please wait a minute and try again.",
    };
  }

  if (status >= 502 && status <= 504) {
    return {
      code: "service_unavailable",
      status: 503,
      message:
        "Supabase authentication service is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    code: code || "auth_error",
    status,
    message: rawMsg && rawMsg !== "{}" ? rawMsg : fallback,
  };
}
