import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { scheduleRouter } from "./routes/schedule.js";
import { emailsRouter } from "./routes/emails.js";
import { healthRouter } from "./routes/health.js";
import { statsRouter } from "./routes/stats.js";
import { requireInternalKey } from "./middleware/requireInternalKey.js";

export const app = express();

app.use(cors({ origin: env.FRONTEND_ORIGIN }));
// Higher limit than the express default to comfortably fit a 1000+
// recipient CSV/text blob in one request body.
app.use(express.json({ limit: "5mb" }));

// /api/health stays open (infra/uptime checks); everything else requires
// the shared internal key — see requireInternalKey.ts for why.
app.use("/api/health", healthRouter);
app.use("/api/schedule", requireInternalKey, scheduleRouter);
app.use("/api/emails", requireInternalKey, emailsRouter);
app.use("/api/stats", requireInternalKey, statsRouter);

app.use((req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
