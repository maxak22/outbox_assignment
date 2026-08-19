import nodemailer, { type Transporter } from "nodemailer";

export interface SenderCredentials {
  id: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
}

// One transporter per sender, reused across sends. There's only ever one
// Sender row in this project, but caching by id keeps this correct if more
// are added later.
const transporterCache = new Map<string, Transporter>();

export function getTransporter(sender: SenderCredentials): Transporter {
  const cached = transporterCache.get(sender.id);
  if (cached) return cached;

  const transporter = nodemailer.createTransport({
    host: sender.smtpHost,
    port: sender.smtpPort,
    secure: sender.smtpPort === 465,
    auth: {
      user: sender.smtpUser,
      pass: sender.smtpPass,
    },
  });

  transporterCache.set(sender.id, transporter);
  return transporter;
}
