import Link from "next/link";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "media", label: "Media" },
  { key: "site-map", label: "Site Map" },
  { key: "exterior", label: "Exterior" },
  { key: "interior", label: "Interior" },
  { key: "360", label: "360° Views" },
  { key: "digital-twin", label: "Digital Twin" },
  { key: "assets", label: "Assets" },
  { key: "assessments", label: "Assessments" },
  { key: "issues", label: "Issues" },
  { key: "documents", label: "Documents" },
  { key: "projects", label: "Projects" },
  { key: "history", label: "History" },
  { key: "reports", label: "Reports" },
  // Owner-level information: the tab only exists for roles that may see it.
  { key: "insurance", label: "Insurance", restricted: true },
  { key: "ai", label: "AI" },
] as const;

export function PropertyTabs({ propertyId, active, showInsurance = false }: { propertyId: string; active: string; showInsurance?: boolean }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-border">
      {TABS.filter((tab) => !("restricted" in tab) || showInsurance).map((tab) => (
        <Link
          key={tab.key}
          href={`/properties/${propertyId}?tab=${tab.key}`}
          className={`shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition ${
            active === tab.key ? "border-brand text-brand" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
