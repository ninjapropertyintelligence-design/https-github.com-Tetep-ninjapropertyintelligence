import { describe, expect, it } from "vitest";
import { NO_DELIVERY, emptyDeliverables, summarizeDelivery } from "@/lib/delivery-summary";

describe("summarizeDelivery", () => {
  it("says so when nothing was uploaded", () => {
    expect(summarizeDelivery(NO_DELIVERY)).toBe("Nothing uploaded");
  });

  it("lists only what is there, with singular and plural", () => {
    expect(summarizeDelivery({ ...NO_DELIVERY, photos: 12, panoramas: 1, droneCaptures: 2 })).toBe("12 photos · 1 360° view · 2 drone maps");
  });
});

describe("emptyDeliverables", () => {
  it("names promised deliverables that have nothing uploaded", () => {
    expect(emptyDeliverables(["PHOTOS", "IMAGE_360", "MATTERPORT", "DRONE"], { ...NO_DELIVERY, photos: 3 })).toEqual([
      "360° views",
      "Matterport",
      "drone",
    ]);
  });

  it("counts drone photos or a drone map as drone, and ignores condition scores", () => {
    expect(emptyDeliverables(["DRONE", "CONDITION_SCORES"], { ...NO_DELIVERY, droneImages: 4 })).toEqual([]);
    expect(emptyDeliverables(["DRONE"], { ...NO_DELIVERY, droneCaptures: 1 })).toEqual([]);
    expect(emptyDeliverables(["CONDITION_SCORES"], NO_DELIVERY)).toEqual([]);
  });
});
