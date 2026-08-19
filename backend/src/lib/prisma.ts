import { PrismaClient } from "@prisma/client";

// Single shared Prisma client for the process (API server, worker, and
// scripts each create their own process-level singleton via this module).
export const prisma = new PrismaClient();
