import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// ---------------------------------------------------------------------------
// OpenAI ChatGPT Plus/Pro OAuth (Codex Backend via ~/.codex/auth.json)
// ---------------------------------------------------------------------------

const OPENAI_CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const OPENAI_CODEX_TOKEN_URL = "https://auth.openai.com/oauth/token";
const OPENAI_CODEX_AUTHORIZE_URL = "https://auth.openai.com/oauth/authorize";
export const OPENAI_CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";
const OPENAI_CODEX_CALLBACK_PORT = 1455;
const OPENAI_CODEX_REDIRECT_URI = `http://localhost:${OPENAI_CODEX_CALLBACK_PORT}/auth/callback`;

interface CodexAuthFile {
  auth_mode?: string;
  OPENAI_API_KEY?: unknown;
  tokens?: {
    id_token?: string;
    access_token?: string;
    refresh_token?: string;
    account_id?: string;
  };
  last_refresh?: string;
}

export interface OpenAiCodexAuthStatus {
  configured: boolean;
  authPath: string | null;
  accountLabel: string | null;
  expired: boolean;
  hasRefreshToken: boolean;
}

function getCodexAuthPath(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.CODEX_AUTH_PATH?.trim();
  if (explicit) return explicit;
  // Keep custom-env unit tests hermetic (do not probe host ~/.codex/auth.json)
  if (env !== process.env) return null;
  return join(homedir(), ".codex", "auth.json");
}

