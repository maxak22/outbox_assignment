import { prisma } from "../src/lib/prisma.js";

export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "EmailJob", "Batch" RESTART IDENTITY CASCADE');
}

export async function ensureTestSender() {
  return prisma.sender.upsert({
    where: { email: "sender@ethereal.email" },
    update: {},
    create: {
      name: "Test Sender",
      email: "sender@ethereal.email",
      smtpHost: "smtp.ethereal.email",
      smtpPort: 587,
      smtpUser: "sender@ethereal.email",
      smtpPass: "dummy",
    },
  });
}
