"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";

const FIELD =
  "w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand";

/**
 * Adds a location. The address is geocoded on the server when no coordinates
 * are given, so the location appears on the map without further work.
 */
export function NewPropertyForm({
  portfolios,
}: {
  portfolios: Array<{
    id: string;
    name: string;
    regions: Array<{ id: string; name: string }>;
  }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [portfolioId, setPortfolioId] = useState(portfolios[0]?.id ?? "");
  const [f, setF] = useState({
    name: "",
    customerPropertyId: "",
    addressLine1: "",
    city: "",
    state: "",
    postalCode: "",
    propertyType: "Restaurant",
    regionId: "",
  });
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF((prev) => ({ ...prev, [k]: e.target.value }));
  const regions = portfolios.find((p) => p.id === portfolioId)?.regions ?? [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/v1/properties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...f,
          customerPropertyId: f.customerPropertyId || null,
          regionId: f.regionId || null,
          portfolioId,
        }),
      });
      setF({
        ...f,
        name: "",
        customerPropertyId: "",
        addressLine1: "",
        city: "",
        postalCode: "",
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Something went wrong",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" onClick={() => setOpen(true)}>
        Add location
      </Button>
    );
  }

  return (
    <Card className="w-full">
      <CardHeader title="Add a location" />
      <CardBody>
        <form
          onSubmit={submit}
          className="grid grid-cols-1 gap-3 md:grid-cols-3"
        >
          <input
            required
            value={f.name}
            onChange={set("name")}
            className={FIELD}
            placeholder="Name (e.g. Five Four — Downtown)"
          />
          <input
            value={f.customerPropertyId}
            onChange={set("customerPropertyId")}
            className={FIELD}
            placeholder="Customer's own site ID (optional)"
          />
          <input
            value={f.propertyType}
            onChange={set("propertyType")}
            className={FIELD}
            placeholder="Type"
          />
          <input
            required
            value={f.addressLine1}
            onChange={set("addressLine1")}
            className={`${FIELD} md:col-span-3`}
            placeholder="Street address"
          />
          <input
            required
            value={f.city}
            onChange={set("city")}
            className={FIELD}
            placeholder="City"
          />
          <input
            required
            value={f.state}
            onChange={set("state")}
            className={FIELD}
            placeholder="State"
          />
          <input
            required
            value={f.postalCode}
            onChange={set("postalCode")}
            className={FIELD}
            placeholder="Postal code"
          />
          <select
            value={portfolioId}
            onChange={(e) => setPortfolioId(e.target.value)}
            className={FIELD}
          >
            {portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={f.regionId}
            onChange={set("regionId")}
            className={FIELD}
          >
            <option value="">No region</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={busy}>
              {busy ? "Adding..." : "Add location"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
          </div>
          {error ? (
            <p className="text-sm text-red-600 md:col-span-3">{error}</p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
