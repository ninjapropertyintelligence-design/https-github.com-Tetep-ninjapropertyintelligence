"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/components/settings/api-request";
import { POLICY_TYPE_LABELS, formatRenewalDate, type PolicyTypeKey } from "@/lib/insurance-labels";
import { auditDueDate, daysBetween, renewalStatus, type RenewalStatus } from "@/lib/insurance-dates";

export interface PolicyRow {
  id: string;
  policyType: PolicyTypeKey;
  providerName: string;
  brokerName: string | null;
  brokerEmail: string | null;
  brokerPhone: string | null;
  contactName: string | null;
  /** ISO timestamp of midnight UTC on the renewal date. */
  renewalDate: string;
}

const INPUT = "w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand";

const STATUS_PILL: Record<RenewalStatus, { label: string; className: string }> = {
  upcoming: { label: "Upcoming", className: "bg-zinc-100 text-zinc-600" },
  audit_window: { label: "Audit window open", className: "bg-amber-50 text-amber-700" },
  audit_due: { label: "Audit report due now", className: "bg-red-50 text-red-700" },
  lapsed: { label: "Renewal date passed — update it", className: "bg-red-50 text-red-700" },
};

export function InsurancePolicies({ propertyId, policies }: { propertyId: string; policies: PolicyRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(url: string, method: "POST" | "PATCH", body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await apiRequest(url, { method, body: JSON.stringify(body) });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function remove(policy: PolicyRow) {
    if (!window.confirm(`Remove the ${policy.providerName} record? This only removes it from this platform.`)) return;
    setBusy(true);
    const res = await apiRequest(`/api/v1/insurance/${policy.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) setError(res.error);
    else router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted">
          Visible only to Owners and Portfolio Admins. Stored so each audit can be timed to renewal — nothing here is shared with an insurer or broker.
        </p>
        {!adding ? (
          <Button
            variant="secondary"
            onClick={() => {
              setAdding(true);
              setEditing(null);
              setError(null);
            }}
          >
            Add insurance
          </Button>
        ) : null}
      </div>

      {adding ? (
        <PolicyForm
          submitLabel="Add"
          busy={busy}
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            if (await save(`/api/v1/properties/${propertyId}/insurance`, "POST", body)) setAdding(false);
          }}
        />
      ) : null}
      {error ? <p className="text-sm text-[var(--band-critical)]">{error}</p> : null}

      {policies.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-5 py-6 text-center text-sm text-muted">
          No insurance recorded yet. Add the provider and renewal date and we will remind you 90 days ahead.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {policies.map((p) =>
            editing === p.id ? (
              <li key={p.id} className="p-3">
                <PolicyForm
                  initial={p}
                  submitLabel="Save"
                  busy={busy}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (body) => {
                    if (await save(`/api/v1/insurance/${p.id}`, "PATCH", body)) setEditing(null);
                  }}
                />
              </li>
            ) : (
              <PolicyRowView
                key={p.id}
                policy={p}
                busy={busy}
                onEdit={() => {
                  setEditing(p.id);
                  setAdding(false);
                  setError(null);
                }}
                onRemove={() => remove(p)}
              />
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function PolicyRowView({ policy, busy, onEdit, onRemove }: { policy: PolicyRow; busy: boolean; onEdit: () => void; onRemove: () => void }) {
  const renewal = new Date(policy.renewalDate);
  const status = renewalStatus(renewal);
  const pill = STATUS_PILL[status];
  const days = daysBetween(new Date(), renewal);
  const contact = [policy.brokerName, policy.brokerEmail, policy.brokerPhone].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm">
      <div className="space-y-0.5">
        <p className="font-medium text-foreground">
          {policy.providerName}
          <span className="ml-2 text-xs font-normal text-muted">{POLICY_TYPE_LABELS[policy.policyType]}</span>
        </p>
        <p className="text-xs text-muted">
          Renews {formatRenewalDate(policy.renewalDate)}
          {days >= 0 ? ` (in ${days} day${days === 1 ? "" : "s"})` : ""}
          {status !== "lapsed" ? ` · audit report by ${formatRenewalDate(auditDueDate(renewal).toISOString())}` : ""}
        </p>
        <p className="text-xs text-muted">Broker: {contact || "not recorded"}</p>
        {policy.contactName ? <p className="text-xs text-muted">Our contact: {policy.contactName}</p> : null}
        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${pill.className}`}>{pill.label}</span>
      </div>
      <div className="flex gap-1">
        <Button variant="ghost" disabled={busy} onClick={onEdit}>
          Edit
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}

function PolicyForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: PolicyRow;
  submitLabel: string;
  busy: boolean;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [policyType, setPolicyType] = useState<PolicyTypeKey>(initial?.policyType ?? "PROPERTY");
  const [providerName, setProviderName] = useState(initial?.providerName ?? "");
  const [brokerName, setBrokerName] = useState(initial?.brokerName ?? "");
  const [brokerEmail, setBrokerEmail] = useState(initial?.brokerEmail ?? "");
  const [brokerPhone, setBrokerPhone] = useState(initial?.brokerPhone ?? "");
  const [contactName, setContactName] = useState(initial?.contactName ?? "");
  const [renewalDate, setRenewalDate] = useState(initial ? initial.renewalDate.slice(0, 10) : "");

  function submit(e: FormEvent) {
    e.preventDefault();
    // Empty fields go as null so an edit can clear one; the server trims.
    void onSubmit({
      policyType,
      providerName,
      brokerName: brokerName || null,
      brokerEmail: brokerEmail || null,
      brokerPhone: brokerPhone || null,
      contactName: contactName || null,
      renewalDate,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-border bg-zinc-50 p-4 sm:grid-cols-2">
      <label className="space-y-1 text-xs text-muted">
        Provider (insurer) *
        <input className={INPUT} required maxLength={200} value={providerName} onChange={(e) => setProviderName(e.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted">
        Policy type *
        <select className={INPUT} value={policyType} onChange={(e) => setPolicyType(e.target.value as PolicyTypeKey)}>
          {Object.entries(POLICY_TYPE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted">
        Renewal date *
        <input className={INPUT} type="date" required value={renewalDate} onChange={(e) => setRenewalDate(e.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted">
        Broker or agent
        <input className={INPUT} maxLength={200} value={brokerName} onChange={(e) => setBrokerName(e.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted">
        Broker email
        <input className={INPUT} type="email" maxLength={200} value={brokerEmail} onChange={(e) => setBrokerEmail(e.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted">
        Broker phone
        <input className={INPUT} maxLength={50} value={brokerPhone} onChange={(e) => setBrokerPhone(e.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted sm:col-span-2">
        Who looks after this on your side
        <input className={INPUT} maxLength={200} value={contactName} onChange={(e) => setContactName(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
