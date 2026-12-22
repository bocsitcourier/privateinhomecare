import type { Facility } from "@shared/schema";
import crypto from "crypto";
import { findMatch } from "../shared/places-match.cjs";

const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY;
const PLACES_API_URL = "https://places.googleapis.com/v1/places:searchText";

export function createDataHash(data: { address?: string | null; phone?: string | null; rating?: string | null }): string {
  const hashInput = JSON.stringify({
    addr: data.address || "",
    ph: data.phone || "",
    rat: data.rating || "",
  });
  return crypto.createHash("md5").update(hashInput).digest("hex");
}

interface PlacePhoto {
  name: string;
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: Array<{
    displayName?: string;
    uri?: string;
    photoUri?: string;
  }>;
}

interface PlaceReview {
  name?: string;
  relativePublishTimeDescription?: string;
  rating?: number;
  text?: { text: string; languageCode: string };
  authorAttribution?: {
    displayName?: string;
    uri?: string;
    photoUri?: string;
  };
  publishTime?: string;
}

interface PlaceOpeningHours {
  openNow?: boolean;
  periods?: Array<{
    open: { day: number; hour: number; minute: number };
    close?: { day: number; hour: number; minute: number };
  }>;
  weekdayDescriptions?: string[];
}

interface PlaceAccessibilityOptions {
  wheelchairAccessibleParking?: boolean;
  wheelchairAccessibleEntrance?: boolean;
  wheelchairAccessibleRestroom?: boolean;
  wheelchairAccessibleSeating?: boolean;
}

interface PlaceLocation {
  latitude?: number;
  longitude?: number;
}

interface PlaceResult {
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  websiteUri?: string;
  id?: string;
  displayName?: { text: string };
  businessStatus?: "OPERATIONAL" | "CLOSED_TEMPORARILY" | "CLOSED_PERMANENTLY";
  photos?: PlacePhoto[];
  reviews?: PlaceReview[];
  regularOpeningHours?: PlaceOpeningHours;
  accessibilityOptions?: PlaceAccessibilityOptions;
  location?: PlaceLocation;
}

interface PlacesResponse {
  places?: PlaceResult[];
}

export interface GoogleReview {
  authorName: string;
  authorPhotoUrl?: string;
  rating: number;
  text: string;
  publishTime: string;
  relativeTime: string;
}

export interface EnrichmentResult {
  facilityId: string;
  facilityName: string;
  success: boolean;
  data?: {
    displayName: string | null;
    address: string | null;
    phone: string | null;
    website: string | null;
    rating: string | null;
    reviewCount: number;
    googleMapsUrl: string | null;
    googlePlaceId: string | null;
    businessStatus: string | null;
    isClosed: "yes" | "no";
    heroImageUrl: string | null;
    galleryImages: string[];
    latitude: string | null;
    longitude: string | null;
    openingHours: { weekdayDescriptions?: string[]; openNow?: boolean } | null;
    accessibilityOptions: { wheelchairAccessibleEntrance?: boolean; wheelchairAccessibleParking?: boolean; wheelchairAccessibleRestroom?: boolean } | null;
    googleReviews: GoogleReview[];
  };
  error?: string;
}

function buildPhotoUrl(photoName: string, maxWidth: number = 800): string {
  if (!GOOGLE_PLACES_API_KEY) return "";
  return `/api/proxy/facility-photo?name=${encodeURIComponent(photoName)}&w=${maxWidth}`;
}

