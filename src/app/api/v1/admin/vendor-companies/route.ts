import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { createVendorCompany, listVendorCompanies } from "@/lib/platform-admin-service";

export const GET = withApiHandler(async (ctx) => {
  return NextResponse.json({ items: await listVendorCompanies(ctx) });
});

export const POST = withApiHandler(async (ctx, req) => {
  return NextResponse.json(await createVendorCompany(ctx, await req.json()), { status: 201 });
});
