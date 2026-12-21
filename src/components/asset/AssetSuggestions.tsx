"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/components/settings/api-request";

export interface SuggestionPhoto {
  id: string;
  type: string;
}

export interface SuggestionRow {
  id: string;
  evidenceId: string;
  name: string;
  assetType: string;
  category: string;
  location: string | null;
  notes: string | null;
  confidence: number;
}

/** At most this many photos per run: each one is a paid vision request, and a person has to review the result. */
const MAX_PER_RUN = 10;

const INPUT = "w-full rounded-lg border border-border px-2.5 py-1.5 text-sm outline-none focus:border-brand";

/**
 * Find assets in photos, then review what the AI found. The AI only suggests:
 * an item becomes an asset when a person confirms it here.
 */
export function AssetSuggestions({
  propertyId,
  photos,
  suggestions,
  hasAssets,
}: {
  propertyId: string;
  photos: SuggestionPhoto[];
  suggestions: SuggestionRow[];
  hasAssets: boolean;
}) {
  void propertyId;
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [report, setReport] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_PER_RUN ? cur : [...cur, id]));
  }

  async function run() {
    setRunning(true);
    setError(null);
    setReport([]);
    const lines: string[] = [];
    let total = 0;
    for (const [i, id] of selected.entries()) {
      setProgress(`Looking at photo ${i + 1} of ${selected.length}…`);
      const res = await apiRequest(`/api/v1/evidence/${id}/suggest-assets`, { method: "POST", body: "{}" });
      if (!res.ok) {
        lines.push(`Photo ${i + 1}: ${res.error}`);
        // A missing AI key or a rate limit will fail every remaining photo the same way.
        if (/not configured|Too many/.test(res.error)) break;
        continue;
      }
      const data = res.data as { created?: number; imageUsable?: boolean; summary?: string | null; reused?: boolean } | undefined;
      if (data?.imageUsable === false) lines.push(`Photo ${i + 1}: not usable${data.summary ? ` — ${data.summary}` : ""}`);
      else if (data?.reused) lines.push(`Photo ${i + 1}: already has suggestions waiting below`);
      else {
        total += data?.created ?? 0;
        lines.push(`Photo ${i + 1}: ${data?.created ?? 0} new suggestion${data?.created === 1 ? "" : "s"}`);
      }
    }
    setProgress(null);
    setRunning(false);
    setReport([`${total} new suggestion${total === 1 ? "" : "s"} to review.`, ...lines]);
    setSelected([]);
    setPicking(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-xs text-muted">
          The AI looks at photos, 360° views or screenshots from a 3D tour and lists the equipment it can see. It only suggests: nothing becomes an
          asset until you confirm it, and it will miss anything hidden behind equipment or above ceilings.
        </p>
        {!picking ? (
          <Button variant="secondary" disabled={photos.length === 0} onClick={() => setPicking(true)}>
            Find assets in photos
          </Button>
        ) : null}
      </div>

      {photos.length === 0 ? <p className="text-xs text-muted">Upload photos on the Media tab first, then come back here.</p> : null}

      {picking ? (
        <div className="space-y-3 rounded-xl border border-border bg-zinc-50 p-4">
          <p className="text-sm text-foreground">
            Choose up to {MAX_PER_RUN} photos ({selected.length} chosen). Each photo is one AI request.
          </p>
          <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5 md:grid-cols-6">
            {photos.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  aria-pressed={on}
                  className={`relative overflow-hidden rounded-lg border-2 ${on ? "border-brand" : "border-transparent"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- same-origin evidence bytes, not a static asset */}
                  <img src={`/api/v1/evidence/${p.id}/content?size=small`} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  {p.type === "IMAGE_360" ? (
                    <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">360°</span>
                  ) : null}
                  {on ? <span className="absolute right-1 top-1 rounded-full bg-brand px-1.5 text-[10px] text-white">✓</span> : null}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-end gap-2">
            {progress ? <span className="mr-auto text-xs text-muted">{progress}</span> : null}
            <Button variant="ghost" disabled={running} onClick={() => setPicking(false)}>
              Cancel
            </Button>
            <Button disabled={running || selected.length === 0} onClick={run}>
              {running ? "Working…" : `Find assets in ${selected.length || ""} photo${selected.length === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      ) : null}

      {report.length > 0 ? (
        <div className="rounded-lg border border-border bg-white p-3 text-xs text-muted">
          <p className="font-medium text-foreground">{report[0]}</p>
          <ul className="mt-1 space-y-0.5">
            {report.slice(1).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? <p className="text-sm text-[var(--band-critical)]">{error}</p> : null}

      {suggestions.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-foreground">
            Suggested assets to review <span className="font-normal text-muted">({suggestions.length})</span>
          </h3>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {suggestions.map((s) => (
              <SuggestionItem key={s.id} suggestion={s} />
            ))}
          </ul>
        </div>
      ) : hasAssets ? null : (
        <p className="rounded-xl border border-dashed border-border px-5 py-6 text-center text-sm text-muted">
          No suggestions yet. Choose some photos above and the AI will list what it can see.
        </p>
      )}
    </div>
  );
}

function SuggestionItem({ suggestion: s }: { suggestion: SuggestionRow }) {
  const router = useRouter();
  const [name, setName] = useState(s.name);
  const [assetType, setAssetType] = useState(s.assetType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function review(decision: "confirm" | "reject") {
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/asset-suggestions/${s.id}/review`, {
      method: "POST",
      body: JSON.stringify(decision === "confirm" ? { decision, name, assetType } : { decision }),
    });
    setBusy(false);
    if (!res.ok) setError(res.error);
    else router.refresh();
  }

  return (
    <li className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
      <a href={`/api/v1/evidence/${s.evidenceId}/content?size=medium`} target="_blank" rel="noopener noreferrer" title="Open the photo">
        {/* eslint-disable-next-line @next/next/no-img-element -- same-origin evidence bytes, not a static asset */}
        <img src={`/api/v1/evidence/${s.evidenceId}/content?size=small`} alt="" className="h-16 w-16 rounded-lg object-cover" />
      </a>
      <div className="min-w-[14rem] flex-1 space-y-1.5">
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={INPUT} aria-label="Asset name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          <input className={INPUT} aria-label="Asset type" value={assetType} maxLength={100} onChange={(e) => setAssetType(e.target.value)} />
        </div>
        <p className="text-xs text-muted">
          {Math.round(s.confidence * 100)}% sure · {s.category === "Other" ? "Not part of a health-score category" : s.category}
          {s.location ? ` · ${s.location}` : ""}
        </p>
        {s.notes ? <p className="text-xs text-muted">{s.notes}</p> : null}
        {error ? <p className="text-xs text-[var(--band-critical)]">{error}</p> : null}
      </div>
      <div className="flex gap-1">
        <Button disabled={busy || !name.trim() || !assetType.trim()} onClick={() => review("confirm")}>
          Confirm
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => review("reject")}>
          Reject
        </Button>
      </div>
    </li>
  );
}
