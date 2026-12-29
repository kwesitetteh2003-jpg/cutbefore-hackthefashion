import type { Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ClothsyApiError,
  createTryOnJob,
  getApiMode,
  getTryOnJobStatus,
  uploadImageToClothsy,
} from "./clothsy";

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function cutBeforeApiPlugin(): Plugin {
  return {
    name: "cutbefore-api-middleware",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        const url = new URL(req.url, "http://localhost");

        try {
          if (url.pathname === "/api/status" && req.method === "GET") {
            return sendJson(res, 200, getApiMode());
          }

          if (url.pathname === "/api/upload" && req.method === "POST") {
            const body = await readJsonBody(req);
            const dataUrl = String(body.dataUrl || "");
            const filename = String(body.filename || "photo.jpg");
            const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
            if (!match) {
              return sendJson(res, 400, { code: "INVALID_DATA_URL", error: "Expected a base64 JPEG or PNG image." });
            }
            const mimeType = match[1];
            const bytes = new Uint8Array(Buffer.from(match[2], "base64"));
            const result = await uploadImageToClothsy(bytes, mimeType, filename);
            return sendJson(res, 201, result);
          }

          if (url.pathname === "/api/tryon" && req.method === "POST") {
            const body = await readJsonBody(req);
            const job = await createTryOnJob({
              personImageId: typeof body.personImageId === "string" ? body.personImageId : undefined,
              personImageUrl: typeof body.personImageUrl === "string" ? body.personImageUrl : undefined,
              garmentImageId: typeof body.garmentImageId === "string" ? body.garmentImageId : undefined,
              garmentImageUrl: typeof body.garmentImageUrl === "string" ? body.garmentImageUrl : undefined,
              garmentSlug: typeof body.garmentSlug === "string" ? body.garmentSlug : undefined,
              title: typeof body.title === "string" ? body.title : undefined,
              consent: body.consent === true,
              idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
            });
            return sendJson(res, job.cached ? 200 : 202, job);
          }

          if (url.pathname === "/api/tryon-status" && req.method === "GET") {
            const id = url.searchParams.get("id") || "";
            const key = url.searchParams.get("key") || undefined;
            const status = await getTryOnJobStatus(id, key);
            return sendJson(res, 200, status);
          }

          return sendJson(res, 404, { code: "NOT_FOUND", error: "Unknown API route." });
        } catch (err) {
          if (err instanceof ClothsyApiError) {
            return sendJson(res, err.status, {
              code: err.code,
              error: err.message,
              retryAfterSeconds: err.retryAfterSeconds,
            });
          }
          return sendJson(res, 500, {
            code: "INTERNAL_ERROR",
            error: err instanceof Error ? err.message : "Unexpected server error.",
          });
        }
      });
    },
  };
}
