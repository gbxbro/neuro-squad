import type { ProviderId } from "../../domain/types";

export type ProviderErrorCategory =
  | "no_credits"
  | "free_tier_quota"
  | "quota_exceeded"
  | "auth_error"
  | "model_not_found"
  | "high_demand"
  | "rate_limit"
  | "bad_request"
  | "network"
  | "unknown";

export interface ClassifiedProviderError {
  category: ProviderErrorCategory;
  title: string;
  detail: string;
  httpStatus: number | null;
  errorCode: string | null;
  retryable: boolean;
}

export interface ModelCheckResult {
  modelId: string;
  label: string;
  provider: ProviderId;
  ok: boolean;
  status: "ok" | "not_configured" | ProviderErrorCategory;
  title: string;
  detail: string;
  httpStatus: number | null;
  errorCode: string | null;
  latencyMs: number;
}

interface RawErrorInfo {
  statusCode: number | null;
  code: string | null;
  message: string;
  responseBody: string;
}

function unwrapRawError(err: unknown, depth = 0): RawErrorInfo {
  if (!err || depth > 5) {
    return { statusCode: null, code: null, message: "", responseBody: "" };
  }
  if (typeof err === "string") {
    return { statusCode: null, code: null, message: err, responseBody: "" };
  }
  if (typeof err !== "object") {
    return { statusCode: null, code: null, message: String(err), responseBody: "" };
  }

  const anyErr = err as {
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
    responseBody?: unknown;
    lastError?: unknown;
    cause?: unknown;
    errors?: unknown[];
  };

  // Prefer the innermost API error (e.g. RetryError.lastError holds the real APICallError)
  if (anyErr.lastError) {
    const inner = unwrapRawError(anyErr.lastError, depth + 1);
    if (inner.statusCode !== null || inner.responseBody || inner.message) {
      return inner;
    }
  }
  if (Array.isArray(anyErr.errors) && anyErr.errors.length > 0) {
    const inner = unwrapRawError(anyErr.errors.at(-1), depth + 1);
    if (inner.statusCode !== null || inner.responseBody || inner.message) {
      return inner;
    }
  }

  let statusCode = typeof anyErr.statusCode === "number" ? anyErr.statusCode : null;
  let code = typeof anyErr.code === "string" && anyErr.code.trim() ? anyErr.code.trim() : null;
  let message = typeof anyErr.message === "string" ? anyErr.message.trim() : "";
  let responseBody = typeof anyErr.responseBody === "string" ? anyErr.responseBody.trim() : "";

  if (anyErr.cause && (statusCode === null || !responseBody)) {
    const causeInfo = unwrapRawError(anyErr.cause, depth + 1);
    if (statusCode === null) statusCode = causeInfo.statusCode;
    if (!code) code = causeInfo.code;
    if (!responseBody) responseBody = causeInfo.responseBody;
    if (!message) message = causeInfo.message;
  }

  // Extract structured fields cleanly from JSON responseBody (OpenAI, Anthropic, Google)
  if (responseBody && responseBody.startsWith("{")) {
    try {
      const parsed = JSON.parse(responseBody) as {
        error?: { code?: unknown; type?: unknown; status?: unknown; message?: unknown };
      };
      const apiErr = parsed?.error;
      if (apiErr && typeof apiErr === "object") {
        if (!code) {
          if (typeof apiErr.code === "string" && apiErr.code.trim()) code = apiErr.code.trim();
          else if (typeof apiErr.status === "string" && apiErr.status.trim()) code = apiErr.status.trim();
          else if (typeof apiErr.type === "string" && apiErr.type.trim()) code = apiErr.type.trim();
        }
        if (statusCode === null && typeof apiErr.code === "number") {
          statusCode = apiErr.code;
        }
        if (typeof apiErr.message === "string" && apiErr.message.trim()) {
          message = apiErr.message.trim();
        }
      }
    } catch {
      // Non-JSON responseBody
    }
  }

  return { statusCode, code, message, responseBody };
}

