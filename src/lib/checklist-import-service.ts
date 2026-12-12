import { ApiError } from "@/lib/api-error";
import { hasPermission } from "@/lib/permissions";
import type { SessionContext } from "@/lib/tenant-scope";
import { getAIProvider } from "@/lib/ai/provider-factory";
import { AIProviderNotConfiguredError } from "@/lib/ai/provider";
import { logEvent } from "@/lib/observability";
import { templateDefinitionSchema } from "@/lib/template-service";
import {
  CHECKLIST_SYSTEM,
  MAX_CHECKLIST_PDF_BYTES,
  MAX_CHECKLIST_TEXT_CHARS,
  buildChecklistPrompt,
  parseChecklistReply,
  toTemplateDefinition,
} from "@/lib/checklist-pdf";

/** Room for a long checklist's reply: about 25 tokens an item, 150 items, with headroom. */
const REPLY_TOKENS = 16_000;

export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: bytes });
  try {
    const { pages } = await parser.getText();
    const text = pages
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join("\n\n");
    return { text, pages: pages.length };
  } finally {
    await parser.destroy();
  }
}

/**
 * Reads a checklist PDF and drafts a template from it. Saves nothing: the
 * caller shows the draft for review. The PDF's text is sent to the
 * configured AI provider, so this is only available to people who may manage
 * templates, and nothing from the document is written to logs.
 */
export async function draftChecklistFromPdf(ctx: SessionContext, bytes: Uint8Array, templateName?: string) {
  if (!hasPermission(ctx.role, "canManageAssessmentTemplates")) {
    throw new ApiError(403, "Missing permission: canManageAssessmentTemplates");
  }
  if (bytes.byteLength > MAX_CHECKLIST_PDF_BYTES) {
    throw new ApiError(400, `That PDF is too large. The limit is ${MAX_CHECKLIST_PDF_BYTES / 1024 / 1024}MB.`);
  }
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") throw new ApiError(400, "That file is not a PDF.");

  let extracted;
  try {
    extracted = await extractPdfText(bytes);
  } catch {
    throw new ApiError(400, "That PDF could not be read. It may be damaged or password-protected.");
  }
  if (extracted.text.length < 20) {
    throw new ApiError(
      422,
      "This PDF has no selectable text, so it looks like a scan. Export it from the original document, or type the checklist into the builder.",
    );
  }
  if (extracted.text.length > MAX_CHECKLIST_TEXT_CHARS) {
    throw new ApiError(422, "This PDF is too long to read in one go. Split it into parts, for example one per area, and load each.");
  }

  const startedAt = Date.now();
  let reply: string;
  try {
    reply = await getAIProvider().generateResponse({
      system: CHECKLIST_SYSTEM,
      prompt: buildChecklistPrompt(extracted.text, templateName),
      maxTokens: REPLY_TOKENS,
    });
  } catch (err) {
    logEvent("checklist_pdf.read", { ok: false, organizationId: ctx.organizationId, durationMs: Date.now() - startedAt });
    if (err instanceof AIProviderNotConfiguredError) {
      throw new ApiError(503, "AI is not set up on this platform, so a PDF cannot be read yet. Load a template file or build it by hand.");
    }
    throw new ApiError(502, "The AI provider could not read the PDF. Try again in a moment.");
  }

  const parsed = parseChecklistReply(reply);
  if (!parsed.ok) {
    logEvent("checklist_pdf.read", { ok: false, organizationId: ctx.organizationId, durationMs: Date.now() - startedAt });
    throw new ApiError(422, parsed.error);
  }
  const definition = toTemplateDefinition(parsed.checklist);
  const valid = templateDefinitionSchema.safeParse(definition);
  if (!valid.success) throw new ApiError(422, `The checklist read from the PDF is not usable: ${valid.error.issues[0].message}`);

  logEvent("checklist_pdf.read", { ok: true, organizationId: ctx.organizationId, durationMs: Date.now() - startedAt });
  const items = definition.sections.reduce((n, s) => n + s.tasks.length, 0);
  return { definition: valid.data, warnings: parsed.checklist.warnings, pages: extracted.pages, items };
}
