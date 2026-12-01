import React, { useEffect, useState } from "react";
import { MapPin, LocateFixed, Search, CheckCircle2, Loader2 } from "lucide-react";
import { api } from "../services/api";
import type { ConfirmedLocation, GeocodeCandidate } from "../types";
import { MapLibreView } from "./MapLibreView";

interface LocationPickerProps {
  initialLocation: ConfirmedLocation | null;
  onConfirm: (loc: ConfirmedLocation) => void;
  compact?: boolean;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  initialLocation,
  onConfirm,
  compact = false,
}) => {
  const [query, setQuery] = useState(initialLocation?.formatted_address ?? "");
  const [suggestions, setSuggestions] = useState<GeocodeCandidate[]>([]);
  const [selected, setSelected] = useState<ConfirmedLocation | null>(initialLocation);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  useEffect(() => {
    if (initialLocation) {
      setSelected(initialLocation);
      setQuery(initialLocation.formatted_address);
    }
  }, [initialLocation]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || trimmed === selected?.formatted_address) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.geocode(trimmed);
        setSuggestions(res.results || []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [query, selected?.formatted_address]);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Browser geolocation is not supported on this device. Search your address below.");
      return;
    }
    setLocating(true);
    setGpsStatus("Requesting browser location permission...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        try {
          const rev = await api.reverseGeocode(latitude, longitude);
          const next: ConfirmedLocation = {
            formatted_address: rev.formatted_address,
            neighborhood: rev.neighborhood || "Local Area",
            latitude,
            longitude,
            accuracy_m: Math.round(accuracy),
            selection_method: "gps",
            provider: rev.provider,
          };
          setSelected(next);
          setQuery(next.formatted_address);
          setSuggestions([]);
          setGpsStatus(`GPS acquired (±${Math.round(accuracy)}m accuracy)`);
          onConfirm(next);
        } catch {
          const fallbackLoc: ConfirmedLocation = {
            formatted_address: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
            neighborhood: "GPS Coordinates",
            latitude,
            longitude,
            accuracy_m: Math.round(accuracy),
            selection_method: "gps",
            provider: "browser_geolocation",
          };
          setSelected(fallbackLoc);
          setQuery(fallbackLoc.formatted_address);
          setGpsStatus("GPS acquired (coordinates confirmed).");
          onConfirm(fallbackLoc);
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        setGpsStatus(`Location access declined (${err.message}). Search your address or click the map below.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectSuggestion = (item: GeocodeCandidate) => {
    const next: ConfirmedLocation = {
      formatted_address: item.formatted_address,
      neighborhood: item.neighborhood || "Selected Area",
      latitude: item.latitude,
      longitude: item.longitude,
      selection_method: "manual",
      provider: "nominatim_geocode",
    };
    setSelected(next);
    setQuery(item.formatted_address);
    setSuggestions([]);
    setConfirmedSaved(false);
    onConfirm(next);
  };

  const handleMarkerDrag = async (lat: number, lng: number) => {
    try {
      const rev = await api.reverseGeocode(lat, lng);
      const next: ConfirmedLocation = {
        formatted_address: rev.formatted_address,
        neighborhood: rev.neighborhood || selected?.neighborhood || "Selected Area",
        latitude: lat,
        longitude: lng,
        selection_method: "manual",
        provider: rev.provider,
      };
      setSelected(next);
      setQuery(next.formatted_address);
      setConfirmedSaved(false);
      onConfirm(next);
    } catch {
      const next: ConfirmedLocation = {
        formatted_address: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        neighborhood: selected?.neighborhood || "Map Pin",
        latitude: lat,
        longitude: lng,
        selection_method: "manual",
        provider: "map_pin",
      };
      setSelected(next);
      onConfirm(next);
    }
  };

  const handleConfirmPin = async () => {
    if (!selected) return;
    try {
      const saved = await api.confirmLocation(selected);
      const confirmed = { ...selected, id: saved.id };
      setSelected(confirmed);
      setConfirmedSaved(true);
      onConfirm(confirmed);
    } catch {
      setConfirmedSaved(true);
      onConfirm(selected);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77736D]" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setConfirmedSaved(false);
            }}
            placeholder="Enter street address, neighborhood, or city..."
            aria-label="Search delivery address"
            className="w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] py-2.5 pl-10 pr-8 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
          />
          {searching && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#77736D]" />
          )}

          {suggestions.length > 0 && (
            <ul className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-[#EAE7E2] bg-white shadow-lg">
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(s)}
                    className="flex w-full items-start gap-2 px-3.5 py-2.5 text-left text-xs hover:bg-[#FAF9F6]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E85D3F]" />
                    <span>
                      <strong className="block text-[#20201E]">{s.formatted_address}</strong>
                      <span className="text-[#77736D]">{s.neighborhood}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#EAE7E2] bg-white px-4 py-2.5 text-xs font-semibold text-[#20201E] transition hover:border-[#E85D3F] hover:text-[#E85D3F]"
        >
          {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4 text-[#E85D3F]" />}
          <span>Use Current Location</span>
        </button>
      </div>

      {gpsStatus && <p className="text-xs font-medium text-[#77736D]">{gpsStatus}</p>}

      <MapLibreView
        dropoff={
          selected
            ? { lat: selected.latitude, lng: selected.longitude, address: selected.formatted_address }
            : undefined
        }
        interactivePicker
        onLocationChange={handleMarkerDrag}
        heightClass={compact ? "h-48" : "h-56"}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#77736D]">
          {selected ? (
            <>
              Drag pin or click map to refine •{" "}
              <strong className="text-[#20201E] tabular-nums">
                {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
              </strong>
            </>
          ) : (
            "Search an address above, grant GPS permission, or click anywhere on the map to set your pin."
          )}
        </span>
        {selected && (
          <button
            type="button"
            onClick={handleConfirmPin}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#353532]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#26845B]" />
            <span>{confirmedSaved ? "Location Confirmed" : "Confirm Pin Location"}</span>
          </button>
        )}
      </div>
    </div>
  );
};
