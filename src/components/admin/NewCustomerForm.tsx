"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { FIELD, LABEL } from "./form-styles";

/** Sign up a customer, and optionally invite the person who will run it. */
export function NewCustomerForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminRole, setAdminRole] = useState("PORTFOLIO_ADMIN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<{ organization: { id: string } }>(
        "/api/v1/admin/organizations",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            firstAdmin: adminEmail
              ? { email: adminEmail, name: adminName || null, role: adminRole }
              : undefined,
          }),
        },
      );
      router.push(`/admin/customers/${created.organization.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Something went wrong",
      );
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="New customer"
        subtitle="A company with its own locations, people and data, kept separate from every other customer."
      />
      <CardBody>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className={LABEL}>Company name</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD}
              placeholder="Five Four Restaurants"
            />
          </div>
          <p className="pt-1 text-xs font-medium text-muted">
            Who runs it (optional — they get an email invitation)
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className={FIELD}
              placeholder="Email"
            />
            <input
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              className={FIELD}
              placeholder="Name"
            />
            <select
              value={adminRole}
              onChange={(e) => setAdminRole(e.target.value)}
              className={FIELD}
            >
              <option value="PORTFOLIO_ADMIN">Portfolio Admin</option>
              <option value="OWNER">Owner</option>
            </select>
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button type="submit" disabled={busy || name.trim().length < 2}>
            {busy ? "Creating..." : "Create customer"}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
