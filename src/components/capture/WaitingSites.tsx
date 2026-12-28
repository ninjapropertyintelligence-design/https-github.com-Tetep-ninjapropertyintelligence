import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { formatDate, formatRelativeTime } from "@/lib/format";
import type { listSitesAwaitingReview } from "@/lib/platform-capture-service";

/** One row per submitted site, oldest first, so the longest wait is at the top. */
export function WaitingSites({ sites }: { sites: Awaited<ReturnType<typeof listSitesAwaitingReview>> }) {
  if (sites.length === 0) return null;
  return (
    <Card className="border-blue-200">
      <CardHeader
        title={`Waiting for your approval (${sites.length})`}
        subtitle="One row per submitted site, longest wait first. Open one to approve it or send it back."
      />
      <CardBody className="p-0">
        <ul>
          {sites.map((site) => (
            <li key={site.id} className="border-b border-border last:border-0">
              <Link
                href={`/capture-jobs/${site.job.id}`}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 transition hover:bg-background"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {site.property.name}
                    {site.property.city ? <span className="font-normal text-muted"> · {site.property.city}{site.property.state ? `, ${site.property.state}` : ""}</span> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {site.job.organization.name} · {site.job.vendor?.name ?? "No vendor assigned"} · {site.job.title}
                  </p>
                  <p className="mt-1 text-xs text-foreground">{site.summary}</p>
                  {site.empty.length > 0 ? (
                    <p className="mt-1 text-xs font-medium text-[var(--band-needs-attention)]">
                      Promised but nothing uploaded: {site.empty.join(", ")}
                    </p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right text-xs text-muted">
                  <p>{site.submittedAt ? `Submitted ${formatRelativeTime(site.submittedAt)}` : "Submitted"}</p>
                  {site.job.dueDate ? <p>Due {formatDate(site.job.dueDate)}</p> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
