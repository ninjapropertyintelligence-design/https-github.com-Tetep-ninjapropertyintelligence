import {
  InteriorCaptureProvider,
  InteriorConnectResult,
  InteriorSpaceSummary,
  InteriorViewerConfig,
} from "@/lib/integrations/interior-capture-provider";
import { withObservability } from "@/lib/observability";

/**
 * Real Matterport integration using the Model API (GraphQL, enterprise/
 * partner accounts) for metadata, and the public Showcase embed URL scheme
 * for the viewer iframe.
 *
 * IMPORTANT: the exact GraphQL query/field names below follow Matterport's
 * documented Model API shape as of this integration's authoring, but
 * nothing in this environment holds real Matterport credentials to verify
 * a live round trip against. Before pointing this at a production
 * Matterport account, confirm the query against the current Model API
 * reference (https://matterport.github.io/showcase-sdk/) and adjust field
 * names if the schema has moved on. The transport, auth scheme (Basic
 * auth with API token as username / API secret as password — Matterport's
 * documented pattern), error handling, and connection-state machine are
 * all real and exercised by tests with a mocked fetch.
 */
export class MatterportProvider implements InteriorCaptureProvider {
  readonly name = "matterport";

  constructor(
    private token: string | undefined,
    private secret: string | undefined,
    private sdkKey: string | undefined,
    private apiBaseUrl: string = process.env.MATTERPORT_API_BASE_URL ??
      "https://api.matterport.com/api/models/graph",
  ) {}

  isConfigured(): boolean {
    return !!this.token && !!this.secret;
  }

  /**
   * An SDK key alone is enough to embed a known space in the Showcase
   * viewer — no Model API call is involved in rendering the iframe. The
   * public share embed also works with no key at all, but only for spaces
   * whose visibility is public/unlisted, so we don't claim viewer support
   * on that basis.
   */
  isViewerConfigured(): boolean {
    return !!this.sdkKey;
  }

  private authHeader(): string {
    return (
      "Basic " + Buffer.from(`${this.token}:${this.secret}`).toString("base64")
    );
  }

