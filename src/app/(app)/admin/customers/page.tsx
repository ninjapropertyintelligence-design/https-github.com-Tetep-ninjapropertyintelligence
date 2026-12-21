import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session-context";
import { listCustomers } from "@/lib/platform-admin-service";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { NewCustomerForm } from "@/components/admin/NewCustomerForm";
import { formatDate } from "@/lib/format";

export default async function CustomersPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!ctx.isPlatformAdmin) redirect("/dashboard");

  const customers = await listCustomers(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Customers</h1>
        <p className="text-sm text-muted">
          Every company on the platform. Open one to add its locations, send its
          vendors out, and give its people access.
        </p>
      </div>

      <NewCustomerForm />

      <Card>
        <CardHeader title={`All customers (${customers.length})`} />
        <CardBody className="p-0">
          {customers.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">
              No customers yet. Create the first one above.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Plan</th>
                  <th className="px-3 py-2.5 font-medium">Locations</th>
                  <th className="px-3 py-2.5 font-medium">People</th>
                  <th className="px-3 py-2.5 font-medium">Vendors</th>
                  <th className="px-5 py-2.5 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-5 py-2.5">
                      <Link
                        href={`/admin/customers/${c.id}`}
                        className="font-medium text-foreground hover:underline"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-muted">
                      {c.subscription?.plan.name ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {c._count.properties}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {c._count.memberships}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {c.vendorCount}
                    </td>
                    <td className="px-5 py-2.5 text-muted">
                      {formatDate(c.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