export async function enrichFacility(facility: Facility): Promise<EnrichmentResult> {
  if (!GOOGLE_PLACES_API_KEY) {
    return {
      facilityId: facility.id,
      facilityName: facility.name,
      success: false,
      error: "Google Places API key not configured",
    };
  }

  try {
    const searchQuery = `${facility.name} ${facility.city} Massachusetts`;
    
    const response = await fetch(PLACES_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
        "X-Goog-FieldMask": [
          "places.id",
          "places.displayName",
          "places.formattedAddress",
          "places.nationalPhoneNumber",
          "places.internationalPhoneNumber",
          "places.rating",
          "places.userRatingCount",
          "places.googleMapsUri",
          "places.websiteUri",
          "places.businessStatus",
          "places.photos",
          "places.location",
          "places.regularOpeningHours",
          "places.accessibilityOptions",
          "places.reviews",
        ].join(","),
      },
      body: JSON.stringify({
        textQuery: searchQuery,
        locationBias: {
          rectangle: {
            low: { latitude: 41.2, longitude: -73.5 },
            high: { latitude: 42.9, longitude: -69.9 },
          },
        },
        maxResultCount: 10,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Google Places API error for ${facility.name}:`, errorText);
      return {
        facilityId: facility.id,
        facilityName: facility.name,
        success: false,
        error: `API error: ${response.status} - ${errorText.substring(0, 100)}`,
      };
    }

    const data: PlacesResponse = await response.json();
    
    if (!data.places || data.places.length === 0) {
      return {
        facilityId: facility.id,
        facilityName: facility.name,
        success: false,
        error: "No places found",
      };
    }

    // Never take another business's record just because Google ranked it first.
    const place = findMatch(facility, data.places, []);
    if (!place) {
      return {
        facilityId: facility.id,
        facilityName: facility.name,
        success: false,
        error: `No Google result matches this name and town (closest: ${data.places[0].displayName?.text})`,
      };
    }
    const isClosed = place.businessStatus === "CLOSED_PERMANENTLY" ? "yes" : "no";
    
    const photoUrls: string[] = [];
    if (place.photos && place.photos.length > 0) {
      for (const photo of place.photos.slice(0, 10)) {
        if (photo.name) {
          photoUrls.push(buildPhotoUrl(photo.name, 1200));
        }
      }
    }
    const heroImageUrl = photoUrls.length > 0 ? photoUrls[0] : null;

    // Parse GPS coordinates
    const latitude = place.location?.latitude ? String(place.location.latitude) : null;
    const longitude = place.location?.longitude ? String(place.location.longitude) : null;

    // Parse opening hours
    const openingHours = place.regularOpeningHours
      ? {
          weekdayDescriptions: place.regularOpeningHours.weekdayDescriptions,
          openNow: place.regularOpeningHours.openNow,
        }
      : null;

    // Parse accessibility options
    const accessibilityOptions = place.accessibilityOptions
      ? {
          wheelchairAccessibleEntrance: place.accessibilityOptions.wheelchairAccessibleEntrance,
          wheelchairAccessibleParking: place.accessibilityOptions.wheelchairAccessibleParking,
          wheelchairAccessibleRestroom: place.accessibilityOptions.wheelchairAccessibleRestroom,
        }
      : null;

    // Parse Google reviews (up to 5)
    const googleReviews: GoogleReview[] = (place.reviews || [])
      .filter(r => r.rating && r.text?.text)
      .map(r => ({
        authorName: r.authorAttribution?.displayName || "Anonymous",
        authorPhotoUrl: r.authorAttribution?.photoUri,
        rating: r.rating!,
        text: r.text!.text,
        publishTime: r.publishTime || new Date().toISOString(),
        relativeTime: r.relativePublishTimeDescription || "",
      }));
    
    return {
      facilityId: facility.id,
      facilityName: facility.name,
      success: true,
      data: {
        displayName: place.displayName?.text || null,
        address: place.formattedAddress || null,
        phone: place.nationalPhoneNumber || place.internationalPhoneNumber || null,
        website: place.websiteUri || null,
        rating: place.rating ? String(place.rating) : null,
        reviewCount: place.userRatingCount || 0,
        googleMapsUrl: place.googleMapsUri || null,
        googlePlaceId: place.id || null,
        businessStatus: place.businessStatus || null,
        isClosed,
        heroImageUrl,
        galleryImages: photoUrls.slice(1),
        latitude,
        longitude,
        openingHours,
        accessibilityOptions,
        googleReviews,
      },
    };
  } catch (error) {
    console.error(`Error enriching facility ${facility.name}:`, error);
    return {
      facilityId: facility.id,
      facilityName: facility.name,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function enrichFacilityByPlaceId(
  facility: { id: string; name: string; googlePlaceId: string }
): Promise<EnrichmentResult> {
  if (!GOOGLE_PLACES_API_KEY) {
    return { facilityId: facility.id, facilityName: facility.name, success: false, error: "No API key" };
  }
  try {
    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(facility.googlePlaceId)}`;
    const response = await fetch(url, {
      headers: {
        "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
        "X-Goog-FieldMask": [
          "id",
          "displayName",
          "formattedAddress",
          "nationalPhoneNumber",
          "internationalPhoneNumber",
          "rating",
          "userRatingCount",
          "googleMapsUri",
          "websiteUri",
          "businessStatus",
          "photos",
          "location",
          "regularOpeningHours",
          "accessibilityOptions",
          "reviews",
        ].join(","),
      },
    });

    if (!response.ok) {
      const err = await response.text();
      return { facilityId: facility.id, facilityName: facility.name, success: false, error: `${response.status}: ${err.substring(0, 100)}` };
    }

    const place = await response.json();

    const isClosed = place.businessStatus === "CLOSED_PERMANENTLY" ? "yes" : "no";
    const photoUrls: string[] = [];
    if (place.photos && place.photos.length > 0) {
      for (const photo of place.photos.slice(0, 10)) {
        if (photo.name) photoUrls.push(buildPhotoUrl(photo.name, 1200));
      }
    }
    const heroImageUrl = photoUrls.length > 0 ? photoUrls[0] : null;
    const latitude = place.location?.latitude ? String(place.location.latitude) : null;
    const longitude = place.location?.longitude ? String(place.location.longitude) : null;
    const openingHours = place.regularOpeningHours
      ? { weekdayDescriptions: place.regularOpeningHours.weekdayDescriptions, openNow: place.regularOpeningHours.openNow }
      : null;
    const accessibilityOptions = place.accessibilityOptions
      ? {
          wheelchairAccessibleEntrance: place.accessibilityOptions.wheelchairAccessibleEntrance,
          wheelchairAccessibleParking: place.accessibilityOptions.wheelchairAccessibleParking,
          wheelchairAccessibleRestroom: place.accessibilityOptions.wheelchairAccessibleRestroom,
        }
      : null;
    const googleReviews: GoogleReview[] = (place.reviews || [])
      .filter((r: any) => r.rating && r.text?.text)
      .map((r: any) => ({
        authorName: r.authorAttribution?.displayName || "Anonymous",
        authorPhotoUrl: r.authorAttribution?.photoUri,
        rating: r.rating,
        text: r.text.text,
        publishTime: r.publishTime || new Date().toISOString(),
        relativeTime: r.relativePublishTimeDescription || "",
      }));

    return {
      facilityId: facility.id,
      facilityName: facility.name,
      success: true,
      data: {
        displayName: place.displayName?.text || null,
        address: place.formattedAddress || null,
        phone: place.nationalPhoneNumber || place.internationalPhoneNumber || null,
        website: place.websiteUri || null,
        rating: place.rating ? String(place.rating) : null,
        reviewCount: place.userRatingCount || 0,
        googleMapsUrl: place.googleMapsUri || null,
        googlePlaceId: place.id || null,
        businessStatus: place.businessStatus || null,
        isClosed,
        heroImageUrl,
        galleryImages: photoUrls.slice(1),
        latitude,
        longitude,
        openingHours,
        accessibilityOptions,
        googleReviews,
      },
    };
  } catch (error) {
    return {
      facilityId: facility.id,
      facilityName: facility.name,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function enrichFacilitiesBatch(
  facilities: Facility[],
  onProgress?: (completed: number, total: number, result: EnrichmentResult) => void
): Promise<EnrichmentResult[]> {
  const results: EnrichmentResult[] = [];
  const total = facilities.length;
  const BATCH_SIZE = 5;
  const DELAY_BETWEEN_BATCHES = 1000;

  for (let i = 0; i < facilities.length; i += BATCH_SIZE) {
    const batch = facilities.slice(i, i + BATCH_SIZE);
    
    const batchResults = await Promise.all(
      batch.map(facility => enrichFacility(facility))
    );
    
    for (const result of batchResults) {
      results.push(result);
      if (onProgress) {
        onProgress(results.length, total, result);
      }
    }
    
    if (i + BATCH_SIZE < facilities.length) {
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
    }
  }

  return results;
}
