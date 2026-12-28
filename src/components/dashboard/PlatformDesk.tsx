import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { WaitingSites } from "@/components/capture/WaitingSites";
import type { listSitesAwaitingReview } from "@/lib/platform-capture-service";

const TOOLS = [
  { href: "/admin/capture-jobs", label: "Capture jobs", hint: "Order, track and approve work" },
  { href: "/admin/customers", label: "Customers", hint: "Companies, their sites and people" },
  { href: "/admin/vendors", label: "Vendors", hint: "Capture companies and their logins" },
  { href: "/admin", label: "Platform health", hint: "Usage, failures, audit log, integrations" },
];

/**
 * The platform team's half of the one dashboard: submitted work waiting for
 * approval, and a way into each platform tool. The vendor's own work sits
 * below it on the same page.
 */
export function PlatformDesk({ waiting }: { waiting: Awaited<ReturnType<typeof listSitesAwaitingReview>> }) {
  return (
    <div className="space-y-4">
      {waiting.length > 0 ? (
        <WaitingSites sites={waiting} />
      ) : (
        <p className="rounded-xl border border-border bg-surface px-5 py-4 text-sm text-muted">
          Nothing is waiting for your approval.
        </p>
      )}
      <Card>
        <CardHeader title="Platform tools" />
        <CardBody className="p-0">
          <ul className="grid grid-cols-1 sm:grid-cols-2">
            {TOOLS.map((tool) => (
              <li key={tool.href} className="border-b border-border last:border-0 sm:[&:nth-child(odd)]:border-r">
                <Link href={tool.href} className="block px-5 py-3 transition hover:bg-background">
                  <p className="text-sm font-medium text-foreground">{tool.label}</p>
                  <p className="text-xs text-muted">{tool.hint}</p>
                </Link>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
