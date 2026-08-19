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
    // nodemailer's own defaults run into multiple minutes before giving up.
    // On a host that silently drops outbound SMTP (rather than actively
    // refusing it — some free tiers do this as an anti-abuse measure), that
    // makes every send look hung instead of cleanly failing. 10s is generous
    // for reaching an SMTP server that's actually reachable.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });

  transporterCache.set(sender.id, transporter);
  return transporter;
}
