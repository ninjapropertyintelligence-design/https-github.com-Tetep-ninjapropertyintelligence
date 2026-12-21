"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface Result {
  found: number;
  imported: number;
  alreadyImported: number;
  suggestionsCreated: number;
  skipped: Array<{ imageId: string; reason: string }>;
  aiConfigured: boolean;
}

/** Pulls the linked Matterport space's photos in and asks the AI what equipment they show. */
export function MatterportImportButton({ propertyId }: { propertyId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setResult(await apiFetch<Result>(`/api/v1/properties/${propertyId}/matterport-photos`, { method: "POST" }));
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" onClick={run} disabled={busy}>
        {busy ? "Importing from Matterport..." : "Import from Matterport & suggest assets"}
      </Button>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {result ? (
        <p className="text-sm text-muted">
          Found {result.found} photos · imported {result.imported} · {result.alreadyImported} already here ·{" "}
          {result.suggestionsCreated} suggested assets to review below.
          {result.found - result.alreadyImported > result.imported + result.skipped.length ? " Run again for the rest." : ""}
          {!result.aiConfigured ? " The AI is not configured on this server, so no suggestions were made." : ""}
          {result.skipped.length > 0 ? ` ${result.skipped.length} skipped (${result.skipped[0].reason}).` : ""}
        </p>
      ) : null}
    </div>
  );
}
