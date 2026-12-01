import opening_hours from "opening_hours";

export interface OpeningStatus {
  isOpen: boolean | null;
  label: string;
}

/**
 * Evaluate OSM opening_hours strings strictly using the official opening_hours library.
 * Never guesses open/closed when opening_hours is missing or unparseable.
 */
export function evaluateOpeningHours(
  raw: string | null | undefined,
  lat: number,
  lon: number
): OpeningStatus {
  if (!raw || !raw.trim()) {
    return { isOpen: null, label: "Opening hours unavailable" };
  }
  try {
    const oh = new opening_hours(raw.trim(), {
      lat: String(lat),
      lon: String(lon),
      address: { country_code: "", state: "" },
    });
    const isOpen = oh.getState();
    return {
      isOpen,
      label: isOpen ? "Open now (OSM)" : "Closed now (OSM)",
    };
  } catch {
    return { isOpen: null, label: "Opening hours unavailable" };
  }
}
