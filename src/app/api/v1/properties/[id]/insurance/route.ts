import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { createPolicy, listPolicies } from "@/lib/insurance-service";
import { InsurancePolicyType } from "@/generated/prisma/enums";
import { z } from "zod";

type RouteParams = { params: Promise<{ id: string }> };

export const GET = withApiHandler<NextResponse, RouteParams>(async (ctx, _req, { params }) => {
  const { id } = await params;
  return NextResponse.json({ items: await listPolicies(ctx, id) });
});

const schema = z.object({
  policyType: z.enum(InsurancePolicyType),
  providerName: z.string().min(1).max(200),
  brokerName: z.string().max(200).nullish(),
  brokerEmail: z.string().max(200).nullish(),
  brokerPhone: z.string().max(50).nullish(),
  contactName: z.string().max(200).nullish(),
  renewalDate: z.coerce.date(),
});

export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await createPolicy(ctx, id, schema.parse(await req.json())), { status: 201 });
});
