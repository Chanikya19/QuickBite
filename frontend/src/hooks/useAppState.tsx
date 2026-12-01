import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import type { AuthUser, CartSummary, ConfirmedLocation } from "../types";

export type LocationStatus = "detecting" | "granted" | "denied" | "manual" | "unset";

interface AppStateContextValue {
  neighborhood: string;
  setNeighborhood: (val: string) => void;
  confirmedLocation: ConfirmedLocation | null;
  setConfirmedLocation: (loc: ConfirmedLocation) => void;
  clearConfirmedLocation: () => void;
  locationStatus: LocationStatus;
  locationError: string | null;
  requestBrowserLocation: () => Promise<void>;
  locationModalOpen: boolean;
  setLocationModalOpen: (open: boolean) => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  cart: CartSummary | undefined;
  isCartLoading: boolean;
  addToCart: (menuItemId: number, quantity?: number) => Promise<void>;
  updateCartItem: (cartItemId: number, quantity: number) => Promise<void>;
  removeCartItem: (cartItemId: number) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<void>;
  authToken: string | null;
  currentUser: AuthUser | null;
  loginWithCredentials: (email: string, password: string) => Promise<AuthUser>;
  logout: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

function readInitialLocation(): ConfirmedLocation | null {
  try {
    if (typeof window !== "undefined" && typeof window.localStorage?.getItem === "function") {
      const raw = window.localStorage.getItem("qb_confirmed_location");
      if (raw) {
        const parsed = JSON.parse(raw) as ConfirmedLocation;
        if (typeof parsed.latitude === "number" && typeof parsed.longitude === "number") {
          return parsed;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const initialLoc = readInitialLocation();

  const [confirmedLocation, setConfirmedLocationState] = useState<ConfirmedLocation | null>(initialLoc);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>(() => {
    if (initialLoc) {
      return initialLoc.selection_method === "gps" ? "granted" : "manual";
    }
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      return "detecting";
    }
    return "unset";
  });
  const [locationError, setLocationError] = useState<string | null>(null);

  const [neighborhood, setNeighborhoodState] = useState<string>(
    initialLoc?.neighborhood || initialLoc?.formatted_address || "Set delivery location"
  );

  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      return typeof window !== "undefined" ? window.localStorage?.getItem("qb_auth_token") : null;
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    try {
      const raw = typeof window !== "undefined" ? window.localStorage?.getItem("qb_auth_user") : null;
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });

  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const attemptedAutoGeo = useRef(false);

  const setNeighborhood = useCallback((val: string) => {
    setNeighborhoodState(val);
    try {
      if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
        window.localStorage.setItem("qb_neighborhood", val);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setConfirmedLocation = useCallback(
    (loc: ConfirmedLocation) => {
      setConfirmedLocationState(loc);
      setLocationError(null);
      setLocationStatus(loc.selection_method === "gps" ? "granted" : "manual");
      setNeighborhood(loc.neighborhood || loc.formatted_address);
      try {
        if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
          window.localStorage.setItem("qb_confirmed_location", JSON.stringify(loc));
        }
      } catch {
        // ignore storage errors
      }
    },
    [setNeighborhood]
  );

  const clearConfirmedLocation = useCallback(() => {
    setConfirmedLocationState(null);
    setLocationStatus("unset");
    setLocationError(null);
    setNeighborhoodState("Set delivery location");
    try {
      if (typeof window !== "undefined" && typeof window.localStorage?.removeItem === "function") {
        window.localStorage.removeItem("qb_confirmed_location");
        window.localStorage.removeItem("qb_neighborhood");
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const requestBrowserLocation = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatus("unset");
      setLocationError("Browser geolocation is unavailable. Enter your delivery address or select a pin on the map.");
      return;
    }

    setLocationStatus("detecting");
    setLocationError(null);

    await new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          try {
            const rev = await api.reverseGeocode(latitude, longitude);
            setConfirmedLocation({
              formatted_address: rev.formatted_address,
              neighborhood: rev.neighborhood || "Local Area",
              latitude,
              longitude,
              accuracy_m: Math.round(accuracy),
              selection_method: "gps",
              provider: rev.provider,
            });
          } catch {
            setConfirmedLocation({
              formatted_address: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
              neighborhood: "GPS Coordinates",
              latitude,
              longitude,
              accuracy_m: Math.round(accuracy),
              selection_method: "gps",
              provider: "browser_geolocation",
            });
          }
          resolve();
        },
        (err) => {
          setLocationStatus("denied");
          setLocationError(
            err?.message
              ? `Location access denied (${err.message}). Please search your address or select your location on the map.`
              : "Location permission was denied. Please search your delivery address or select a pin on the map."
          );
          resolve();
        },
        { enableHighAccuracy: true, timeout: 7000 }
      );
    });
  }, [setConfirmedLocation]);

  useEffect(() => {
    if (!confirmedLocation && !attemptedAutoGeo.current) {
      attemptedAutoGeo.current = true;
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        void requestBrowserLocation();
      } else {
        setLocationStatus("unset");
      }
    }
  }, [confirmedLocation, requestBrowserLocation]);

  const loginWithCredentials = async (email: string, password: string): Promise<AuthUser> => {
    const res = await api.login(email, password);
    setAuthToken(res.access_token);
    setCurrentUser(res.user);
    try {
      window.localStorage?.setItem("qb_auth_token", res.access_token);
      window.localStorage?.setItem("qb_auth_user", JSON.stringify(res.user));
    } catch {
      // ignore storage errors
    }
    return res.user;
  };

  const logout = () => {
    setAuthToken(null);
    setCurrentUser(null);
    try {
      window.localStorage?.removeItem("qb_auth_token");
      window.localStorage?.removeItem("qb_auth_user");
    } catch {
      // ignore storage errors
    }
  };

  const { data: cart, isLoading: isCartLoading } = useQuery({
    queryKey: ["cart"],
    queryFn: () => api.getCart("default"),
  });

  const addMutation = useMutation({
    mutationFn: ({ menuItemId, quantity }: { menuItemId: number; quantity: number }) =>
      api.addToCart(menuItemId, quantity, "default"),
    onSuccess: (updated) => {
      queryClient.setQueryData(["cart"], updated);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ cartItemId, quantity }: { cartItemId: number; quantity: number }) =>
      api.updateCartItem(cartItemId, quantity, "default"),
    onSuccess: (updated) => {
      queryClient.setQueryData(["cart"], updated);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (cartItemId: number) => api.removeCartItem(cartItemId, "default"),
    onSuccess: (updated) => {
      queryClient.setQueryData(["cart"], updated);
    },
  });

  const clearMutation = useMutation({
    mutationFn: () => api.clearCart("default"),
    onSuccess: (updated) => {
      queryClient.setQueryData(["cart"], updated);
    },
  });

  const refreshCart = async () => {
    await queryClient.invalidateQueries({ queryKey: ["cart"] });
  };

  return (
    <AppStateContext.Provider
      value={{
        neighborhood,
        setNeighborhood,
        confirmedLocation,
        setConfirmedLocation,
        clearConfirmedLocation,
        locationStatus,
        locationError,
        requestBrowserLocation,
        locationModalOpen,
        setLocationModalOpen,
        cartOpen,
        setCartOpen,
        cart,
        isCartLoading,
        addToCart: async (menuItemId, quantity = 1) => {
          await addMutation.mutateAsync({ menuItemId, quantity });
        },
        updateCartItem: async (cartItemId, quantity) => {
          await updateMutation.mutateAsync({ cartItemId, quantity });
        },
        removeCartItem: async (cartItemId) => {
          await removeMutation.mutateAsync(cartItemId);
        },
        clearCart: async () => {
          await clearMutation.mutateAsync();
        },
        refreshCart,
        authToken,
        currentUser,
        loginWithCredentials,
        logout,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
