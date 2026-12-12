import "server-only";

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const htmlEscapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Names and links come from users or request data, so every value placed in
// the HTML body is escaped; nothing is ever inserted as markup.
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => htmlEscapes[char] ?? char);
}

// Only http(s) links are placed in href, so a crafted value cannot become a javascript: URL.
function assertWebUrl(url: string): string {
  const protocol = new URL(url).protocol;
  if (protocol !== "https:" && protocol !== "http:") throw new Error(`Refusing ${protocol} link in email`);
  return url;
}

export function actionEmail(params: {
  subject: string;
  recipientName: string;
  intro: string;
  actionLabel: string;
  url: string;
}): EmailContent {
  const url = assertWebUrl(params.url);
  const text = `Hello ${params.recipientName},\n\n${params.intro}\n\n${params.actionLabel}: ${url}`;
  const html = [
    `<p>Hello ${escapeHtml(params.recipientName)},</p>`,
    `<p>${escapeHtml(params.intro)}</p>`,
    `<p><a href="${escapeHtml(url)}">${escapeHtml(params.actionLabel)}</a></p>`,
  ].join("\n");
  return { subject: params.subject, text, html };
}
