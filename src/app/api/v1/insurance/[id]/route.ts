import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { deletePolicy, updatePolicy } from "@/lib/insurance-service";
import { InsurancePolicyType } from "@/generated/prisma/enums";
import { z } from "zod";

type RouteParams = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  policyType: z.enum(InsurancePolicyType).optional(),
  providerName: z.string().min(1).max(200).optional(),
  brokerName: z.string().max(200).nullish(),
  brokerEmail: z.string().max(200).nullish(),
  brokerPhone: z.string().max(50).nullish(),
  contactName: z.string().max(200).nullish(),
  renewalDate: z.coerce.date().optional(),
});

export const PATCH = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await updatePolicy(ctx, id, patchSchema.parse(await req.json())));
});

export const DELETE = withApiHandler<NextResponse, RouteParams>(async (ctx, _req, { params }) => {
  const { id } = await params;
  await deletePolicy(ctx, id);
  return NextResponse.json({ deleted: true });
});
