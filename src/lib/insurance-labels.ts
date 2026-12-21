/** Display labels for insurance records. No server imports, so client components can use it. */
export const POLICY_TYPE_LABELS = {
  PROPERTY: "Property",
  GENERAL_LIABILITY: "General liability",
  BUSINESS_INTERRUPTION: "Business interruption",
  WORKERS_COMPENSATION: "Workers' compensation",
  EQUIPMENT_BREAKDOWN: "Equipment breakdown",
  OTHER: "Other",
} as const;

export type PolicyTypeKey = keyof typeof POLICY_TYPE_LABELS;

/** A renewal date is a calendar day: shown in UTC so no timezone moves it a day. */
export function formatRenewalDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
