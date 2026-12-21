import { NextResponse } from "next/server";
import { sendRenewalReminders } from "@/lib/insurance-service";
import { isCronAuthorized } from "@/lib/cron-auth";

/**
 * GET /api/v1/cron/insurance-renewals — the daily sweep that reminds an
 * organization's owners that a property's insurance renews within 90 days, so
 * the audit report can be ready 60 days out. Authenticated with CRON_SECRET,
 * not a user session.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ data: null, error: "Unauthorized", meta: {} }, { status: 401 });
  }
  const result = await sendRenewalReminders();
  return NextResponse.json({ data: result, error: null, meta: {} });
}
