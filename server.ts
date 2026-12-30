import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import http from "http";
import https from "https";
import tls from "tls";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { serviceManager } from "./src/server/serviceManager";
import { accountStore } from "./src/server/accountStore";

const SAFE_IMAGE_MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const EXT_TO_IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function isBlockedMetadataHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host === "169.254.169.254" ||
    host === "::ffff:169.254.169.254"
  ) {
    return true;
  }
  // Block IPv4 link-local (169.254.0.0/16) and IPv4-mapped link-local
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^::ffff:169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  // Block IPv6 link-local (fe80::/10)
  if (/^fe[89ab][0-9a-f]*:/.test(host)) return true;
  return false;
}

type ProxyTargetValidation = { ok: boolean; url?: URL; error?: string };

/**
 * Validates outbound proxy targets while keeping local Ollama/ComfyUI/LAN endpoints working.
 */
function validateProxyTargetUrl(
  rawUrl: string,
  options: { allowWs?: boolean } = {}
): ProxyTargetValidation {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Target URL is empty." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid target URL." };
  }

  const allowedProtocols = options.allowWs
    ? ["http:", "https:", "ws:", "wss:"]
    : ["http:", "https:"];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return { ok: false, error: `Unsupported URL protocol: ${parsed.protocol}` };
  }
  if (isBlockedMetadataHost(parsed.hostname)) {
    return { ok: false, error: "Target host is not allowed." };
  }
  return { ok: true, url: parsed };
}

