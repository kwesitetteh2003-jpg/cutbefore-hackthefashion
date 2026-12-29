import type { IncomingMessage, ServerResponse } from "node:http";
import { ClothsyApiError, getTryOnJobStatus } from "../server/clothsy.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ code: "METHOD_NOT_ALLOWED", error: "Use GET." }));
  }
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const id = url.searchParams.get("id") || "";
    const key = url.searchParams.get("key") || undefined;
    const status = await getTryOnJobStatus(id, key);
    res.statusCode = 200;
    res.end(JSON.stringify(status));
  } catch (err) {
    if (err instanceof ClothsyApiError) {
      res.statusCode = err.status;
      return res.end(JSON.stringify({ code: err.code, error: err.message, retryAfterSeconds: err.retryAfterSeconds }));
    }
    res.statusCode = 500;
    res.end(JSON.stringify({ code: "INTERNAL_ERROR", error: "Could not read try-on status." }));
  }
}
