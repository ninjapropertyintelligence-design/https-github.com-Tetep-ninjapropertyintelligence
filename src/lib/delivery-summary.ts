/**
 * What a vendor handed over for one site, in a line a reviewer can read
 * before opening the job, and which promised deliverables show nothing.
 */

export type DeliveryCounts = {
  photos: number;
  panoramas: number;
  droneImages: number;
  droneCaptures: number;
  matterport: number;
  videos: number;
};

export const NO_DELIVERY: DeliveryCounts = { photos: 0, panoramas: 0, droneImages: 0, droneCaptures: 0, matterport: 0, videos: 0 };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 photos · 4 360° views · 2 drone maps", or "Nothing uploaded". */
export function summarizeDelivery(c: DeliveryCounts): string {
  const parts = [
    c.photos > 0 ? plural(c.photos, "photo") : null,
    c.panoramas > 0 ? plural(c.panoramas, "360° view") : null,
    c.droneImages > 0 ? plural(c.droneImages, "drone photo") : null,
    c.droneCaptures > 0 ? plural(c.droneCaptures, "drone map") : null,
    c.matterport > 0 ? plural(c.matterport, "Matterport space") : null,
    c.videos > 0 ? plural(c.videos, "video") : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(" · ") : "Nothing uploaded";
}

const LABELS: Record<string, string> = {
  PHOTOS: "photos",
  IMAGE_360: "360° views",
  MATTERPORT: "Matterport",
  DRONE: "drone",
};

/**
 * The promised deliverables with nothing uploaded for them. Condition scores
 * are recorded rather than uploaded, so they are never reported here.
 */
export function emptyDeliverables(deliverables: string[], c: DeliveryCounts): string[] {
  const has: Record<string, boolean> = {
    PHOTOS: c.photos > 0,
    IMAGE_360: c.panoramas > 0,
    MATTERPORT: c.matterport > 0,
    DRONE: c.droneImages > 0 || c.droneCaptures > 0,
  };
  return deliverables.filter((d) => d in LABELS && !has[d]).map((d) => LABELS[d]);
}
