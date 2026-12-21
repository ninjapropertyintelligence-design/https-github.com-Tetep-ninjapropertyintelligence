"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { FIELD } from "./form-styles";

/** Makes a vendor company available to a customer. Its logins are added under Vendors for that customer. */
export function VendorAssignRow({
  companyId,
  customers,
}: {
  companyId: string;
  customers: Array<{ id: string; name: string; assigned: boolean }>;
}) {
  const router = useRouter();
  const [organizationId, setOrganizationId] = useState(customers[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (customers.length === 0) return <p className="text-xs text-muted">Add a customer first.</p>;
  const selected = customers.find((c) => c.id === organizationId);

  async function assign() {
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/api/v1/admin/vendor-companies/${companyId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      setMessage({ ok: true, text: "Assigned. Add its people's logins under Vendors for that customer." });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiClientError ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} className={`${FIELD} !w-auto`}>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.assigned ? " ✓" : ""}
            </option>
          ))}
        </select>
        <Button variant="secondary" type="button" disabled={busy || selected?.assigned} onClick={assign}>
          {selected?.assigned ? "Already assigned" : "Assign to customer"}
        </Button>
      </div>
      {message ? <p className={`text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
    </div>
  );
}
