import { Card, CardBody, CardHeader } from "@/components/ui/Card";

/**
 * Plain-language map of everything platform administration can do, so no one
 * has to read the code to find out. Keep in step with src/app/api/v1/admin/*.
 */
const SECTIONS: Array<{ title: string; items: Array<{ name: string; what: string }> }> = [
  {
    title: "Check on this page",
    items: [
      { name: "Health tiles", what: "Counts of organizations, active users and properties, plus failed drone captures and failed processing jobs. Red means something needs attention." },
      { name: "Organizations", what: "Every customer with their plan, property count and user count." },
      { name: "Recent Audit Log", what: "The 15 latest actions across all customers: what happened, which customer, who did it." },
    ],
  },
  {
    title: "Act on this page",
    items: [
      { name: "Support Access", what: "Open a customer's account read-only to help them. Needs a reason of 10+ characters, is logged to the customer's own audit trail, and ends after 60 minutes. Customers can turn it off." },
      { name: "Integrations: retry / reindex", what: "Retry a failed Matterport connection or drone capture, or reindex a document that failed to index." },
    ],
  },
  {
    title: "Background jobs (API only, no buttons here yet)",
    items: [
      { name: "Retention run", what: "POST /api/v1/admin/retention/run. Permanently deletes data whose grace period has ended. Destructive." },
      { name: "Storage tiering", what: "POST /api/v1/admin/storage-tiering/run. Moves old files to cheaper storage for opted-in customers. Deep archive is hard to undo." },
      { name: "Webhook delivery", what: "POST /api/v1/admin/webhooks/deliver. Sends every outbound webhook that is due." },
      { name: "Photo analysis", what: "POST /api/v1/admin/photo-analysis/run. Works through queued photo analyses. Spends AI calls for all customers." },
      { name: "DroneDeploy import", what: "POST /api/v1/admin/dronedeploy/run. One import pass over every connected customer." },
      { name: "Storage usage sampling", what: "POST /api/v1/admin/usage/sample-storage. Records storage cost; needs the period it covers. A wrong period misprices every customer." },
    ],
  },
  {
    title: "Reports and settings (API only)",
    items: [
      { name: "Activation funnel", what: "GET /api/v1/admin/analytics/activation. How far customers get through onboarding." },
      { name: "Cost rates", what: "GET/POST /api/v1/admin/cost-rates. Your own input costs; changing a rate changes every cost report." },
    ],
  },
];

export function AdminGuide() {
  return (
    <Card>
      <CardHeader
        title="What you can do here"
        subtitle="Platform admins only. Everything on this page spans all customers."
      />
      <CardBody>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {SECTIONS.map((s) => (
            <div key={s.title}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{s.title}</h3>
              <ul className="space-y-2 text-sm">
                {s.items.map((i) => (
                  <li key={i.name}>
                    <span className="font-medium text-foreground">{i.name}.</span>{" "}
                    <span className="text-muted">{i.what}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
