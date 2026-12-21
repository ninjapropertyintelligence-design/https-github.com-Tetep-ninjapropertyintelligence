import { NextResponse } from "next/server";
import { ApiError, withApiHandler } from "@/lib/api-utils";
import { draftChecklistFromPdf } from "@/lib/checklist-import-service";

/**
 * POST — read a checklist PDF and return a draft template definition. Saves
 * nothing; the builder shows the draft for review. Form fields: `file`, and
 * optionally `name` for the template.
 */
export const POST = withApiHandler(async (ctx, req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Attach the checklist PDF");
  const name = form?.get("name");
  return NextResponse.json(
    await draftChecklistFromPdf(ctx, new Uint8Array(await file.arrayBuffer()), typeof name === "string" ? name : undefined),
  );
});
