"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";

const FIELD =
  "w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand";

const DELIVERABLES: Array<{ key: string; label: string }> = [
  { key: "IMAGE_360", label: "360° images" },
  { key: "PHOTOS", label: "Photos" },
  { key: "MATTERPORT", label: "Matterport scan" },
  { key: "DRONE", label: "Drone" },
  { key: "CONDITION_SCORES", label: "Condition scores" },
];

/**
 * Sends a vendor to locations. Creating and issuing are one click here
 * because the only reason to fill this in is to dispatch the work; issuing is
 * what gives the vendor access to exactly these locations.
 */
export function NewCaptureJobForm({
  vendors,
  properties,
}: {
  vendors: Array<{ id: string; name: string }>;
  properties: Array<{ id: string; name: string; city: string }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [dueDate, setDueDate] = useState("");
  const [instructions, setInstructions] = useState("");
  const [deliverables, setDeliverables] = useState<string[]>([
    "IMAGE_360",
    "PHOTOS",
  ]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const job = await apiFetch<{ id: string }>("/api/v1/capture-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          vendorId,
          instructions: instructions || null,
          dueDate: dueDate || null,
          propertyIds: selected,
          deliverables,
        }),
      });
      await apiFetch(`/api/v1/capture-jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "issue" }),
      });
      router.push(`/capture-jobs/${job.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Something went wrong",
      );
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" onClick={() => setOpen(true)}>
        Assign locations to a vendor
      </Button>
    );
  }

  const blocker =
    vendors.length === 0
      ? "No vendor is assigned to this customer yet. Assign one from Platform Admin → Vendors."
      : properties.length === 0
        ? "Add a location first."
        : null;

  return (
    <Card>
      <CardHeader
        title="Assign locations to a vendor"
        subtitle="The vendor can open exactly these locations, and only until you accept their work."
      />
      <CardBody>
        {blocker ? (
          <p className="text-sm text-muted">{blocker}</p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={FIELD}
                placeholder="Job title (e.g. Spring 360 scan)"
              />
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className={FIELD}
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-muted">
                What the vendor must deliver at each location
              </p>
              <div className="flex flex-wrap gap-3 text-sm">
                {DELIVERABLES.map((d) => (
                  <label key={d.key} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={deliverables.includes(d.key)}
                      onChange={() =>
                        setDeliverables(toggle(deliverables, d.key))
                      }
                    />
                    {d.label}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-xs font-medium text-muted">
                  Locations ({selected.length} selected)
                </p>
                <button
                  type="button"
                  className="text-xs text-brand hover:underline"
                  onClick={() =>
                    setSelected(
                      selected.length === properties.length
                        ? []
                        : properties.map((p) => p.id),
                    )
                  }
                >
                  {selected.length === properties.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-lg border border-border p-2 text-sm">
                {properties.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 px-1 py-0.5"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={() => setSelected(toggle(selected, p.id))}
                    />
                    {p.name}{" "}
                    <span className="text-xs text-muted">{p.city}</span>
                  </label>
                ))}
              </div>
            </div>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={2}
              className={FIELD}
              placeholder="Instructions for the vendor (optional)"
            />
            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={
                  busy ||
                  selected.length === 0 ||
                  deliverables.length === 0 ||
                  !vendorId
                }
              >
                {busy ? "Sending..." : "Send to vendor"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
          </form>
        )}
      </CardBody>
    </Card>
  );
}