function decodeJwtPayloadUnsafe(jwt: string | undefined): Record<string, unknown> | null {
  if (!jwt) return null;
  const parts = jwt.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readCodexAuthFile(authPath: string): CodexAuthFile | null {
  if (!existsSync(authPath)) return null;
  try {
    return JSON.parse(readFileSync(authPath, "utf8")) as CodexAuthFile;
  } catch {
    return null;
  }
}

function writeCodexAuthFile(authPath: string, data: CodexAuthFile): void {
  mkdirSync(dirname(authPath), { recursive: true });
  const tmpPath = `${authPath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmpPath, authPath);
}

export function getOpenAiCodexAuthStatus(
  env: Record<string, string | undefined> = process.env,
): OpenAiCodexAuthStatus {
  const authPath = getCodexAuthPath(env);
  if (!authPath) {
    return { configured: false, authPath: null, accountLabel: null, expired: false, hasRefreshToken: false };
  }

  const parsed = readCodexAuthFile(authPath);
  const accessToken = parsed?.tokens?.access_token?.trim();
  const refreshToken = parsed?.tokens?.refresh_token?.trim();
  if (!accessToken && !refreshToken) {
    return { configured: false, authPath, accountLabel: null, expired: false, hasRefreshToken: false };
  }

  const idPayload = decodeJwtPayloadUnsafe(parsed?.tokens?.id_token);
  const accPayload = decodeJwtPayloadUnsafe(accessToken);
  const expSec = typeof accPayload?.exp === "number" ? accPayload.exp : null;
  const expired = expSec !== null ? Date.now() >= expSec * 1000 - 60_000 : false;

  const authClaims =
    (idPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined) ??
    (accPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined);
  const email = typeof idPayload?.email === "string" ? idPayload.email.trim() : "";
  const plan = typeof authClaims?.chatgpt_plan_type === "string" ? authClaims.chatgpt_plan_type.trim() : "";
  const labelParts = [email, plan].filter(Boolean);
  const accountLabel = labelParts.length > 0 ? labelParts.join(" · ") : "ChatGPT Plus/Pro OAuth";

  // Configured if access_token is still valid OR we have a refresh_token to renew automatically
  const configured = Boolean((accessToken && !expired) || refreshToken);
  return {
    configured,
    authPath,
    accountLabel: configured ? accountLabel : null,
    expired,
    hasRefreshToken: Boolean(refreshToken),
  };
}

const activeCodexRefreshes = new Map<string, Promise<{ accessToken: string; accountId: string | null }>>();

async function ensureFreshCodexTokens(
  env: Record<string, string | undefined> = process.env,
  forceRefresh = false,
): Promise<{ accessToken: string; accountId: string | null }> {
  const authPath = getCodexAuthPath(env);
  if (!authPath) {
    throw new Error("ChatGPT OAuth не настроен. Нажмите «Войти через ChatGPT OAuth» в Настройках → Провайдеры.");
  }

  const existing = readCodexAuthFile(authPath);
  const accessToken = existing?.tokens?.access_token?.trim();
  const refreshToken = existing?.tokens?.refresh_token?.trim();
  const accountId = existing?.tokens?.account_id?.trim() || null;

  if (!accessToken && !refreshToken) {
    throw new Error("ChatGPT OAuth не авторизован (~/.codex/auth.json не найден). Нажмите «Войти через ChatGPT OAuth» в Настройках.");
  }

  const accPayload = decodeJwtPayloadUnsafe(accessToken);
  const expSec = typeof accPayload?.exp === "number" ? accPayload.exp : null;
  const needsRefresh = forceRefresh || !accessToken || (expSec !== null && Date.now() >= expSec * 1000 - 60_000);

  if (!needsRefresh && accessToken) {
    return { accessToken, accountId };
  }

  if (!refreshToken) {
    throw new Error("Сессия ChatGPT OAuth истекла и отсутствует refresh_token. Повторите вход через «Войти через ChatGPT OAuth».");
  }

  // Single-flight refresh lock per authPath so parallel requests never double-rotate refresh_token
  const inflight = activeCodexRefreshes.get(authPath);
  if (inflight) return inflight;

  const refreshPromise = (async () => {
    const res = await fetch(OPENAI_CODEX_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: OPENAI_CODEX_CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: "openid profile email",
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Не удалось обновить токен ChatGPT OAuth (HTTP ${res.status}): ${body.slice(0, 200) || "требуется повторный вход"}. Нажмите «Войти через ChatGPT OAuth» в Настройках.`,
      );
    }

    const refreshed = (await res.json()) as {
      access_token?: string;
      id_token?: string;
      refresh_token?: string;
    };
    if (!refreshed.access_token) {
      throw new Error("OpenAI OAuth вернул ответ без access_token. Повторите вход через «Войти через ChatGPT OAuth».");
    }

    const latest = readCodexAuthFile(authPath) ?? { auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: {} };
    const newAuthPayload = decodeJwtPayloadUnsafe(refreshed.access_token);
    const claims = newAuthPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined;
    const resolvedAccountId =
      (typeof claims?.chatgpt_account_id === "string" && claims.chatgpt_account_id) ||
      latest.tokens?.account_id ||
      accountId ||
      null;

    latest.auth_mode = "chatgpt";
    latest.tokens = {
      ...(latest.tokens ?? {}),
      access_token: refreshed.access_token,
      ...(refreshed.id_token ? { id_token: refreshed.id_token } : {}),
      ...(refreshed.refresh_token ? { refresh_token: refreshed.refresh_token } : {}),
      ...(resolvedAccountId ? { account_id: resolvedAccountId } : {}),
    };
    latest.last_refresh = new Date().toISOString();
    writeCodexAuthFile(authPath, latest);

    return { accessToken: refreshed.access_token, accountId: resolvedAccountId };
  })().finally(() => {
    activeCodexRefreshes.delete(authPath);
  });

  activeCodexRefreshes.set(authPath, refreshPromise);
  return refreshPromise;
}

export function createCodexOAuthFetch(env: Record<string, string | undefined>): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const prepareRequest = async (forceRefresh: boolean): Promise<RequestInit> => {
      const { accessToken, accountId } = await ensureFreshCodexTokens(env, forceRefresh);
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      if (accountId) {
        headers.set("chatgpt-account-id", accountId);
      }
      headers.set("OpenAI-Beta", "responses=experimental");
      headers.set("originator", "codex_cli_rs");

      let body = init?.body;
      if (typeof body === "string") {
        try {
          const json = JSON.parse(body) as Record<string, unknown>;
          json.store = false;
          if (!json.instructions || typeof json.instructions !== "string" || !json.instructions.trim()) {
            json.instructions = "You are a helpful software engineering assistant.";
          }
          // Codex ChatGPT backend does not accept max_output_tokens or temperature on /codex/responses
          delete json.max_output_tokens;
          delete json.temperature;
          body = JSON.stringify(json);
        } catch {
          // leave non-JSON body intact
        }
      }

      return { ...init, headers, body };
    };

    const reqInit = await prepareRequest(false);
    let response = await fetch(input, reqInit);

    // If token expired mid-flight, force-refresh once and retry
    if (response.status === 401) {
      const clonedText = await response.clone().text().catch(() => "");
      if (/token_expired|expired/i.test(clonedText)) {
        const retryInit = await prepareRequest(true);
        response = await fetch(input, retryInit);
      }
    }

    return response;
  }) as typeof fetch;
}

