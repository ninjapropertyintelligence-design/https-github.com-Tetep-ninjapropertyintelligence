"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

/**
 * Shown on every page while a platform admin is working inside a customer.
 * Loud on purpose: everything done here is done in that customer's name and
 * data, and a screenshot should say so.
 */
export function OperatingBanner({ organizationName }: { organizationName: string }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    try {
      await apiFetch("/api/v1/admin/operate/end", { method: "POST" });
      router.push("/admin");
      router.refresh();
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-sm text-black">
      <span>
        <span className="font-semibold">Working inside {organizationName}</span>
        <span className="ml-3 opacity-80">as platform admin. Changes are made in this customer&apos;s account and logged under your name.</span>
      </span>
      <button onClick={leave} disabled={leaving} className="rounded-md bg-black/15 px-3 py-1 font-medium hover:bg-black/25 disabled:opacity-50">
        {leaving ? "Leaving..." : "Back to Platform Admin"}
      </button>
    </div>
  );
}
