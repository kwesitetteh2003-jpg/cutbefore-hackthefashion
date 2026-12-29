import type { IncomingMessage, ServerResponse } from "node:http";
import { ClothsyApiError, uploadImageToClothsy } from "../server/clothsy.js";

export default async function handler(req: IncomingMessage & { body?: Record<string, unknown> }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ code: "METHOD_NOT_ALLOWED", error: "Use POST." }));
  }
  try {
    const body = req.body ?? {};
    const dataUrl = String(body.dataUrl || "");
    const filename = String(body.filename || "photo.jpg");
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      res.statusCode = 400;
      return res.end(JSON.stringify({ code: "INVALID_DATA_URL", error: "Expected a base64 JPEG or PNG image." }));
    }
    const bytes = new Uint8Array(Buffer.from(match[2], "base64"));
    const result = await uploadImageToClothsy(bytes, match[1], filename);
    res.statusCode = 201;
    res.end(JSON.stringify(result));
  } catch (err) {
    if (err instanceof ClothsyApiError) {
      res.statusCode = err.status;
      return res.end(JSON.stringify({ code: err.code, error: err.message, retryAfterSeconds: err.retryAfterSeconds }));
    }
    res.statusCode = 500;
    res.end(JSON.stringify({ code: "INTERNAL_ERROR", error: "Image upload failed." }));
  }
}
