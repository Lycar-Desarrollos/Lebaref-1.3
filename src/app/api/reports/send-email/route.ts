import { NextResponse } from "next/server";
import {
  dispatchCorporateReportEmail,
  type SendReportEmailBody,
} from "@/lib/report-mailer";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SendReportEmailBody;
    const result = await dispatchCorporateReportEmail(body);

    if (result.statusCode !== 200) {
      return NextResponse.json(
        { ok: false, error: result.error || "No se pudo enviar el correo." },
        { status: result.statusCode }
      );
    }

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Error enviando reporte por correo:", err);
    return NextResponse.json(
      {
        ok: false,
        error: err?.message || "No se pudo enviar el correo.",
      },
      { status: 500 }
    );
  }
}
