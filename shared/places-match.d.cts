export const PLACE_FIELDS: string[];
export function isSameBusiness(listing: { name: string; city: string; facilityType?: string }, place: { displayName?: { text: string }; formattedAddress?: string }, towns: string[]): boolean;
export function findMatch<T extends { displayName?: { text: string }; formattedAddress?: string }>(listing: { name: string; city: string; facilityType?: string }, places: T[], towns: string[]): T | undefined;
export function findRelocated<T extends { displayName?: { text: string }; formattedAddress?: string }>(listing: { name: string; city: string; facilityType?: string }, places: T[], towns: string[]): T | undefined;
export function townName(address: string): string | undefined;
