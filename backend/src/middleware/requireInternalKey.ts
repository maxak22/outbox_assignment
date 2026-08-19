import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

/**
 * Gate for every route except /api/health. The browser never calls this API
 * directly — the frontend's Next.js server (app/api/backend/[...path]/route.ts)
 * checks the NextAuth session and only then forwards the request here with
 * this header attached server-side, so it never reaches client JS. A request
 * missing or mismatching the key is rejected before touching Prisma/BullMQ.
 */
export function requireInternalKey(req: Request, res: Response, next: NextFunction) {
  const key = req.header("x-internal-api-key");

  if (!key || key !== env.INTERNAL_API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
}
