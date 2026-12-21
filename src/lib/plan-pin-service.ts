import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { hasPermission } from "@/lib/permissions";
import { evidenceScopeWhere, type SessionContext } from "@/lib/tenant-scope";
import { isAssessmentLocked } from "@/lib/assessment-progress";
import { isPlanSheet, type PlanPin } from "@/lib/plan-pins";

/**
 * Pins a photo to where it was taken on one of its property's plan sheets,
 * marks it as not on any plan, or (with null) clears the pin. Kept in the
 * photo's metadata beside whatever the camera recorded.
 *
 * Anyone who may upload evidence and can see the photo. A photo of a
 * completed or released assessment is part of a locked record and keeps its pin.
 */
export async function setPlanPin(ctx: SessionContext, evidenceId: string, pin: PlanPin | null) {
  if (!hasPermission(ctx.role, "canUploadEvidence")) throw new ApiError(403, "Missing permission: canUploadEvidence");
  const evidence = await prisma.evidence.findFirst({
    where: { AND: [{ id: evidenceId }, evidenceScopeWhere(ctx)] },
    select: { id: true, propertyId: true, metadata: true, assessment: { select: { status: true } } },
  });
  if (!evidence) throw new ApiError(404, "Photo not found");
  if (evidence.assessment && isAssessmentLocked(evidence.assessment.status)) {
    throw new ApiError(409, "This assessment is locked; reopen it to move a pin");
  }

  if (pin && "sheetId" in pin) {
    const sheet = await prisma.propertyOverlay.findFirst({
      where: { id: pin.sheetId, organizationId: ctx.organizationId },
      select: { propertyId: true, kind: true, north: true, south: true, east: true, west: true },
    });
    if (!sheet || !isPlanSheet(sheet)) throw new ApiError(400, "That plan sheet was not found");
    if (!evidence.propertyId || sheet.propertyId !== evidence.propertyId) {
      throw new ApiError(400, "That plan sheet is for a different property than the photo");
    }
  }

  const metadata = (evidence.metadata && typeof evidence.metadata === "object" && !Array.isArray(evidence.metadata)
    ? { ...(evidence.metadata as Record<string, unknown>) }
    : {}) as Record<string, unknown>;
  if (pin === null) delete metadata.planPin;
  else metadata.planPin = "sheetId" in pin ? { sheetId: pin.sheetId, x: pin.x, y: pin.y } : { notOnPlan: true };
  metadata.planPinBy = ctx.userId;

  await prisma.evidence.update({ where: { id: evidence.id }, data: { metadata: metadata as object } });
  return { id: evidence.id, planPin: pin };
}
