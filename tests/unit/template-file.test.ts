import { describe, expect, it } from "vitest";
import { parseTemplateFile } from "@/lib/template-file";

const valid = {
  name: "Facility audit",
  description: "Rate each item",
  sections: [
    {
      name: "Kitchen",
      tasks: [
        {
          name: "Walk-in cooler",
          isRepeatable: true,
          defaultTagValueIds: ["tag_from_another_org"],
          questions: [
            { prompt: "Rating", type: "SELECT", isRequired: true, options: ["Good", "Watch", "Fix", "N/A"], category: "Equipment" },
            { prompt: "Photos", type: "PHOTO" },
          ],
        },
      ],
    },
    { name: "Sign-off", questions: [{ prompt: "Signature", type: "SIGNATURE", isRequired: true }] },
  ],
};

describe("parseTemplateFile", () => {
  it("reads a definition and fills the builder's defaults", () => {
    const result = parseTemplateFile(JSON.stringify(valid));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [kitchen, signOff] = result.definition.sections;
    expect(kitchen.questions).toEqual([]);
    expect(kitchen.tasks[0]).toMatchObject({ isRequired: true, isRepeatable: true, isCompletable: true, defaultTagValueIds: [] });
    expect(kitchen.tasks[0].questions[0].options).toEqual(["Good", "Watch", "Fix", "N/A"]);
    expect(kitchen.tasks[0].questions[1]).toMatchObject({ isRequired: false, options: [], category: null });
    expect(signOff.tasks).toEqual([]);
  });

  it("rejects text that is not JSON", () => {
    expect(parseTemplateFile("not json")).toEqual({ ok: false, error: "That file is not valid JSON." });
  });

  it("rejects JSON that is not a template", () => {
    expect(parseTemplateFile(JSON.stringify({ sections: [] })).ok).toBe(false);
    expect(parseTemplateFile(JSON.stringify([1, 2])).ok).toBe(false);
  });

  it("says where a broken question is", () => {
    const broken = { name: "x", sections: [{ name: "A", tasks: [{ name: "T", questions: [{ prompt: "no type" }] }] }] };
    expect(parseTemplateFile(JSON.stringify(broken))).toEqual({ ok: false, error: 'Section 1, task 1, question 1: needs a "prompt" and a "type"' });
  });
});
