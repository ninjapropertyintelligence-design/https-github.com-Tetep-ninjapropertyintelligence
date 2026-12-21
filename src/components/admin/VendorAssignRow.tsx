"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { FIELD } from "./form-styles";

/** Assign a vendor to a customer, and optionally give one of its people a login there. */
export function VendorAssignRow({
  companyId,
  customers,
}: {
  companyId: string;
  customers: Array<{ id: string; name: string; assigned: boolean }>;
}) {
  const router = useRouter();
  const [organizationId, setOrganizationId] = useState(customers[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  if (customers.length === 0)
    return <p className="text-xs text-muted">Add a customer first.</p>;
  const selected = customers.find((c) => c.id === organizationId);

  async function run(kind: "assign" | "invite") {
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/api/v1/admin/vendor-companies/${companyId}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "assign" ? { organizationId } : { organizationId, email },
        ),
      });
      setMessage({
        ok: true,
        text: kind === "assign" ? "Assigned." : `Invitation sent to ${email}.`,
      });
      if (kind === "invite") setEmail("");
      router.refresh();
    } catch (err) {
      setMessage({
        ok: false,
        text:
          err instanceof ApiClientError ? err.message : "Something went wrong",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={organizationId}
          onChange={(e) => setOrganizationId(e.target.value)}
          className={`${FIELD} !w-auto`}
        >
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.assigned ? " ✓" : ""}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          type="button"
          disabled={busy || selected?.assigned}
          onClick={() => run("assign")}
        >
          {selected?.assigned ? "Already assigned" : "Assign to customer"}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${FIELD} !w-64`}
          placeholder="Vendor person's email"
        />
        <Button
          variant="secondary"
          type="button"
          disabled={busy || !email}
          onClick={() => run("invite")}
        >
          Invite to selected customer
        </Button>
      </div>
      {message ? (
        <p
          className={`text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
