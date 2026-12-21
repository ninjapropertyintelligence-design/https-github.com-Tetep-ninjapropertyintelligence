import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session-context";
import {
  listCustomers,
  listVendorCompanies,
} from "@/lib/platform-admin-service";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { NewVendorCompanyForm } from "@/components/admin/NewVendorCompanyForm";
import { VendorAssignRow } from "@/components/admin/VendorAssignRow";

export default async function VendorDirectoryPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!ctx.isPlatformAdmin) redirect("/dashboard");

  const [companies, customers] = await Promise.all([
    listVendorCompanies(ctx),
    listCustomers(ctx),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Vendor Directory</h1>
        <p className="text-sm text-muted">
          Capture and trade companies you work with. One vendor can serve many
          customers; each customer only ever sees its own jobs with them.
        </p>
      </div>

      <NewVendorCompanyForm />

      {companies.length === 0 ? (
        <p className="text-sm text-muted">
          No vendors yet. Add the first one above.
        </p>
      ) : (
        <div className="space-y-4">
          {companies.map((c) => {
            const assigned = new Set(c.customers.map((x) => x.id));
            return (
              <Card key={c.id}>
                <CardHeader
                  title={c.name}
                  subtitle={
                    [c.trade, c.contactEmail, c.contactPhone]
                      .filter(Boolean)
                      .join(" · ") || "No contact details"
                  }
                />
                <CardBody className="space-y-3 text-sm">
                  <p className="text-xs text-muted">
                    Serves:{" "}
                    {c.customers.length === 0
                      ? "no customers yet"
                      : c.customers.map((x) => x.name).join(", ")}
                  </p>
                  <VendorAssignRow
                    companyId={c.id}
                    customers={customers.map((o) => ({
                      id: o.id,
                      name: o.name,
                      assigned: assigned.has(o.id),
                    }))}
                  />
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
