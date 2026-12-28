"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface SwitchableOrganization {
  id: string;
  name: string;
  roleLabel: string;
}

/**
 * Moves between the organizations a person belongs to, each with its own role.
 * Switching goes to the dashboard and refreshes, because the pages, the navigation and the
 * dashboard all differ by role.
 */
export function OrgSwitcher({ organizations, activeId }: { organizations: SwitchableOrganization[]; activeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(organizationId: string) {
    if (organizationId === activeId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/session/organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setError(typeof payload?.error === "string" ? payload.error : "Could not switch organization");
        setBusy(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Could not reach the server");
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-white/10 px-4 py-3">
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-shell-muted" htmlFor="org-switcher">
        Organization
      </label>
      <select
        id="org-switcher"
        value={activeId}
        disabled={busy}
        onChange={(e) => void change(e.target.value)}
        className="mt-1 w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white outline-none"
      >
        {organizations.map((o) => (
          <option key={o.id} value={o.id} className="text-black">
            {o.name} · {o.roleLabel}
          </option>
        ))}
      </select>
      {error ? <p role="alert" className="mt-1 text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
