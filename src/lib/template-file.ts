/**
 * Reading a template definition from a JSON file, so a template written
 * outside the builder (one per client site, say) can be loaded into it,
 * reviewed and saved.
 *
 * This only checks the file is shaped like a definition, so the builder can
 * show it. Everything else (lengths, option counts, tag ids) is checked by
 * `templateDefinitionSchema` on the server when the template is saved.
 */

export type TemplateFileResult<T> = { ok: true; definition: T } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readQuestion(raw: unknown) {
  if (!isObject(raw) || typeof raw.prompt !== "string" || typeof raw.type !== "string") return null;
  return {
    prompt: raw.prompt,
    type: raw.type,
    isRequired: raw.isRequired === true,
    options: Array.isArray(raw.options) ? raw.options.filter((o): o is string => typeof o === "string") : [],
    category: typeof raw.category === "string" ? raw.category : null,
  };
}

function readQuestions(raw: unknown, where: string) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${where}: "questions" must be a list`);
  return raw.map((q, i) => {
    const question = readQuestion(q);
    if (!question) throw new Error(`${where}, question ${i + 1}: needs a "prompt" and a "type"`);
    return question;
  });
}

type FileQuestion = NonNullable<ReturnType<typeof readQuestion>>;

export type TemplateFileDefinition = {
  name: string;
  description: string | null;
  sections: {
    name: string;
    questions: FileQuestion[];
    tasks: {
      name: string;
      description: string | null;
      isRequired: boolean;
      isRepeatable: boolean;
      isCompletable: boolean;
      defaultTagValueIds: string[];
      questions: FileQuestion[];
    }[];
  }[];
};

export function parseTemplateFile(text: string): TemplateFileResult<TemplateFileDefinition> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!isObject(raw) || typeof raw.name !== "string" || !Array.isArray(raw.sections)) {
    return { ok: false, error: 'A template file needs a "name" and a list of "sections".' };
  }
  try {
    const sections = raw.sections.map((s, sIdx) => {
      const where = `Section ${sIdx + 1}`;
      if (!isObject(s) || typeof s.name !== "string") throw new Error(`${where}: needs a "name"`);
      if (s.tasks !== undefined && !Array.isArray(s.tasks)) throw new Error(`${where}: "tasks" must be a list`);
      const tasks = ((s.tasks as unknown[] | undefined) ?? []).map((t, tIdx) => {
        const taskWhere = `${where}, task ${tIdx + 1}`;
        if (!isObject(t) || typeof t.name !== "string") throw new Error(`${taskWhere}: needs a "name"`);
        return {
          name: t.name,
          description: typeof t.description === "string" ? t.description : null,
          isRequired: t.isRequired !== false,
          isRepeatable: t.isRepeatable === true,
          isCompletable: t.isCompletable !== false,
          // Tag ids belong to one organization; a file from elsewhere cannot carry them.
          defaultTagValueIds: [],
          questions: readQuestions(t.questions, taskWhere),
        };
      });
      return { name: s.name, questions: readQuestions(s.questions, where), tasks };
    });
    const definition: TemplateFileDefinition = {
      name: raw.name,
      description: typeof raw.description === "string" ? raw.description : null,
      sections,
    };
    return { ok: true, definition };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