function resolveConfinedPath(baseDir: string, rawId: string): string | null {
  const safeFilename = path.basename(rawId || "");
  if (!safeFilename || safeFilename === "." || safeFilename === "..") return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, safeFilename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Ensure media storage and generated images directories exist
  const IMAGES_DIR = path.join(process.cwd(), "data", "generated_images");
  if (!fs.existsSync(IMAGES_DIR)) {
    fs.mkdirSync(IMAGES_DIR, { recursive: true });
  }

  const MEDIA_DIR = path.join(process.cwd(), "data", "media");
  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  }
  const METADATA_FILE = path.join(MEDIA_DIR, "metadata.json");

  // JSON middleware
  app.use(express.json({ limit: "50mb" }));

  const isHttpsRequest = (req: express.Request): boolean => {
    const xfProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    return Boolean(req.secure || xfProto === "https");
  };

  const getRequestHost = (req: express.Request): string => {
    const xfHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
    return (xfHost || String(req.headers.host || "")).toLowerCase();
  };

  const isSameOrigin = (req: express.Request): boolean => {
    const originHeader = req.headers.origin;
    if (!originHeader || typeof originHeader !== "string") return true;
    const reqHost = getRequestHost(req);
    if (!reqHost) return false;
    try {
      const originUrl = new URL(originHeader);
      return originUrl.host.toLowerCase() === reqHost;
    } catch {
      return false;
    }
  };

  // CORS Middleware: never expose wildcard CORS on cookie-authenticated /api/auth/* routes
  app.use((req, res, next) => {
    const isAuthRoute = req.path.startsWith("/api/auth");
    if (isAuthRoute) {
      if (req.headers.origin && isSameOrigin(req)) {
        res.header("Access-Control-Allow-Origin", String(req.headers.origin));
        res.header("Access-Control-Allow-Credentials", "true");
        res.header("Vary", "Origin");
      }
      res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
      res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    } else {
      res.header("Access-Control-Allow-Origin", "*");
      res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
      res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Ollama-Endpoint, X-ComfyUI-Endpoint, X-Target-URL, X-Target-API-Key, X-Target-Org-Id, X-Proxy-URL, X-Title, HTTP-Referer");
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Helper function to resolve primary and fallback target Ollama URLs
  const getOllamaTargets = (req: express.Request): { primary: string; fallback: string } => {
    const customEndpoint = req.headers["x-ollama-endpoint"] as string;
    let base = customEndpoint && customEndpoint.trim() ? customEndpoint.trim().replace(/\/$/, "") : "http://127.0.0.1:11434";

    if (base.includes("localhost")) {
      const primary = base.replace("://localhost", "://127.0.0.1");
      return { primary, fallback: base };
    } else if (base.includes("127.0.0.1")) {
      const fallback = base.replace("://127.0.0.1", "://localhost");
      return { primary: base, fallback };
    }

    return { primary: base, fallback: base };
  };

  // Health check endpoint for Express backend
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "ollama-chat-proxy" });
  });

  // -------------------------------------------------------------
  // LOCAL LAN ENCRYPTED ACCOUNT & SYNC API (scrypt + AES-256-GCM)
  // -------------------------------------------------------------
  const SESSION_COOKIE = "ollama_session";
  const getCookieValue = (req: express.Request, name: string): string | undefined => {
    const raw = req.headers.cookie;
    if (!raw) return undefined;
    for (const part of raw.split(";")) {
      const [k, ...rest] = part.trim().split("=");
      if (k === name) return decodeURIComponent(rest.join("="));
    }
    return undefined;
  };
  const setSessionCookie = (req: express.Request, res: express.Response, token: string) => {
    const maxAgeSec = 30 * 24 * 60 * 60;
    const attrs = isHttpsRequest(req)
      ? "HttpOnly; SameSite=None; Secure; Partitioned"
      : "HttpOnly; SameSite=Lax";
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; ${attrs}; Max-Age=${maxAgeSec}`
    );
  };
  const clearSessionCookie = (req: express.Request, res: express.Response) => {
    const attrs = isHttpsRequest(req)
      ? "HttpOnly; SameSite=None; Secure; Partitioned"
      : "HttpOnly; SameSite=Lax";
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; ${attrs}; Max-Age=0`);
  };

  // Enforce same-origin check on cookie-authenticated mutations when Origin header is present
  app.use("/api/auth", (req, res, next) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase()) && !isSameOrigin(req)) {
      res.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
    next();
  });

  app.get("/api/auth/accounts", (_req, res) => {
    res.json({ accounts: accountStore.listPublicUsers() });
  });

  app.get("/api/auth/me", (req, res) => {
    const token = getCookieValue(req, SESSION_COOKIE);
    const session = accountStore.getSession(token);
    if (!session) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, user: session.user });
  });

  app.post("/api/auth/register", (req, res) => {
    try {
      const { username, password, firstName, lastName, initialData } = req.body || {};
      const { user, token } = accountStore.register({
        username: String(username || ""),
        password: String(password || ""),
        firstName: firstName ? String(firstName) : undefined,
        lastName: lastName ? String(lastName) : undefined,
        initialData: initialData && typeof initialData === "object" ? initialData : {},
      });
      setSessionCookie(req, res, token);
      res.status(201).json({ user });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Registration failed." });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    try {
      const { username, password } = req.body || {};
      const { user, token } = accountStore.login({
        username: String(username || ""),
        password: String(password || ""),
      });
      setSessionCookie(req, res, token);
      res.json({ user });
    } catch (err: any) {
      res.status(401).json({ error: err.message || "Invalid credentials." });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = getCookieValue(req, SESSION_COOKIE);
    accountStore.logout(token);
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  app.get("/api/auth/data", (req, res) => {
    const token = getCookieValue(req, SESSION_COOKIE);
    const session = accountStore.getSession(token);
    if (!session) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    try {
      const data = accountStore.loadUserData(session.user.id, session.encryptionKey);
      res.json({ data });
    } catch (err: any) {
      res.status(500).json({ error: `Failed to decrypt account data: ${err.message}` });
    }
  });

  app.put("/api/auth/data", (req, res) => {
    const token = getCookieValue(req, SESSION_COOKIE);
    const session = accountStore.getSession(token);
    if (!session) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    try {
      accountStore.saveUserData(session.user.id, session.encryptionKey, req.body || {});
      res.json({ success: true, syncedAt: Date.now() });
    } catch (err: any) {
      res.status(500).json({ error: `Failed to encrypt account data: ${err.message}` });
    }
  });

  // Proxy endpoint for Ollama API
  app.all("/api/ollama/*", async (req, res) => {
    const { primary, fallback } = getOllamaTargets(req);
    const primaryCheck = validateProxyTargetUrl(primary);
    const fallbackCheck = validateProxyTargetUrl(fallback);
    if (!primaryCheck.ok || !fallbackCheck.ok) {
      res.status(400).json({ error: primaryCheck.ok ? (fallbackCheck as { error: string }).error : primaryCheck.error });
      return;
    }
    const subPath = req.params[0] || "";

    const headers: Record<string, string> = {
      "Content-Type": req.headers["content-type"] || "application/json",
    };

    const fetchOptions: RequestInit = {
      method: req.method,
      headers,
    };

    if (["POST", "PUT", "PATCH"].includes(req.method.toUpperCase()) && req.body) {
      fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    }

    let response: Response | null = null;
    let lastError: any = null;

    // Try primary target first
    try {
      response = await fetch(`${primary}/api/${subPath}`, fetchOptions);
    } catch (err: any) {
      lastError = err;
      // If primary failed and fallback is different, try fallback
      if (fallback !== primary) {
        try {
          response = await fetch(`${fallback}/api/${subPath}`, fetchOptions);
        } catch (err2: any) {
          lastError = err2;
        }
      }
    }

    if (response) {
      // Copy status
      res.status(response.status);

      // Copy relevant headers
      const contentType = response.headers.get("content-type");
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }

      // Stream or send text
      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        const text = await response.text();
        res.send(text);
      }
    } else {
      const errorMsg = lastError?.message || "Connection failed";
      const isRefused = errorMsg.includes("ECONNREFUSED") || errorMsg.includes("fetch failed");

      res.status(502).json({
        error: isRefused
          ? `Local Ollama server is not reachable at ${primary}. Please make sure 'ollama serve' is running.`
          : `Failed to connect to Ollama: ${errorMsg}`,
        code: isRefused ? "OLLAMA_NOT_RUNNING" : "CONNECTION_ERROR",
        details: errorMsg,
        hint: "Ensure local Ollama is running (`ollama serve`) or check endpoint settings.",
      });
    }
  });

  // Proxy endpoint for generic providers (OpenAI-compatible, Gemini, OpenRouter, vLLM, LM Studio)
  // Supports optional HTTP proxy via x-proxy-url header (e.g. http://127.0.0.1:12334)
  app.all("/api/provider-proxy", async (req, res) => {
    const targetUrl = req.headers["x-target-url"] as string;
    const targetApiKey = req.headers["x-target-api-key"] as string;
    const targetOrgId = req.headers["x-target-org-id"] as string;
    const proxyUrlRaw = ((req.headers["x-proxy-url"] as string) || process.env.HTTPS_PROXY || process.env.HTTP_PROXY || "").trim();

    if (!targetUrl) {
      res.status(400).json({ error: "Missing x-target-url header" });
      return;
    }

    const targetCheck = validateProxyTargetUrl(targetUrl);
    if (!targetCheck.ok) {
      res.status(400).json({ error: targetCheck.error });
      return;
    }

    const method = req.method.toUpperCase();
    const hasBody = ["POST", "PUT", "PATCH"].includes(method);
    const bodyString = hasBody && req.body
      ? (typeof req.body === "string" ? req.body : JSON.stringify(req.body))
      : undefined;

    const headers: Record<string, string> = {};
    if (hasBody) {
      headers["Content-Type"] = (req.headers["content-type"] as string) || "application/json";
      if (bodyString) headers["Content-Length"] = String(Buffer.byteLength(bodyString));
    }

    if (targetApiKey) {
      headers["Authorization"] = targetApiKey.startsWith("Bearer ") ? targetApiKey : `Bearer ${targetApiKey}`;
    }

    if (targetOrgId) {
      headers["OpenAI-Organization"] = targetOrgId;
    }

    if (req.headers["http-referer"]) {
      headers["HTTP-Referer"] = req.headers["http-referer"] as string;
    }
    if (req.headers["x-title"]) {
      headers["X-Title"] = req.headers["x-title"] as string;
    }

    // If an HTTP proxy is configured, tunnel HTTPS targets via CONNECT or forward HTTP targets directly
    if (proxyUrlRaw) {
      try {
        const target = targetCheck.url;
        const normalizedProxy = proxyUrlRaw.includes("://") ? proxyUrlRaw : `http://${proxyUrlRaw}`;
        const proxyCheck = validateProxyTargetUrl(normalizedProxy);
        if (!proxyCheck.ok) {
          res.status(400).json({ error: `Invalid proxy URL: ${proxyCheck.error}` });
          return;
        }
        const proxy = proxyCheck.url;
        const isTargetHttps = target.protocol === "https:";
        const targetPort = Number(target.port) || (isTargetHttps ? 443 : 80);
        const proxyPort = Number(proxy.port) || (proxy.protocol === "https:" ? 443 : 80);
        const proxyTransport = proxy.protocol === "https:" ? https : http;

        const proxyAuthHeader = proxy.username
          ? `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}`
          : undefined;

        const streamIncomingResponse = (upstreamRes: http.IncomingMessage) => {
          res.status(upstreamRes.statusCode || 502);
          const contentType = upstreamRes.headers["content-type"];
          if (contentType) res.setHeader("Content-Type", contentType);
          upstreamRes.pipe(res);
        };

        if (isTargetHttps) {
          const connectHeaders: Record<string, string> = {
            Host: `${target.hostname}:${targetPort}`,
          };
          if (proxyAuthHeader) connectHeaders["Proxy-Authorization"] = proxyAuthHeader;

          const connectReq = proxyTransport.request({
            hostname: proxy.hostname,
            port: proxyPort,
            method: "CONNECT",
            path: `${target.hostname}:${targetPort}`,
            headers: connectHeaders,
          });

          connectReq.on("connect", (connectRes, socket) => {
            if (connectRes.statusCode !== 200) {
              socket.destroy();
              if (!res.headersSent) {
                res.status(502).json({
                  error: `Proxy CONNECT failed with HTTP ${connectRes.statusCode}`,
                });
              }
              return;
            }

            const upstreamReq = https.request(
              {
                hostname: target.hostname,
                port: targetPort,
                path: `${target.pathname}${target.search}`,
                method,
                headers,
                agent: false,
                createConnection: () =>
                  tls.connect({
                    socket,
                    servername: target.hostname,
                  }),
              },
              streamIncomingResponse
            );

            upstreamReq.on("error", (err) => {
              if (!res.headersSent) {
                res.status(502).json({ error: `Proxied request failed: ${err.message}` });
              }
            });

            if (bodyString) upstreamReq.write(bodyString);
            upstreamReq.end();
          });

          connectReq.on("error", (err) => {
            if (!res.headersSent) {
              res.status(502).json({
                error: `Failed to connect to proxy ${proxyUrlRaw}: ${err.message}`,
              });
            }
          });

          connectReq.end();
          return;
        } else {
          const reqHeaders: Record<string, string> = { ...headers, Host: target.host };
          if (proxyAuthHeader) reqHeaders["Proxy-Authorization"] = proxyAuthHeader;
          const upstreamReq = proxyTransport.request(
            {
              hostname: proxy.hostname,
              port: proxyPort,
              path: target.href,
              method,
              headers: reqHeaders,
            },
            streamIncomingResponse
          );
          upstreamReq.on("error", (err) => {
            if (!res.headersSent) {
              res.status(502).json({ error: `Proxied HTTP request failed: ${err.message}` });
            }
          });
          if (bodyString) upstreamReq.write(bodyString);
          upstreamReq.end();
          return;
        }
      } catch (err: any) {
        res.status(400).json({ error: `Invalid proxy or target URL: ${err.message}` });
        return;
      }
    }

    const fetchOptions: RequestInit = {
      method: req.method,
      headers,
    };

    if (bodyString) {
      fetchOptions.body = bodyString;
    }

    try {
      const response = await fetch(targetUrl, fetchOptions);
      res.status(response.status);

      const contentType = response.headers.get("content-type");
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        const text = await response.text();
        res.send(text);
      }
    } catch (err: any) {
      res.status(502).json({
        error: `Failed to connect to provider endpoint at ${targetUrl}: ${err.message}`,
        details: err.message,
      });
    }
  });

  // Helper function to resolve ComfyUI target URLs
  const getComfyTargets = (req: express.Request): { primary: string; fallback: string } => {
    const customEndpoint = req.headers["x-comfyui-endpoint"] as string;
    let base = customEndpoint && customEndpoint.trim() ? customEndpoint.trim().replace(/\/$/, "") : "http://127.0.0.1:8188";

    if (base.includes("localhost")) {
      const primary = base.replace("://localhost", "://127.0.0.1");
      return { primary, fallback: base };
    } else if (base.includes("127.0.0.1")) {
      const fallback = base.replace("://127.0.0.1", "://localhost");
      return { primary: base, fallback };
    }

    return { primary: base, fallback: base };
  };

  // SSE proxy bridging ComfyUI's /ws endpoint to avoid browser 403 host/origin mismatch
  app.get("/api/comfyui-progress", (req, res) => {
    const clientId = String(req.query.clientId || "").trim();
    const rawEndpoint = String(req.query.endpoint || req.headers["x-comfyui-endpoint"] || "http://127.0.0.1:8188")
      .trim()
      .replace(/\/+$/, "");

    if (!clientId) {
      res.status(400).json({ error: "Missing clientId query parameter" });
      return;
    }

    const normalizedEndpoint = rawEndpoint.includes("://") ? rawEndpoint : `http://${rawEndpoint}`;
    const targetCheck = validateProxyTargetUrl(normalizedEndpoint, { allowWs: true });
    if (!targetCheck.ok) {
      res.status(400).json({ error: targetCheck.error || "Invalid ComfyUI endpoint URL" });
      return;
    }
    const target = targetCheck.url;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const isHttps = target.protocol === "https:" || target.protocol === "wss:";
    const transport = isHttps ? https : http;
    const wsKey = crypto.randomBytes(16).toString("base64");
    const wsPath = `${target.pathname.replace(/\/+$/, "")}/ws?clientId=${encodeURIComponent(clientId)}`;
    const originHeader = `${isHttps ? "https" : "http"}://${target.host}`;

    let closed = false;
    let socketRef: any = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (socketRef) {
        try { socketRef.destroy(); } catch {}
        socketRef = null;
      }
      if (!res.writableEnded) {
        try { res.end(); } catch {}
      }
    };

    const wsReq = transport.request({
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: wsPath,
      method: "GET",
      headers: {
        Host: target.host,
        Origin: originHeader,
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Key": wsKey,
        "Sec-WebSocket-Version": "13",
      },
    });

    wsReq.on("upgrade", (_wsRes, socket, head) => {
      socketRef = socket;
      if (closed) {
        try { socket.destroy(); } catch {}
        return;
      }

      let buffer: Buffer = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);

      const parseFrames = () => {
        while (buffer.length >= 2) {
          const byte1 = buffer[0];
          const byte2 = buffer[1];
          const opcode = byte1 & 0x0f;
          const isMasked = (byte2 & 0x80) !== 0;
          let payloadLen = byte2 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (buffer.length < 4) return;
            payloadLen = buffer.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (buffer.length < 10) return;
            payloadLen = Number(buffer.readBigUInt64BE(2));
            offset = 10;
          }

          const maskBytes = isMasked ? 4 : 0;
          if (buffer.length < offset + maskBytes + payloadLen) return;

          const payload = Buffer.from(buffer.subarray(offset + maskBytes, offset + maskBytes + payloadLen));
          if (isMasked) {
            const mask = buffer.subarray(offset, offset + 4);
            for (let i = 0; i < payload.length; i++) {
              payload[i] ^= mask[i % 4];
            }
          }

          buffer = buffer.subarray(offset + maskBytes + payloadLen);

          if (opcode === 0x08) {
            // Close frame
            cleanup();
            return;
          } else if (opcode === 0x09) {
            // Ping -> reply with masked Pong (RFC 6455 control frames max 125 bytes)
            if (payload.length <= 125) {
              const pongMask = crypto.randomBytes(4);
              const pongHeader = Buffer.from([0x8a, 0x80 | payload.length]);
              const maskedPong = Buffer.alloc(payload.length);
              for (let i = 0; i < payload.length; i++) {
                maskedPong[i] = payload[i] ^ pongMask[i % 4];
              }
              try {
                socket.write(Buffer.concat([pongHeader, pongMask, maskedPong]));
              } catch {}
            }
          } else if (opcode === 0x01) {
            // Text frame -> forward ComfyUI JSON event over SSE
            const text = payload.toString("utf8");
            if (!res.writableEnded) {
              res.write(`data: ${text}\n\n`);
            }
          }
          // Binary frames (0x02, preview images) are intentionally skipped for lightweight progress
        }
      };

      parseFrames();
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        parseFrames();
      });
      socket.on("close", cleanup);
      socket.on("error", cleanup);
    });

    wsReq.on("error", (err) => {
      if (!res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
      }
      cleanup();
    });

    wsReq.on("response", (wsRes) => {
      if (!res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ status: wsRes.statusCode })}\n\n`);
      }
      cleanup();
    });

    wsReq.end();
    res.on("close", cleanup);
  });

  // Proxy endpoint for ComfyUI API
  app.all("/api/comfyui/*", async (req, res) => {
    const { primary, fallback } = getComfyTargets(req);
    const primaryCheck = validateProxyTargetUrl(primary);
    const fallbackCheck = validateProxyTargetUrl(fallback);
    if (!primaryCheck.ok || !fallbackCheck.ok) {
      res.status(400).json({ error: primaryCheck.ok ? (fallbackCheck as { error: string }).error : primaryCheck.error });
      return;
    }
    const subPath = req.params[0] || "";
    // Extract query string from original URL
    const qIndex = req.originalUrl.indexOf("?");
    const queryString = qIndex !== -1 ? req.originalUrl.slice(qIndex) : "";

    const headers: Record<string, string> = {};
    const reqContentType = req.headers["content-type"] as string;
    if (reqContentType) {
      headers["Content-Type"] = reqContentType;
    }

    const fetchOptions: RequestInit = {
      method: req.method,
      headers,
    };

    if (["POST", "PUT", "PATCH"].includes(req.method.toUpperCase())) {
      if (reqContentType && reqContentType.includes("multipart/form-data")) {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(chunk);
        }
        fetchOptions.body = Buffer.concat(chunks);
        (fetchOptions as any).duplex = "half";
      } else if (req.body) {
        fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      }
    }

    let response: Response | null = null;
    let lastError: any = null;

    try {
      response = await fetch(`${primary}/${subPath}${queryString}`, fetchOptions);
    } catch (err: any) {
      lastError = err;
      if (fallback !== primary) {
        try {
          response = await fetch(`${fallback}/${subPath}${queryString}`, fetchOptions);
        } catch (err2: any) {
          lastError = err2;
        }
      }
    }

    if (response) {
      res.status(response.status);
      const contentType = response.headers.get("content-type");
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        const text = await response.text();
        res.send(text);
      }
    } else {
      const errorMsg = lastError?.message || "Connection failed";
      res.status(502).json({
        error: `ComfyUI service is not reachable at ${primary}. Please ensure ComfyUI is running on port 8188.`,
        code: "COMFYUI_NOT_RUNNING",
        details: errorMsg,
      });
    }
  });

  // Service Management Endpoints
  app.get("/api/services/status", async (req, res) => {
    const customOllama = req.headers["x-ollama-endpoint"] as string;
    const customComfy = req.headers["x-comfyui-endpoint"] as string;

    if (customOllama) {
      const check = validateProxyTargetUrl(customOllama.replace(/\/$/, ""));
      if (check.ok) serviceManager.ollamaUrl = customOllama.replace(/\/$/, "");
    }
    if (customComfy) {
      const check = validateProxyTargetUrl(customComfy.replace(/\/$/, ""));
      if (check.ok) serviceManager.comfyUrl = customComfy.replace(/\/$/, "");
    }

    const ollama = await serviceManager.getOllamaStatus();
    const comfyui = await serviceManager.getComfyStatus();
    res.json({ ollama, comfyui });
  });

  app.post("/api/services/ollama/start", async (_req, res) => {
    const result = await serviceManager.startOllama();
    res.json(result);
  });

  app.post("/api/services/ollama/stop", async (_req, res) => {
    const result = await serviceManager.stopOllama();
    res.json(result);
  });

  app.post("/api/services/comfyui/start", async (_req, res) => {
    const result = await serviceManager.startComfy();
    res.json(result);
  });

  app.post("/api/services/comfyui/stop", async (_req, res) => {
    const result = await serviceManager.stopComfy();
    res.json(result);
  });

  // Persistent Media & Image Storage Endpoints (Dedicated 'data/media' directory)
  app.post("/api/media", async (req, res) => {
    try {
      const { dataUrl, filename, metadata } = req.body;
      if (!dataUrl || typeof dataUrl !== "string") {
        res.status(400).json({ error: "Missing or invalid dataUrl" });
        return;
      }

      const match = dataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: "Invalid base64 data format" });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const ext = SAFE_IMAGE_MIME_TO_EXT[mimeType];
      if (!ext) {
        res.status(400).json({ error: "Unsupported image MIME type" });
        return;
      }

      const mediaId = `media-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
      const filePath = resolveConfinedPath(MEDIA_DIR, mediaId);
      if (!filePath) {
        res.status(400).json({ error: "Invalid media path" });
        return;
      }
      const buffer = Buffer.from(match[2], "base64");
      if (buffer.length === 0) {
        res.status(400).json({ error: "Empty image payload" });
        return;
      }

      fs.writeFileSync(filePath, buffer);

      // Persist metadata atomically if supplied
      if (metadata && typeof metadata === "object") {
        let metaStore: Record<string, any> = {};
        try {
          if (fs.existsSync(METADATA_FILE)) {
            metaStore = JSON.parse(fs.readFileSync(METADATA_FILE, "utf-8"));
          }
        } catch {}
        metaStore[mediaId] = {
          ...metadata,
          id: mediaId,
          filename: filename || mediaId,
          createdAt: Date.now(),
        };
        writeJsonAtomic(METADATA_FILE, metaStore);
      }

      res.json({
        id: mediaId,
        url: `/api/media/${mediaId}`,
        filename: filename || mediaId,
        metadata: metadata || null,
      });
    } catch (err: any) {
      res.status(500).json({ error: `Failed to save media: ${err.message}` });
    }
  });

  app.get("/api/media/:id", (req, res) => {
    let filePath = resolveConfinedPath(MEDIA_DIR, req.params.id);

    if (!filePath || !fs.existsSync(filePath)) {
      // Fallback check in IMAGES_DIR
      filePath = resolveConfinedPath(IMAGES_DIR, req.params.id);
    }

    if (filePath && fs.existsSync(filePath)) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = EXT_TO_IMAGE_MIME[ext] || "application/octet-stream";
      res.setHeader("Content-Type", mime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.status(404).json({ error: "Media not found" });
    }
  });

  app.get("/api/media-metadata", (_req, res) => {
    try {
      if (fs.existsSync(METADATA_FILE)) {
        const metaStore = JSON.parse(fs.readFileSync(METADATA_FILE, "utf-8"));
        res.json(metaStore);
      } else {
        res.json({});
      }
    } catch {
      res.json({});
    }
  });

  // Persistent Generated Image Storage Endpoints (Backward Compatibility)
  app.post("/api/generated-images", async (req, res) => {
    try {
      const { dataUrl, filename } = req.body;
      if (!dataUrl || typeof dataUrl !== "string") {
        res.status(400).json({ error: "Missing or invalid dataUrl" });
        return;
      }

      const match = dataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: "Invalid base64 data format" });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const ext = SAFE_IMAGE_MIME_TO_EXT[mimeType];
      if (!ext) {
        res.status(400).json({ error: "Unsupported image MIME type" });
        return;
      }

      const imageId = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
      const filePath = resolveConfinedPath(IMAGES_DIR, imageId);
      if (!filePath) {
        res.status(400).json({ error: "Invalid image path" });
        return;
      }
      const buffer = Buffer.from(match[2], "base64");
      if (buffer.length === 0) {
        res.status(400).json({ error: "Empty image payload" });
        return;
      }

      fs.writeFileSync(filePath, buffer);
      res.json({
        id: imageId,
        url: `/api/generated-images/${imageId}`,
        filename: filename || imageId,
      });
    } catch (err: any) {
      res.status(500).json({ error: `Failed to save image: ${err.message}` });
    }
  });

  app.get("/api/generated-images/:id", (req, res) => {
    let filePath = resolveConfinedPath(IMAGES_DIR, req.params.id);

    if (!filePath || !fs.existsSync(filePath)) {
      filePath = resolveConfinedPath(MEDIA_DIR, req.params.id);
    }

    if (filePath && fs.existsSync(filePath)) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = EXT_TO_IMAGE_MIME[ext] || "application/octet-stream";
      res.setHeader("Content-Type", mime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.status(404).json({ error: "Image not found" });
    }
  });

  // Setup Vite middleware in dev or static files in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
      plugins: [
        {
          name: "disable-hmr-client-ws",
          enforce: "post",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              return code.replace(
                "transport.connect(createHMRHandler(handleMessage));",
                "/* HMR WebSocket disabled in middleware mode */"
              );
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Start listening on 0.0.0.0 so the server is accessible in container environments.
  // Automatically try the next port if the preferred port (default 3000) is already in use.
  const HOST = process.env.HOST || "0.0.0.0";
  const PREFERRED_PORT = Number(process.env.PORT) || PORT;

  const listenWithFallback = (port: number, maxAttempts = 20) => {
    const server = app.listen(port, HOST, () => {
      console.log(`Ollama Chat server running on http://${HOST}:${port}`);
    });

    server.on("error", (err: any) => {
      if (err?.code === "EADDRINUSE" && maxAttempts > 1) {
        const nextPort = port + 1;
        console.warn(`Port ${port} is already in use, trying port ${nextPort}...`);
        listenWithFallback(nextPort, maxAttempts - 1);
      } else {
        console.error("Server error:", err);
      }
    });
  };

  listenWithFallback(PREFERRED_PORT);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