function condenseApiMessage(message: string): string {
  const cleaned = message
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 360)}...` : cleaned;
}

export function classifyProviderError(err: unknown): ClassifiedProviderError {
  const raw = unwrapRawError(err);
  const haystack = [raw.code ?? "", raw.message, raw.responseBody].join(" ");
  const detail = condenseApiMessage(raw.message || raw.responseBody);

  // 1. Zero balance / billing exhausted (OpenAI returns HTTP 429; Anthropic returns HTTP 400)
  if (
    raw.statusCode === 402 ||
    /credit_balance_exhausted|no credits remaining|credit balance is too low|payment required/i.test(haystack)
  ) {
    return {
      category: "no_credits",
      title: "Нет баланса на API-аккаунте",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 2. Free-tier zero quota (Google Gemini Free Tier limit: 0)
  if (/free[_\s-]?tier|limit:\s*0/i.test(haystack) && /quota|429/i.test(`${haystack} ${raw.statusCode ?? ""}`)) {
    return {
      category: "free_tier_quota",
      title: "Модель недоступна на Free Tier (лимит 0)",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 3. Account quota exhausted
  if (/insufficient_quota|exceeded your current quota/i.test(haystack)) {
    return {
      category: "quota_exceeded",
      title: "Исчерпана квота API-аккаунта",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 4. Auth / invalid key
  if (
    raw.statusCode === 401 ||
    raw.statusCode === 403 ||
    /invalid[_\s-]?api[_\s-]?key|unauthorized|authentication failed|permission denied|not logged in/i.test(haystack)
  ) {
    return {
      category: "auth_error",
      title: "Ошибка авторизации / API-ключа",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 5. Model not found
  if (
    raw.statusCode === 404 ||
    /model_not_found|is not found|does not exist/i.test(haystack)
  ) {
    return {
      category: "model_not_found",
      title: "Модель не найдена у провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 6. Temporary provider overload / high demand (Google 503, Anthropic 529)
  if (
    raw.statusCode === 503 ||
    raw.statusCode === 529 ||
    /high demand|overloaded|service unavailable|\bUNAVAILABLE\b|temporarily unavailable/i.test(haystack)
  ) {
    return {
      category: "high_demand",
      title: "Перегрузка на стороне провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  // 6b. Subscription usage limit (e.g. Claude Pro "You've hit your limit · resets ...")
  if (/you(?:'|’)?ve hit your (?:[\w-]+\s+)?limit|usage limit reached|subscription limit/i.test(haystack)) {
    return {
      category: "rate_limit",
      title: "Достигнут лимит подписки",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 7. Temporary rate limit (429 AFTER ruling out no_credits and quota_exceeded)
  if (raw.statusCode === 429 || /rate[-\s]?limit|too many requests|resource[-\s]?exhausted/i.test(haystack)) {
    return {
      category: "rate_limit",
      title: "Превышен лимит запросов (Rate Limit)",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  // 8. Bad request / schema error
  if (raw.statusCode === 400 || /invalid_request_error|invalid_json_schema/i.test(haystack)) {
    return {
      category: "bad_request",
      title: "Некорректный запрос к API",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 9. Network / 5xx server failure
  if (
    raw.statusCode === 500 ||
    raw.statusCode === 502 ||
    raw.statusCode === 504 ||
    /ECONNRESET|ETIMEDOUT|socket hang up|fetch failed|timed out|AbortError/i.test(haystack)
  ) {
    return {
      category: "network",
      title: "Сетевая ошибка / сбой сервера провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  return {
    category: "unknown",
    title: "Ошибка провайдера",
    detail,
    httpStatus: raw.statusCode,
    errorCode: raw.code,
    retryable: false,
  };
}

export function isBillingOrQuotaError(err: unknown): boolean {
  const cat = classifyProviderError(err).category;
  return cat === "no_credits" || cat === "free_tier_quota" || cat === "quota_exceeded";
}

export function isTransientProviderError(err: unknown): boolean {
  return classifyProviderError(err).retryable;
}

export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    return Promise.reject(abortErr);
  }
  return new Promise<void>((resolveSleep, rejectSleep) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolveSleep();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      rejectSleep(abortErr);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function formatStreamError(modelId: string, err: unknown): Error {
  const c = classifyProviderError(err);
  const metaParts: string[] = [];
  if (c.httpStatus !== null) metaParts.push(`HTTP ${c.httpStatus}`);
  if (c.errorCode && c.errorCode !== String(c.httpStatus)) metaParts.push(c.errorCode);
  const meta = metaParts.length > 0 ? ` (${metaParts.join(" · ")})` : "";
  const lines = [`[${modelId}] ${c.title}${meta}`];
  if (c.detail) {
    lines.push(`Ответ API: ${c.detail}`);
  }
  return new Error(lines.join("\n"));
}
