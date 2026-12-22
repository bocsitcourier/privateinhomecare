import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { isFacilityIndexable } from "@shared/facility-seo";
import type { Facility } from "@shared/schema";

/** Directory listings in one city. The server renders the same list (server/seo/facility.ts). */
export default function NearbyFacilities({ city, facilityType }: { city: string; facilityType?: string }) {
  const { data = [] } = useQuery<Facility[]>({
    queryKey: ["/api/facilities", "city", city],
    queryFn: async () => {
      const res = await fetch(`/api/facilities?city=${encodeURIComponent(city)}`);
      if (!res.ok) throw new Error("Failed to load facilities");
      return res.json();
    },
  });
  const facilities = data.filter((f) => isFacilityIndexable(f) && (!facilityType || f.facilityType === facilityType));
  if (!facilities.length) return null;

  return (
    <section className="py-12 container mx-auto px-4 max-w-6xl" data-testid="section-nearby-facilities">
      <h2 className="text-2xl font-bold mb-4">Senior care facilities in {city}, MA</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {facilities.map((f) => (
          <li key={f.id}>
            <Link href={`/facility/${f.slug}`} className="underline hover:text-primary">{f.name}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
