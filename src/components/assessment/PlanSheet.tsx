"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/components/settings/api-request";
import type { PlanPin, RatingTone } from "@/lib/plan-pins";

export interface PlanSheetSummary {
  id: string;
  name: string;
  category: string;
  floorName: string | null;
}

export interface SheetPin {
  /** The photo this pin is for. */
  id: string;
  x: number;
  y: number;
  tone: RatingTone;
  label: string;
}

const TONE_COLOR: Record<RatingTone, string> = {
  fix: "var(--band-critical)",
  watch: "var(--band-needs-attention)",
  good: "var(--band-good)",
  na: "#71717a",
  none: "#2563eb",
};

export const TONE_LABEL: Record<RatingTone, string> = { fix: "Fix", watch: "Watch", good: "Good", na: "N/A", none: "Not rated" };

const ZOOMS = [1, 2, 4] as const;

export const sheetImageUrl = (sheetId: string) => `/api/v1/overlays/${sheetId}/content?size=display`;

/**
 * One plan sheet with its pins. Tapping the sheet reports where, as
 * fractions of its width and height; tapping a pin reports the pin. Zoom
 * widens the sheet inside a scrolling frame, so a phone can reach a single
 * drawing tag.
 */
export function PlanSheetCanvas({
  sheet,
  pins = [],
  ghost,
  draft,
  onTap,
  onPinClick,
}: {
  sheet: PlanSheetSummary;
  pins?: SheetPin[];
  /** A faint ring: where the last photo of this item was pinned. */
  ghost?: { x: number; y: number } | null;
  /** The spot just tapped, not saved yet. */
  draft?: { x: number; y: number } | null;
  onTap?: (x: number, y: number) => void;
  onPinClick?: (pinId: string) => void;
}) {
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  function handleClick(e: MouseEvent<HTMLDivElement>) {
    if (!onTap || !imgRef.current) return;
    const box = imgRef.current.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    onTap(Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000);
  }

  const dot = (x: number, y: number) => ({ left: `${x * 100}%`, top: `${y * 100}%` });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted">Zoom</span>
        {ZOOMS.map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => setZoom(z)}
            className={`rounded-md border px-2 py-0.5 text-xs ${zoom === z ? "border-brand bg-brand/10 text-brand" : "border-border text-muted"}`}
          >
            {z}×
          </button>
        ))}
      </div>
      <div className="max-h-[60vh] overflow-auto rounded-lg border border-border bg-white">
        {failed ? (
          <p className="p-4 text-sm text-muted">This sheet could not be loaded.</p>
        ) : (
          <div className="relative" style={{ width: `${zoom * 100}%` }} onClick={handleClick} data-testid="plan-sheet">
            {/* eslint-disable-next-line @next/next/no-img-element -- same-origin overlay bytes behind auth */}
            <img
              ref={imgRef}
              src={sheetImageUrl(sheet.id)}
              alt={sheet.name}
              className="block w-full select-none"
              draggable={false}
              onError={() => setFailed(true)}
            />
            {ghost ? (
              <span
                aria-hidden
                className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-brand/60"
                style={dot(ghost.x, ghost.y)}
              />
            ) : null}
            {pins.map((p) => (
              <button
                key={p.id}
                type="button"
                title={`${p.label} · ${TONE_LABEL[p.tone]}`}
                aria-label={`${p.label}, ${TONE_LABEL[p.tone]}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onPinClick?.(p.id);
                }}
                className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
                style={{ ...dot(p.x, p.y), background: TONE_COLOR[p.tone] }}
              />
            ))}
            {draft ? (
              <span
                aria-hidden
                className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-brand shadow-lg"
                style={dot(draft.x, draft.y)}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

export function SheetTabs({ sheets, active, onChange }: { sheets: PlanSheetSummary[]; active: string; onChange: (id: string) => void }) {
  if (sheets.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Plan sheets">
      {sheets.map((s) => (
        <button
          key={s.id}
          type="button"
          role="tab"
          aria-selected={active === s.id}
          onClick={() => onChange(s.id)}
          className={`rounded-full border px-2.5 py-0.5 text-xs ${active === s.id ? "border-brand bg-brand/10 text-brand" : "border-border text-muted"}`}
        >
          {s.name}
          {s.floorName ? ` · ${s.floorName}` : ""}
        </button>
      ))}
    </div>
  );
}

/**
 * Asked after photos upload: where were they taken? Tap the sheet, then
 * save; or say they are not on any plan; or skip for now.
 */
export function PlanPicker({
  sheets,
  count,
  ghost,
  onSave,
  onClose,
}: {
  sheets: PlanSheetSummary[];
  count: number;
  ghost: { sheetId: string; x: number; y: number } | null;
  onSave: (pin: PlanPin | null) => Promise<boolean>;
  onClose: () => void;
}) {
  const [sheetId, setSheetId] = useState(ghost?.sheetId ?? sheets[0]?.id ?? "");
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const sheet = sheets.find((s) => s.id === sheetId) ?? sheets[0];
  if (!sheet) return null;

  async function save(pin: PlanPin | null) {
    setSaving(true);
    const ok = await onSave(pin);
    setSaving(false);
    if (ok) onClose();
  }

  const photos = count === 1 ? "this photo" : `these ${count} photos`;
  return (
    <div role="dialog" aria-modal="true" aria-label="Pin on plan" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
      <div className="max-h-[100dvh] w-full max-w-3xl space-y-3 overflow-y-auto rounded-t-2xl bg-surface p-4 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Where was {photos} taken?</h3>
            <p className="text-xs text-muted">
              Tap the plan, then save.{ghost ? " The dashed ring is where the last photo of this item went." : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-sm text-muted hover:text-foreground" aria-label="Close">
            ✕
          </button>
        </div>
        <SheetTabs
          sheets={sheets}
          active={sheet.id}
          onChange={(id) => {
            setSheetId(id);
            setDraft(null);
          }}
        />
        <PlanSheetCanvas
          sheet={sheet}
          ghost={ghost && ghost.sheetId === sheet.id ? ghost : null}
          draft={draft}
          onTap={(x, y) => setDraft({ x, y })}
        />
        <div className="flex flex-wrap gap-2">
          <Button disabled={saving || !draft} onClick={() => draft && save({ sheetId: sheet.id, x: draft.x, y: draft.y })}>
            {saving ? "Saving..." : "Save pin"}
          </Button>
          {ghost && ghost.sheetId === sheet.id ? (
            <Button variant="secondary" disabled={saving} onClick={() => save({ sheetId: ghost.sheetId, x: ghost.x, y: ghost.y })}>
              Same spot as last
            </Button>
          ) : null}
          <Button variant="secondary" disabled={saving} onClick={() => save({ notOnPlan: true })}>
            Not on plan
          </Button>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Skip
          </Button>
        </div>
      </div>
    </div>
  );
}

const SHEET_CATEGORIES: Array<[string, string]> = [
  ["FFE_PLAN", "Equipment (FF&E) plan"],
  ["FLOOR_PLAN", "Floor plan"],
  ["SITE_PLAN", "Site plan"],
  ["REFLECTED_CEILING_PLAN", "Ceiling plan"],
  ["ROOF_PLAN", "Roof plan"],
  ["OTHER", "Other drawing"],
];

/** Adds a plan sheet: an image of a drawing, kept private to the organization. */
export function PlanSheetUploader({ propertyId, onAdded }: { propertyId: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return setError("Choose an image of the sheet");
    setBusy(true);
    setError(null);
    try {
      const contentType = file.type || "image/jpeg";
      const signed = await apiRequest("/api/v1/overlays/upload-url", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, contentType }),
      });
      if (!signed.ok) throw new Error(signed.error);
      const { url, key } = signed.data as { url: string; key: string };
      const put = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": contentType } });
      if (!put.ok) throw new Error(`Storage refused the file (HTTP ${put.status})`);
      const created = await apiRequest(`/api/v1/properties/${propertyId}/overlays`, {
        method: "POST",
        body: JSON.stringify({
          kind: "RASTER",
          category: form.get("category"),
          name: String(form.get("name") || file.name),
          storageKey: key,
          mimeType: contentType,
        }),
      });
      if (!created.ok) throw new Error(created.error);
      setOpen(false);
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Add plan sheet
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-border p-3">
      <input name="name" placeholder="Sheet name, e.g. Kitchen equipment plan" className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
      <select name="category" defaultValue="FFE_PLAN" className="w-full rounded-lg border border-border px-3 py-2 text-sm">
        {SHEET_CATEGORIES.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label className="block text-sm">
        <span className="text-xs text-muted">Image of the sheet (PNG, JPEG or WebP, up to 40 MB)</span>
        <input type="file" name="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full text-sm" />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-[var(--band-critical)]">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Uploading..." : "Add sheet"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <p className="text-[11px] text-muted">Sheets are private to your organization and are not shown on the site map.</p>
    </form>
  );
}
