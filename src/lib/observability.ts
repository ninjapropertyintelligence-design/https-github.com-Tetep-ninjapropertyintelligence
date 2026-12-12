/**
 * Structured operational logging (spec Phase 2 §19). Every integration
 * touchpoint that can fail or take meaningful time — Matterport API calls,
 * drone uploads, AI tool calls, document indexing, report generation —
 * emits one structured line here. This is real, working logging (not a
 * stub): in this environment it writes newline-delimited JSON to stdout,
 * which is exactly what a log shipper (CloudWatch, Datadog, etc.) tails in
 * production. Swapping the sink later means changing `write()` only; every
 * call site stays the same.
 */
export type ObservabilityEvent =
  | "matterport.api_call"
  | "matterport.sync"
  | "dronedeploy.api_call"
  /** One auto-import pass over one organization's DroneDeploy account. */
  | "dronedeploy.import_run"
  /** One export copied from DroneDeploy into our storage. */
  | "dronedeploy.export_copy"
  | "drone.upload"
  /**
   * Emitted when a client supplied a checksum but the object store could not
   * report one back, so the integrity check could not be performed. Distinct
   * from a failed check: nothing is known to be wrong, but nothing was proven
   * right either, and that distinction needs to survive into the logs.
   */
  | "drone.upload.checksum_unverified"
  | "storage.register_failed"
  | "usage.record_failed"
  | "analytics.record_failed"
  | "drone.processing_job"
  | "geocoding.request"
  | "mapbox.api_call"
  | "ai.tool_call"
  /** One checklist PDF read into a template draft. Never carries the document's content. */
  | "checklist_pdf.read"
  | "ai.provider_call"
  | "ai.photo_analysis_job"
  | "document.index_job"
  | "report.generate"
  | "email.send"
  /** One store's expiry notice from the daily reminder job. */
  | "expiry.reminder"
  /** One attempt to read an expiry date off a photographed tag. */
  | "ai.expiry_read";

export interface ObservabilityFields {
  organizationId?: string;
  propertyId?: string;
  ok: boolean;
  durationMs?: number;
  sizeBytes?: number;
  provider?: string;
  errorMessage?: string;
  [key: string]: unknown;
}

function write(event: ObservabilityEvent, fields: ObservabilityFields) {
  const line = { ts: new Date().toISOString(), event, ...fields };
  if (fields.ok) {
    console.log(JSON.stringify(line));
  } else {
    console.error(JSON.stringify(line));
  }
}

export function logEvent(event: ObservabilityEvent, fields: ObservabilityFields) {
  write(event, fields);
}

/** Wraps an async operation, timing it and logging success/failure exactly once. */
export async function withObservability<T>(
  event: ObservabilityEvent,
  fields: Omit<ObservabilityFields, "ok" | "durationMs">,
  fn: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  try {
    const result = await fn();
    logEvent(event, { ...fields, ok: true, durationMs: Date.now() - startedAt });
    return result;
  } catch (err) {
    logEvent(event, {
      ...fields,
      ok: false,
      durationMs: Date.now() - startedAt,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