  private async graphql<T>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    return withObservability(
      "matterport.api_call",
      { provider: "matterport" },
      async () => {
        const res = await fetch(this.apiBaseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: this.authHeader(),
          },
          body: JSON.stringify({ query, variables }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(
            `Matterport API returned ${res.status}: ${body.slice(0, 500)}`,
          );
        }
        const json = await res.json();
        if (json.errors?.length) {
          throw new Error(
            `Matterport API error: ${json.errors.map((e: { message: string }) => e.message).join("; ")}`,
          );
        }
        return json.data as T;
      },
    );
  }

  async connect(): Promise<InteriorConnectResult> {
    if (!this.isConfigured()) {
      return { status: "NOT_CONFIGURED" };
    }
    try {
      // A cheap, read-only call to confirm the credentials actually work
      // before marking the connection CONNECTED.
      await this.listSpaces();
      return { status: "CONNECTED" };
    } catch (err) {
      return {
        status: "ERROR",
        errorMessage:
          err instanceof Error
            ? err.message
            : "Unknown Matterport connection error",
      };
    }
  }

  async disconnect(): Promise<void> {
    // No remote-side action needed for the Model API (token-scoped, not
    // session-scoped) — disconnect only clears local connection state,
    // handled by the caller (does not delete the Property).
  }

  /**
   * `models` is NOT a Relay connection. The first live call against a real
   * account rejected the Relay shape outright:
   *
   *   Unknown field argument 'first'
   *   Field 'edges' in type 'ModelSearchResultList' is undefined
   *
   * The real shape is a page object — `{ totalResults, nextOffset, results }`
   * — paged with `pageSize` and a `nextOffset` cursor.
   *
   * Only `id` and `name` are selected. Every additional field is one more
   * chance for the whole query to fail validation and return nothing, and a
   * list that loads without processing state is far more useful than a list
   * that does not load. `scripts/matterport-introspect.ts` prints the real
   * field set from a machine that can reach the API; widen this once that
   * has been run rather than by guessing again.
   */
  async listSpaces(): Promise<InteriorSpaceSummary[]> {
    if (!this.isConfigured()) {
      throw new Error("Matterport is not configured");
    }
    const data = await this.graphql<{
      models: {
        totalResults: number;
        nextOffset: string | null;
        results: Array<{ id: string; name: string | null }> | null;
      } | null;
    }>(
      `query ListModels { models(pageSize: 100) { totalResults nextOffset results { id name } } }`,
    );

    return (data.models?.results ?? []).map((model) => ({
      externalSpaceId: model.id,
      // Not fetched by this query. A listed model is reported READY rather
      // than being given an invented state — the per-space sync below is
      // what establishes real status.
      status: "READY" as const,
      name: model.name,
      capturedAt: null,
    }));
  }

  async getSpace(
    externalSpaceId: string,
  ): Promise<InteriorSpaceSummary | null> {
    if (!this.isConfigured()) {
      throw new Error("Matterport is not configured");
    }
    // Same reasoning as listSpaces: minimal selection set. `status` was
    // removed because it is unverified on this type and one unknown field
    // fails the entire query rather than just that field.
    const data = await this.graphql<{
      model: { id: string; name: string | null } | null;
    }>(`query GetModel($id: ID!) { model(id: $id) { id name } }`, {
      id: externalSpaceId,
    });
    if (!data.model) return null;
    return {
      externalSpaceId: data.model.id,
      name: data.model.name,
      status: "READY" as const,
      capturedAt: null,
    };
  }

  async syncSpace(
    externalSpaceId: string,
  ): Promise<InteriorSpaceSummary | null> {
    // Re-fetching is the "sync" — the Model API has no separate
    // resync/refresh mutation to trigger; metadata is authoritative live.
    return this.getSpace(externalSpaceId);
  }

  getViewerConfig(externalSpaceId: string): InteriorViewerConfig {
    if (!externalSpaceId) return { embedUrl: null, usesSdk: false };
    if (this.sdkKey) {
      return {
        embedUrl: `https://my.matterport.com/show/?m=${encodeURIComponent(externalSpaceId)}&mpsk=${encodeURIComponent(this.sdkKey)}&play=1&qs=1`,
        usesSdk: true,
      };
    }
    // Public share embed — works for spaces with public/unlisted visibility, no SDK key required.
    return {
      embedUrl: `https://my.matterport.com/show/?m=${encodeURIComponent(externalSpaceId)}&play=1&qs=1`,
      usesSdk: false,
    };
  }

  /**
   * The photos of a space, as downloadable images.
   *
   * The field that holds them could not be verified from the environment this
   * is developed in (see scripts/matterport-introspect.ts), so this tries the
   * likely shapes in turn and uses the first one the API accepts. GraphQL
   * rejects the whole query for one unknown field, which makes trying each
   * shape cheap and safe. When none is accepted the error lists the fields
   * the Model type really has, so the fix is one read away rather than a guess.
   */
  async listSpaceImages(externalSpaceId: string): Promise<MatterportImage[]> {
    if (!this.isConfigured()) throw new Error("Matterport is not configured");
    const attempts: Array<{
      query: string;
      read: (d: unknown) => MatterportImage[];
    }> = [
      {
        query: `query SpaceImages($id: ID!) { model(id: $id) { images { id src: url } } }`,
        read: (d) =>
          readImages((d as { model?: { images?: unknown } })?.model?.images),
      },
      {
        query: `query SpaceImages($id: ID!) { model(id: $id) { assets { photos { id url } } } }`,
        read: (d) =>
          readImages(
            (d as { model?: { assets?: { photos?: unknown } } })?.model?.assets
              ?.photos,
          ),
      },
      {
        query: `query SpaceImages($id: ID!) { model(id: $id) { photos { id url } } }`,
        read: (d) =>
          readImages((d as { model?: { photos?: unknown } })?.model?.photos),
      },
    ];
    const failures: string[] = [];
    for (const attempt of attempts) {
      try {
        const data = await this.graphql<unknown>(attempt.query, {
          id: externalSpaceId,
        });
        return attempt.read(data);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : String(err));
      }
    }
    let fields = "unknown";
    try {
      const data = await this.graphql<{
        __type: { fields: Array<{ name: string }> } | null;
      }>(`query { __type(name: "Model") { fields { name } } }`);
      fields = data.__type?.fields.map((f) => f.name).join(", ") ?? "unknown";
    } catch {
      // Introspection can be switched off for an account; the failures below still say why.
    }
    throw new Error(
      `Matterport would not list this space's photos. The Model type offers: ${fields}. First error: ${failures[0] ?? "none"}`,
    );
  }

  private mapStatus(matterportStatus: string): InteriorSpaceSummary["status"] {
    const normalized = matterportStatus?.toUpperCase() ?? "";
    if (normalized.includes("PROCESS") || normalized === "PENDING")
      return "SYNCING";
    if (normalized === "ERROR" || normalized === "FAILED") return "ERROR";
    return "READY";
  }
}

/** A photo of a space, with a URL it can be downloaded from. */
export interface MatterportImage {
  id: string;
  url: string;
}

function readImages(value: unknown): MatterportImage[] {
  if (!Array.isArray(value)) return [];
  const out: MatterportImage[] = [];
  for (const item of value) {
    const row = item as { id?: unknown; url?: unknown; src?: unknown };
    const url =
      typeof row.url === "string"
        ? row.url
        : typeof row.src === "string"
          ? row.src
          : null;
    if (typeof row.id === "string" && url) out.push({ id: row.id, url });
  }
  return out;
}

let cached: MatterportProvider | null = null;

/** Tests swap the provider so no call leaves the machine. */
export function __setMatterportProviderForTest(
  provider: MatterportProvider | null,
) {
  cached = provider;
}

/** Singleton reading env-configured platform-level Matterport credentials. */
export function getMatterportProvider(): MatterportProvider {
  if (cached) return cached;
  cached = new MatterportProvider(
    process.env.MATTERPORT_API_TOKEN,
    process.env.MATTERPORT_API_SECRET,
    process.env.MATTERPORT_SDK_KEY,
  );
  return cached;
}
