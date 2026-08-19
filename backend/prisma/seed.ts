import nodemailer from "nodemailer";
import { PrismaClient } from "@prisma/client";
import "dotenv/config";

const prisma = new PrismaClient();

async function main() {
  let user = process.env.ETHEREAL_USER;
  let pass = process.env.ETHEREAL_PASS;

  if (!user || !pass) {
    console.log("ETHEREAL_USER/ETHEREAL_PASS not set — generating a fresh Ethereal test account...");
    const testAccount = await nodemailer.createTestAccount();
    user = testAccount.user;
    pass = testAccount.pass;
    console.log("\nGenerated Ethereal credentials — copy these into backend/.env so they're stable across restarts:");
    console.log(`  ETHEREAL_USER=${user}`);
    console.log(`  ETHEREAL_PASS=${pass}\n`);
  }

  const sender = await prisma.sender.upsert({
    where: { email: user },
    update: { smtpUser: user, smtpPass: pass },
    create: {
      name: "Email Scheduler",
      email: user,
      smtpHost: "smtp.ethereal.email",
      smtpPort: 587,
      smtpUser: user,
      smtpPass: pass,
    },
  });

  console.log(`Seeded Sender ${sender.id} (${sender.email})`);
  console.log("Sent mail previews for this account: https://ethereal.email/messages");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
