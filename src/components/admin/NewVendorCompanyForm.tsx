"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { FIELD } from "./form-styles";

export function NewVendorCompanyForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [trade, setTrade] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/v1/admin/vendor-companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          trade: trade || null,
          contactEmail: contactEmail || null,
          contactPhone: contactPhone || null,
        }),
      });
      setName("");
      setTrade("");
      setContactEmail("");
      setContactPhone("");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Something went wrong",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="New vendor"
        subtitle="Register a capture or trade company once, then assign it to as many customers as it serves."
      />
      <CardBody>
        <form
          onSubmit={submit}
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          <input
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={FIELD}
            placeholder="Company name"
          />
          <input
            value={trade}
            onChange={(e) => setTrade(e.target.value)}
            className={FIELD}
            placeholder="Trade (e.g. 360 photography, drone)"
          />
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            className={FIELD}
            placeholder="Contact email"
          />
          <input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            className={FIELD}
            placeholder="Contact phone"
          />
          <div className="md:col-span-2">
            <Button type="submit" disabled={busy || name.trim().length < 2}>
              {busy ? "Saving..." : "Add vendor"}
            </Button>
          </div>
          {error ? (
            <p className="md:col-span-2 text-sm text-red-600">{error}</p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
