import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session-context";
import { listPendingApprovals } from "@/lib/platform-admin-service";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { OpenCustomerButton } from "@/components/admin/OpenCustomerButton";
import { formatRelativeTime } from "@/lib/format";

export default async function ApprovalsPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!ctx.isPlatformAdmin) redirect("/dashboard");

  const pending = await listPendingApprovals(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Approvals</h1>
        <p className="text-sm text-muted">
          Work vendors have submitted. Nobody at the customer sees it until you
          accept it here; send it back and the vendor fixes it.
        </p>
      </div>

      <Card>
        <CardHeader title={`Waiting for review (${pending.length})`} />
        <CardBody className="p-0">
          {pending.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">
              Nothing is waiting. New vendor submissions appear here.
            </p>
          ) : (
            <ul>
              {pending.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 text-sm last:border-0"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {s.property.name}
                    </p>
                    <p className="text-xs text-muted">
                      {s.job.organization.name} · {s.job.title} ·{" "}
                      {s.job.vendor?.name ?? "No vendor"}
                      {s.submittedAt
                        ? ` · submitted ${formatRelativeTime(s.submittedAt)}`
                        : ""}
                    </p>
                  </div>
                  <OpenCustomerButton
                    organizationId={s.job.organizationId}
                    to={`/capture-jobs/${s.job.id}`}
                    variant="secondary"
                  >
                    Review
                  </OpenCustomerButton>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
