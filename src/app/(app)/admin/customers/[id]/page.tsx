import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session-context";
import { getCustomer } from "@/lib/platform-admin-service";
import { ApiError } from "@/lib/api-error";
import { ROLE_LABELS } from "@/lib/role-labels";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InvitePersonForm } from "@/components/admin/InvitePersonForm";
import { OpenCustomerButton } from "@/components/admin/OpenCustomerButton";

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!ctx.isPlatformAdmin) redirect("/dashboard");

  const { id } = await params;
  const customer = await getCustomer(ctx, id).catch((err) => {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  });
  if (!customer) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/customers"
            className="text-xs text-muted hover:underline"
          >
            ← All customers
          </Link>
          <h1 className="text-xl font-semibold text-foreground">
            {customer.name}
          </h1>
          <p className="text-sm text-muted">
            {customer._count.properties}{" "}
            {customer._count.properties === 1 ? "location" : "locations"} ·{" "}
            {customer.subscription?.plan.name ?? "No plan"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <OpenCustomerButton organizationId={customer.id} to="/properties">
            Add &amp; manage locations
          </OpenCustomerButton>
          <OpenCustomerButton
            organizationId={customer.id}
            to="/capture-jobs"
            variant="secondary"
          >
            Assign locations to vendors
          </OpenCustomerButton>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="People" />
          <CardBody className="p-0">
            {customer.memberships.length === 0 &&
            customer.invitations.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted">
                Nobody has access yet. Invite someone below.
              </p>
            ) : (
              <ul>
                {customer.memberships.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between border-b border-border px-5 py-2.5 text-sm last:border-0"
                  >
                    <div>
                      <p className="text-foreground">{m.user.name}</p>
                      <p className="text-xs text-muted">{m.user.email}</p>
                    </div>
                    <span className="text-xs text-muted">
                      {ROLE_LABELS[m.role]}
                      {m.vendor ? ` · ${m.vendor.name}` : ""}
                    </span>
                  </li>
                ))}
                {customer.invitations.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center justify-between border-b border-border px-5 py-2.5 text-sm last:border-0"
                  >
                    <p className="text-foreground">{i.email}</p>
                    <span className="text-xs text-amber-700">
                      Invited · {ROLE_LABELS[i.role]}
                      {i.vendor ? ` · ${i.vendor.name}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Vendors"
            subtitle="Companies that can be sent to this customer's locations."
            action={
              <Link
                href="/admin/vendors"
                className="text-xs text-brand hover:underline"
              >
                Manage vendors
              </Link>
            }
          />
          <CardBody className="p-0">
            {customer.vendors.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted">
                No vendors assigned yet.
              </p>
            ) : (
              <ul>
                {customer.vendors.map((v) => (
                  <li
                    key={v.id}
                    className="border-b border-border px-5 py-2.5 text-sm last:border-0"
                  >
                    <p className="text-foreground">{v.name}</p>
                    <p className="text-xs text-muted">{v.trade ?? "—"}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <InvitePersonForm
        organizationId={customer.id}
        vendors={customer.vendors.map((v) => ({ id: v.id, name: v.name }))}
      />
    </div>
  );
}
