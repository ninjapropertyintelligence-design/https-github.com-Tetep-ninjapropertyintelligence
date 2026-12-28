import type { VendorSiteAssetGroup } from "@/lib/vendor-site-assets";

/**
 * The equipment at one site, for the vendor on the job: where each piece is,
 * what to look for on its plate, and whether it has been photographed yet.
 * Read-only. A server component: it only displays.
 */
export function VendorSiteAssets({
  groups,
  total,
  photographed,
}: {
  groups: VendorSiteAssetGroup[];
  total: number;
  photographed: number;
}) {
  if (total === 0) {
    return (
      <p className="mt-3 rounded-lg border border-border px-3 py-2 text-sm text-muted">
        No equipment list has been loaded for this site yet. Ask the platform team if you expected one.
      </p>
    );
  }
  return (
    <details className="mt-3 overflow-hidden rounded-lg border border-border">
      <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-medium text-foreground">
        Site equipment ({total}) <span className="font-normal text-muted">· {photographed} photographed on this job</span>
      </summary>
      <div className="border-t border-border">
        {groups.map((group) => (
          <section key={group.area}>
            <h4 className="bg-background px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
              {group.area} ({group.assets.length})
            </h4>
            <ul>
              {group.assets.map((asset) => (
                <li key={asset.id} className="flex items-start justify-between gap-3 border-t border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{asset.name}</p>
                    <p className="text-xs text-muted">
                      {[asset.customerAssetId, asset.assetType].filter(Boolean).join(" · ")}
                    </p>
                    {asset.manufacturer || asset.model || asset.serialNumber ? (
                      <p className="text-xs text-muted">
                        {[asset.manufacturer, asset.model, asset.serialNumber ? `S/N ${asset.serialNumber}` : null].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      asset.photographed ? "border-green-200 bg-green-50 text-green-700" : "border-zinc-200 bg-zinc-50 text-zinc-600"
                    }`}
                  >
                    {asset.photographed ? "Photographed" : "Not yet"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
