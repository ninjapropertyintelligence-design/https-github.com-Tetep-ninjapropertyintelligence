import { describe, expect, it } from "vitest";
import PDFDocument from "pdfkit";
import { buildChecklistPrompt, parseChecklistReply, questionsFor, toTemplateDefinition } from "@/lib/checklist-pdf";
import { draftChecklistFromPdf } from "@/lib/checklist-import-service";
import { templateDefinitionSchema } from "@/lib/template-service";
import { __setAIProviderForTest } from "@/lib/ai/provider-factory";
import type { AIProvider } from "@/lib/ai/provider";
import { NullProvider } from "@/lib/ai/providers/null-provider";
import type { SessionContext } from "@/lib/tenant-scope";

const reply = JSON.stringify({
  name: "Lenexa audit",
  description: null,
  sections: [
    { name: "Kitchen", items: [{ name: "Walk-in cooler", note: "Holds 38F or below", kind: "equipment" }, { name: "Hood", kind: "bogus" }] },
    { name: "Dining", items: [{ name: "Booths", kind: "seating" }] },
  ],
  warnings: ["Page 3 is cut off"],
});

describe("checklist reading", () => {
  it("expands items into rating, notes and photos, plus serial fields for equipment", () => {
    expect(questionsFor("standard").map((q) => q.prompt)).toEqual(["Rating", "Notes", "Photos"]);
    expect(questionsFor("equipment").map((q) => q.prompt)).toEqual(["Rating", "Make", "Model", "Serial number", "Notes", "Photos"]);
    expect(questionsFor("seating").map((q) => q.prompt)).toEqual(["Rating", "Seat count", "Seat type", "Table numbers", "Notes", "Photos"]);
    expect(questionsFor("standard")[0].options).toEqual(["Good", "Watch", "Fix", "N/A"]);
  });

  it("parses a reply wrapped in a code fence and yields a definition the server accepts", () => {
    const parsed = parseChecklistReply("Here you go:\n```json\n" + reply + "\n```");
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.checklist.sections[0].items[1].kind).toBe("standard"); // unknown kind falls back
    expect(parsed.checklist.warnings).toEqual(["Page 3 is cut off"]);
    const def = toTemplateDefinition(parsed.checklist);
    expect(templateDefinitionSchema.safeParse(def).success).toBe(true);
    expect(def.sections[0].tasks[0].description).toBe("Holds 38F or below");
  });

  it("rejects a cut-off or empty reply instead of returning a partial checklist", () => {
    expect(parseChecklistReply(reply.slice(0, 80)).ok).toBe(false);
    expect(parseChecklistReply("Sorry, I can't.").ok).toBe(false);
    expect(parseChecklistReply('{"name":"x","sections":[]}').ok).toBe(false);
  });

  it("puts the document inside delimiters", () => {
    expect(buildChecklistPrompt("Item 1", " My list ")).toContain('"My list"');
    expect(buildChecklistPrompt("Item 1")).toContain("<document>\nItem 1\n</document>");
  });
});

function makePdf(lines: string[]): Promise<Uint8Array> {
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    lines.forEach((l) => doc.text(l));
    doc.end();
  });
}

const ctx = (role: string) => ({ organizationId: "org", userId: "u", role }) as unknown as SessionContext;
const fake = (text: string): AIProvider => ({ ...new NullProvider("fake"), name: "fake", generateResponse: async () => text }) as unknown as AIProvider;

describe("draftChecklistFromPdf", () => {
  it("reads a PDF through the provider and returns a draft without saving", async () => {
    __setAIProviderForTest(fake(reply));
    const bytes = await makePdf(["Kitchen audit checklist", "Walk-in cooler - make, model, serial", "Hood"]);
    const out = await draftChecklistFromPdf(ctx("OWNER"), bytes);
    expect(out.items).toBe(3);
    expect(out.warnings).toEqual(["Page 3 is cut off"]);
    __setAIProviderForTest(null);
  });

  it("says so when AI is not configured, and refuses non-PDFs and people who cannot manage templates", async () => {
    __setAIProviderForTest(new NullProvider("none"));
    const bytes = await makePdf(["Kitchen audit checklist with enough text to read"]);
    await expect(draftChecklistFromPdf(ctx("OWNER"), bytes)).rejects.toMatchObject({ status: 503 });
    await expect(draftChecklistFromPdf(ctx("OWNER"), new TextEncoder().encode("not a pdf at all"))).rejects.toMatchObject({ status: 400 });
    await expect(draftChecklistFromPdf(ctx("VIEWER"), bytes)).rejects.toMatchObject({ status: 403 });
    __setAIProviderForTest(null);
  });
});
