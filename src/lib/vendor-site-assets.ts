/**
 * A site's equipment, as a vendor needs it: what is there, where, and which
 * pieces they have already photographed on this job. Read-only and deliberately
 * leaves out everything about money and condition (cost, scores, risk), because
 * a vendor sees assigned work, not the customer's books.
 */

export type VendorSiteAssetInput = {
  id: string;
  name: string;
  assetType: string;
  customerAssetId: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  area: { name: string } | null;
};

export type VendorSiteAsset = Omit<VendorSiteAssetInput, "area"> & { photographed: boolean };

export type VendorSiteAssetGroup = { area: string; assets: VendorSiteAsset[] };

export const NO_AREA = "Not placed in an area";

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Groups by area (named areas first, in name order), assets within an area by tag then name. */
export function groupSiteAssets(assets: VendorSiteAssetInput[], photographedIds: Set<string>) {
  const groups = new Map<string, VendorSiteAsset[]>();
  for (const { area, ...asset } of assets) {
    const key = area?.name?.trim() || NO_AREA;
    const list = groups.get(key) ?? [];
    list.push({ ...asset, photographed: photographedIds.has(asset.id) });
    groups.set(key, list);
  }
  const result: VendorSiteAssetGroup[] = [...groups.entries()]
    .map(([area, list]) => ({
      area,
      assets: list.sort((a, b) => byText(a.customerAssetId ?? "", b.customerAssetId ?? "") || byText(a.name, b.name)),
    }))
    .sort((a, b) => (a.area === NO_AREA ? 1 : b.area === NO_AREA ? -1 : byText(a.area, b.area)));
  return {
    groups: result,
    total: assets.length,
    photographed: assets.filter((a) => photographedIds.has(a.id)).length,
  };
}
