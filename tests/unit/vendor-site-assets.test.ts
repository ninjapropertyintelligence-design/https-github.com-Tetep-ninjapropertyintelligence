import { describe, expect, it } from "vitest";
import { NO_AREA, groupSiteAssets, type VendorSiteAssetInput } from "@/lib/vendor-site-assets";

const asset = (id: string, name: string, area: string | null, tag: string | null = null): VendorSiteAssetInput => ({
  id,
  name,
  assetType: "Cooler",
  customerAssetId: tag,
  manufacturer: null,
  model: null,
  serialNumber: null,
  area: area ? { name: area } : null,
});

describe("groupSiteAssets", () => {
  const list = [
    asset("a", "Walk-in", "Kitchen", "LENEXA-WIC-10"),
    asset("b", "Fryer", "Kitchen", "LENEXA-FRY-2"),
    asset("c", "Fryer 2", "Kitchen", "LENEXA-FRY-10"),
    asset("d", "Bar sink", "Bar"),
    asset("e", "Mystery unit", null),
  ];

  it("groups by area, named areas in order and unplaced last", () => {
    expect(groupSiteAssets(list, new Set()).groups.map((g) => g.area)).toEqual(["Bar", "Kitchen", NO_AREA]);
  });

  it("orders within an area by tag, numbers naturally", () => {
    const kitchen = groupSiteAssets(list, new Set()).groups.find((g) => g.area === "Kitchen")!;
    expect(kitchen.assets.map((a) => a.customerAssetId)).toEqual(["LENEXA-FRY-2", "LENEXA-FRY-10", "LENEXA-WIC-10"]);
  });

  it("marks what has been photographed and counts it", () => {
    const out = groupSiteAssets(list, new Set(["a", "d"]));
    expect(out.total).toBe(5);
    expect(out.photographed).toBe(2);
    expect(out.groups.flatMap((g) => g.assets).find((a) => a.id === "a")?.photographed).toBe(true);
  });

  it("does not carry any area object or money field into the result", () => {
    const first = groupSiteAssets(list, new Set()).groups[0].assets[0] as Record<string, unknown>;
    expect("area" in first).toBe(false);
    expect("replacementCost" in first).toBe(false);
  });
});
