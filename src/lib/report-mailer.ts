import nodemailer from "nodemailer";
import type { MetricItem } from "@/lib/reports-engine";

export type AttachmentInput = {
  filename: string;
  contentBase64: string;
  contentType: string;
};

export type SendReportEmailBody = {
  to: string[];
  subject: string;
  message?: string;
  reportTitle: string;
  periodLabel: string;
  filterLabel?: string;
  senderName?: string;
  senderEmail?: string;
  metrics?: MetricItem[];
  attachments?: AttachmentInput[];
};

export type DispatchEmailResult = {
  ok: boolean;
  mode: "smtp" | "unconfigured" | "error";
  recipients: string[];
  previewUrl?: string | null;
  error?: string;
  statusCode: number;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let cachedSmtpPool: {
  key: string;
  transporter: ReturnType<typeof nodemailer.createTransport>;
} | null = null;

function getPooledSmtpTransporter(
  host: string,
  port: number,
  user: string,
  pass: string
) {
  const key = `${host}:${port}:${user}`;
  if (cachedSmtpPool && cachedSmtpPool.key === key) {
    return cachedSmtpPool.transporter;
  }
  const transporter = nodemailer.createTransport({
    pool: true,
    maxConnections: 2,
    maxMessages: 25,
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });
  cachedSmtpPool = { key, transporter };
  return transporter;
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildCorporateEmailHtml(
  body: SendReportEmailBody,
  attachmentNames: string[]
): string {
  const metrics = body.metrics || [];
  const metricsHtml =
    metrics.length > 0
      ? `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:10px 0;margin:18px -10px;">
          <tr>
            ${metrics
              .map(
                (m) => `<td width="${Math.floor(
                  100 / metrics.length
                )}%" valign="top" style="border:1px solid #e2e8f0;background:#ffffff;padding:14px 14px;border-radius:10px;box-shadow:0 1px 2px rgba(15,23,42,0.04);">
                  <div style="font-size:11px;color:#64748b;font-weight:600;line-height:1.3;">${escapeHtml(
                    m.label
                  )}</div>
                  <div style="font-size:18px;color:#0f172a;font-weight:700;margin-top:8px;">${escapeHtml(
                    m.value
                  )}</div>
                </td>`
              )
              .join("")}
          </tr>
        </table>`
      : "";

  const customMsgHtml = body.message?.trim()
    ? `<div style="background:#ffffff;border:1px solid #e2e8f0;border-left:4px solid #1e3e62;border-radius:8px;padding:14px 16px;margin:16px 0;color:#1e293b;font-size:13.5px;line-height:1.55;white-space:pre-line;">${escapeHtml(
        body.message.trim()
      )}</div>`
    : "";

  const attachmentsListHtml =
    attachmentNames.length > 0
      ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin-top:16px;">
          <div style="font-size:11.5px;font-weight:700;color:#1e3e62;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">
            Archivos Anexados en este Correo (${attachmentNames.length})
          </div>
          ${attachmentNames
            .map(
              (name) =>
                `<div style="font-size:12.5px;color:#334155;padding:3px 0;">📎 <strong>${escapeHtml(
                  name
                )}</strong></div>`
            )
            .join("")}
        </div>`
      : "";

  return `
    <div style="background:#f1f5f9;padding:24px 12px;font-family:'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;">
      <div style="max-width:680px;margin:0 auto;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;background:#f8fafc;">
        <div style="background:#1e3e62;color:#ffffff;padding:22px 26px;">
          <div style="font-size:11px;opacity:0.85;letter-spacing:0.08em;text-transform:uppercase;font-weight:600;">
            LEBAREF · Servicio de Mantenimiento General
          </div>
          <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;letter-spacing:-0.01em;">
            ${escapeHtml(body.reportTitle || "Reporte Ejecutivo")}
          </h2>
        </div>

        <div style="padding:22px 26px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="font-size:12.5px;color:#475569;margin-bottom:8px;">
            <tr>
              <td style="padding:2px 0;"><strong>Periodo:</strong> ${escapeHtml(
                body.periodLabel || "Todo el historial"
              )}</td>
              <td align="right" style="padding:2px 0;">${
                body.filterLabel
                  ? `<strong>Filtro:</strong> ${escapeHtml(body.filterLabel)}`
                  : ""
              }</td>
            </tr>
            ${
              body.senderName || body.senderEmail
                ? `<tr>
                    <td colspan="2" style="padding:4px 0 0;">
                      <strong>Emitido por:</strong> ${escapeHtml(
                        body.senderName || ""
                      )} ${
                    body.senderEmail ? `(${escapeHtml(body.senderEmail)})` : ""
                  }
                    </td>
                  </tr>`
                : ""
            }
          </table>

          ${metricsHtml}
          ${customMsgHtml}
          ${attachmentsListHtml}

          <div style="font-size:11.5px;color:#64748b;margin-top:22px;border-top:1px solid #e2e8f0;padding-top:12px;text-align:center;">
            Reporte generado desde el Módulo de Reportes · Portal Administrativo LEBAREF
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function dispatchCorporateReportEmail(
  body: SendReportEmailBody
): Promise<DispatchEmailResult> {
  const rawList = Array.isArray(body.to) ? body.to : [];
  const recipients = Array.from(
    new Set(
      rawList
        .map((e) => String(e || "").trim().toLowerCase())
        .filter(Boolean)
    )
  );

  if (recipients.length === 0) {
    return {
      ok: false,
      mode: "error",
      recipients: [],
      error: "Debes indicar al menos un correo destinatario.",
      statusCode: 400,
    };
  }

  if (recipients.length > 4) {
    return {
      ok: false,
      mode: "error",
      recipients,
      error:
        "Solo se permite enviar a tu correo y hasta 3 destinatarios adicionales (máximo 4 en total).",
      statusCode: 400,
    };
  }

  const invalidEmail = recipients.find((e) => !EMAIL_REGEX.test(e));
  if (invalidEmail) {
    return {
      ok: false,
      mode: "error",
      recipients,
      error: `El correo "${invalidEmail}" no tiene un formato válido.`,
      statusCode: 400,
    };
  }

  const mailAttachments = (body.attachments || []).map((att) => ({
    filename: att.filename,
    content: Buffer.from(att.contentBase64, "base64"),
    contentType: att.contentType,
  }));

  const html = buildCorporateEmailHtml(
    body,
    mailAttachments.map((a) => a.filename)
  );

  const plainText = [
    body.reportTitle,
    `Periodo: ${body.periodLabel}`,
    body.filterLabel ? `Filtro: ${body.filterLabel}` : "",
    "",
    body.message || "",
    "",
    ...(body.metrics || []).map((m) => `• ${m.label}: ${m.value}`),
  ]
    .filter(Boolean)
    .join("\n");

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const smtpFrom =
    process.env.SMTP_FROM?.trim() || smtpUser || "erp@lebaref.com";

  // 1. Envío real por SMTP corporativo con pool reutilizable (cPanel erp@lebaref.com)
  if (smtpHost && smtpUser && smtpPass) {
    const transporter = getPooledSmtpTransporter(
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass
    );

    await transporter.sendMail({
      from: `"LEBAREF Reportes" <${smtpFrom}>`,
      to: recipients.join(", "),
      replyTo:
        body.senderEmail && EMAIL_REGEX.test(body.senderEmail)
          ? body.senderEmail
          : undefined,
      subject: body.subject || `${body.reportTitle} - LEBAREF`,
      text: plainText,
      html,
      attachments: mailAttachments,
    });

    return {
      ok: true,
      mode: "smtp",
      recipients,
      statusCode: 200,
    };
  }

  // 2. Modo Demo / Sandbox automático si aún no se configuran variables SMTP_*
  try {
    const testAccount = await nodemailer.createTestAccount();
    const testTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });

    const info = await testTransporter.sendMail({
      from: `"LEBAREF Reportes (Demo)" <${smtpFrom}>`,
      to: recipients.join(", "),
      replyTo:
        body.senderEmail && EMAIL_REGEX.test(body.senderEmail)
          ? body.senderEmail
          : undefined,
      subject: body.subject || `${body.reportTitle} - LEBAREF`,
      text: plainText,
      html,
      attachments: mailAttachments,
    });

    const previewUrl = nodemailer.getTestMessageUrl(info) || null;
    return {
      ok: false,
      mode: "unconfigured",
      previewUrl,
      recipients,
      statusCode: 200,
    };
  } catch {
    return {
      ok: false,
      mode: "unconfigured",
      previewUrl: null,
      recipients,
      statusCode: 200,
    };
  }
}
