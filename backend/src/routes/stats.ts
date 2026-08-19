import { Router } from "express";
import { prisma } from "../lib/prisma.js";

export const statsRouter = Router();

statsRouter.get("/", async (_req, res) => {
  const counts = await prisma.emailJob.groupBy({
    by: ["status"],
    _count: { status: true },
  });

  const result = { pending: 0, scheduled: 0, sent: 0, failed: 0 };
  for (const row of counts) {
    result[row.status] = row._count.status;
  }

  res.json(result);
});
