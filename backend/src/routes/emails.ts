import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import type { EmailJobStatus } from "@prisma/client";

export const emailsRouter = Router();

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(query.pageSize ?? "20"), 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

emailsRouter.get("/scheduled", async (req, res) => {
  const { page, pageSize, skip, take } = parsePagination(req.query as Record<string, unknown>);

  const where = { status: { in: ["pending", "scheduled"] as EmailJobStatus[] } };

  const [data, total] = await Promise.all([
    prisma.emailJob.findMany({
      where,
      orderBy: { scheduledAt: "asc" },
      skip,
      take,
      include: { batch: { select: { subject: true } } },
    }),
    prisma.emailJob.count({ where }),
  ]);

  res.json({ data, page, pageSize, total });
});

emailsRouter.get("/sent", async (req, res) => {
  const { page, pageSize, skip, take } = parsePagination(req.query as Record<string, unknown>);

  const where = { status: { in: ["sent", "failed"] as EmailJobStatus[] } };

  const [data, total] = await Promise.all([
    prisma.emailJob.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take,
      include: { batch: { select: { subject: true } } },
    }),
    prisma.emailJob.count({ where }),
  ]);

  res.json({ data, page, pageSize, total });
});
