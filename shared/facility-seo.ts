// Thin-content guardrail shared by the server (sitemap, HTML injection) and the client.
export const MIN_FACILITY_DESCRIPTION = 50;

export function isFacilityIndexable(f: {
  description?: string | null;
  isClosed?: string | null;
  businessStatus?: string | null;
}): boolean {
  if (f.isClosed === "yes" || f.businessStatus === "CLOSED_PERMANENTLY") return false;
  return (f.description ?? "").trim().length >= MIN_FACILITY_DESCRIPTION;
}
