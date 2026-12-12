import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { serverEnv } from "@/env/server";
import type { EmailContent } from "./email-templates";

export interface Mail extends EmailContent {
  to: string;
}

let transporter: Transporter | undefined;

export async function sendMail(mail: Mail): Promise<void> {
  const env = serverEnv();
  if (!env.SMTP_URL) {
    // Only reachable outside production (enforced in env/server.ts): lets a
    // developer follow verification and reset links without an SMTP account.
    console.info(JSON.stringify({ level: "info", scope: "mail.dev", to: mail.to, subject: mail.subject, text: mail.text }));
    return;
  }
  transporter ??= nodemailer.createTransport(env.SMTP_URL);
  await transporter.sendMail({ from: env.MAIL_FROM, ...mail });
}