let activeCodexLoginServer: ReturnType<typeof Bun.serve> | null = null;

export async function startOpenAiCodexOAuthLogin(
  env: Record<string, string | undefined> = process.env,
): Promise<{ started: boolean; message: string; authUrl?: string }> {
  const authPath = getCodexAuthPath(env) ?? join(homedir(), ".codex", "auth.json");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const state = randomBytes(16).toString("hex");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: OPENAI_CODEX_CLIENT_ID,
    redirect_uri: OPENAI_CODEX_REDIRECT_URI,
    scope: "openid profile email offline_access",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    id_token_add_organizations: "true",
    codex_cli_simplified_flow: "true",
    state,
  });
  const authUrl = `${OPENAI_CODEX_AUTHORIZE_URL}?${params.toString()}`;

  if (activeCodexLoginServer) {
    try {
      activeCodexLoginServer.stop(true);
    } catch {
      // ignore
    }
    activeCodexLoginServer = null;
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const closeServer = () => {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
    if (activeCodexLoginServer) {
      try {
        activeCodexLoginServer.stop(true);
      } catch {
        // ignore
      }
      activeCodexLoginServer = null;
    }
  };

  try {
    activeCodexLoginServer = Bun.serve({
      port: OPENAI_CODEX_CALLBACK_PORT,
      hostname: "127.0.0.1",
      async fetch(req) {
        const url = new URL(req.url);
        if (url.pathname !== "/auth/callback") {
          return new Response("Not found", { status: 404 });
        }
        const errParam = url.searchParams.get("error");
        const code = url.searchParams.get("code");
        const returnedState = url.searchParams.get("state");

        if (errParam) {
          setTimeout(closeServer, 300);
          return new Response(`<h2>Ошибка авторизации ChatGPT OAuth: ${errParam}</h2>`, {
            status: 400,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
        if (!code || returnedState !== state) {
          return new Response("<h2>Некорректный state или отсутствует code.</h2>", {
            status: 400,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }

        const tokenRes = await fetch(OPENAI_CODEX_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: OPENAI_CODEX_REDIRECT_URI,
            client_id: OPENAI_CODEX_CLIENT_ID,
            code_verifier: codeVerifier,
          }),
        });

        if (!tokenRes.ok) {
          const detail = await tokenRes.text().catch(() => "");
          setTimeout(closeServer, 300);
          return new Response(`<h2>Не удалось обменять код OAuth (HTTP ${tokenRes.status})</h2><pre>${detail}</pre>`, {
            status: 500,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }

        const tokens = (await tokenRes.json()) as {
          access_token?: string;
          id_token?: string;
          refresh_token?: string;
        };

        const payload = decodeJwtPayloadUnsafe(tokens.access_token) ?? decodeJwtPayloadUnsafe(tokens.id_token);
        const claims = payload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined;
        const accountId = typeof claims?.chatgpt_account_id === "string" ? claims.chatgpt_account_id : undefined;

        writeCodexAuthFile(authPath, {
          auth_mode: "chatgpt",
          OPENAI_API_KEY: null,
          tokens: {
            id_token: tokens.id_token,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            account_id: accountId,
          },
          last_refresh: new Date().toISOString(),
        });

        setTimeout(closeServer, 500);
        return new Response(
          "<html><body style='font-family:system-ui;padding:32px;background:#0f172a;color:#e2e8f0'><h2>✓ ChatGPT OAuth подключён</h2><p>Можно закрыть эту вкладку и вернуться в AI SDLC Orchestrator.</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
        );
      },
    });
  } catch (err) {
    return {
      started: false,
      message: `Не удалось открыть порт ${OPENAI_CODEX_CALLBACK_PORT} для ChatGPT OAuth: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  timeoutHandle = setTimeout(closeServer, 5 * 60_000);

  // Open browser on macOS / Linux
  try {
    if (process.platform === "darwin") {
      Bun.spawn(["open", authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    } else if (process.platform === "linux") {
      Bun.spawn(["xdg-open", authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    }
  } catch {
    // Fallback: user can open authUrl from UI
  }

  return {
    started: true,
    authUrl,
    message:
      "Открыт браузер для входа в ChatGPT Plus/Pro (OAuth). Завершите авторизацию в браузере — статус обновится автоматически.",
  };
}
