/**
 * Which of a user's memberships a request acts under.
 *
 * A person can belong to several organizations, each with its own role: an
 * Owner at one customer and a capture vendor at another. The one they chose
 * (kept in a cookie) wins; the cookie is only a preference, so an id that is
 * not one of their memberships, such as one left over from a membership that
 * was removed, is ignored rather than trusted. With no usable choice the
 * earliest membership is used, so the default does not change between requests.
 */
export function chooseActiveMembership<T extends { organizationId: string; createdAt: Date }>(
  memberships: T[],
  preferredOrganizationId: string | undefined,
): T | undefined {
  if (preferredOrganizationId) {
    const chosen = memberships.find((m) => m.organizationId === preferredOrganizationId);
    if (chosen) return chosen;
  }
  return [...memberships].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
}
