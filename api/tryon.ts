import type { IncomingMessage, ServerResponse } from "node:http";
import { ClothsyApiError, createTryOnJob } from "../server/clothsy.js";

export default async function handler(req: IncomingMessage & { body?: Record<string, unknown> }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ code: "METHOD_NOT_ALLOWED", error: "Use POST." }));
  }
  try {
    const body = req.body ?? {};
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
    res.statusCode = job.cached ? 200 : 202;
    res.end(JSON.stringify(job));
  } catch (err) {
    if (err instanceof ClothsyApiError) {
      res.statusCode = err.status;
      return res.end(JSON.stringify({ code: err.code, error: err.message, retryAfterSeconds: err.retryAfterSeconds }));
    }
    res.statusCode = 500;
    res.end(JSON.stringify({ code: "INTERNAL_ERROR", error: "Could not start try-on." }));
  }
}
