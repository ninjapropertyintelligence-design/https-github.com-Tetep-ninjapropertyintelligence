import { describe, expect, it } from "vitest";
import { Role } from "@/generated/prisma/client";
import { isOwnVendorJob } from "@/lib/tenant-scope";

const operator = { isPlatformAdmin: true, impersonation: null, role: Role.VENDOR, organizationId: "org1", vendorId: "v1" };
const job = { organizationId: "org1", vendorId: "v1" };

describe("isOwnVendorJob", () => {
  it("is true for the platform operator who is the job's vendor, in its organization", () => {
    expect(isOwnVendorJob(operator, job)).toBe(true);
  });

  it("is false for a plain vendor, who is not the platform operator", () => {
    expect(isOwnVendorJob({ ...operator, isPlatformAdmin: false }, job)).toBe(false);
  });

  it("is false when the job is another vendor's, another organization's, or has no vendor", () => {
    expect(isOwnVendorJob(operator, { ...job, vendorId: "v2" })).toBe(false);
    expect(isOwnVendorJob(operator, { ...job, organizationId: "org2" })).toBe(false);
    expect(isOwnVendorJob(operator, { ...job, vendorId: null })).toBe(false);
  });

  it("is false for an operator without a vendor role, or while impersonating", () => {
    expect(isOwnVendorJob({ ...operator, role: Role.OWNER }, job)).toBe(false);
    expect(isOwnVendorJob({ ...operator, vendorId: null }, job)).toBe(false);
    expect(
      isOwnVendorJob({ ...operator, impersonation: { sessionId: "s" } as never }, job),
    ).toBe(false);
  });
});
