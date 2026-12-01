import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ChosenLocation, MenuItemDTO } from "../types";

const LAST_LOC_KEY = "qb_last_location_v4";
const SESSION_KEY = "qb_session_id_v4";
const CART_KEY = "qb_cart_v4";
const ACTIVE_ORDER_KEY = "qb_active_order_v4";

function getSessionId(): string {
  if (typeof window === "undefined") return "server-session";
  let sid = window.localStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = `sess-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

export function formatMoney(amount: number, currency?: string | null): string {
  const c = (currency || "GBP").toUpperCase();
  const sym = c === "GBP" ? "£" : c === "EUR" ? "€" : c === "INR" ? "₹" : "$";
  return `${sym}${amount.toFixed(2)}`;
}

export interface ScenarioLine {
  item: MenuItemDTO;
  quantity: number;
}

export interface RestaurantCartMeta {
  isPartner?: boolean;
  imageUrl?: string | null;
  distanceKm?: number | null;
}

interface PersistedCart {
  restaurantId: string | null;
  restaurantName: string;
  isPartner: boolean;
  imageUrl: string | null;
  distanceKm: number | null;
  items: ScenarioLine[];
}

function loadPersistedCart(): PersistedCart {
  if (typeof window === "undefined") {
    return { restaurantId: null, restaurantName: "", isPartner: false, imageUrl: null, distanceKm: null, items: [] };
  }
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) {
      return { restaurantId: null, restaurantName: "", isPartner: false, imageUrl: null, distanceKm: null, items: [] };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedCart>;
    return {
      restaurantId: parsed.restaurantId ?? null,
      restaurantName: parsed.restaurantName ?? "",
      isPartner: Boolean(parsed.isPartner),
      imageUrl: parsed.imageUrl ?? null,
      distanceKm: typeof parsed.distanceKm === "number" ? parsed.distanceKm : null,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    };
  } catch {
    return { restaurantId: null, restaurantName: "", isPartner: false, imageUrl: null, distanceKm: null, items: [] };
  }
}

interface QuickBiteStateValue {
  sessionId: string;
  location: ChosenLocation | null;
  lastSavedLocation: ChosenLocation | null;
  setLocation: (loc: ChosenLocation) => void;
  radiusKm: number;
  setRadiusKm: (r: number) => void;

  scenarioRestaurantId: string | null;
  scenarioRestaurantName: string;
  scenarioRestaurantIsPartner: boolean;
  scenarioRestaurantImageUrl: string | null;
  scenarioRestaurantDistanceKm: number | null;
  scenarioItems: ScenarioLine[];
  addScenarioItem: (restaurantId: string, restaurantName: string, item: MenuItemDTO, meta?: RestaurantCartMeta) => void;
  removeScenarioItem: (itemId: string) => void;
  setScenarioItemQuantity: (itemId: string, quantity: number) => void;
  deleteScenarioItem: (itemId: string) => void;
  clearScenario: () => void;
  scenarioItemCount: number;
  scenarioSubtotal: number;
  scenarioCurrency: string;

  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;

  activeEtaRequestId: string | null;
  setActiveEtaRequestId: (id: string | null) => void;
  activeOrderId: string | null;
  setActiveOrderId: (id: string | null) => void;
}

const Ctx = createContext<QuickBiteStateValue | null>(null);

export function QuickBiteStateProvider({ children }: { children: React.ReactNode }) {
  const [sessionId] = useState<string>(getSessionId);
  const [lastSavedLocation, setLastSavedLocation] = useState<ChosenLocation | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(LAST_LOC_KEY);
      return raw ? (JSON.parse(raw) as ChosenLocation) : null;
    } catch {
      return null;
    }
  });
  // Coordinates are NEVER hardcoded to a default city; starts null until user picks!
  const [location, setLocationState] = useState<ChosenLocation | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(5);

  const initialCart = useMemo(() => loadPersistedCart(), []);
  const [scenarioRestaurantId, setScenarioRestaurantId] = useState<string | null>(initialCart.restaurantId);
  const [scenarioRestaurantName, setScenarioRestaurantName] = useState<string>(initialCart.restaurantName);
  const [scenarioRestaurantIsPartner, setScenarioRestaurantIsPartner] = useState<boolean>(initialCart.isPartner);
  const [scenarioRestaurantImageUrl, setScenarioRestaurantImageUrl] = useState<string | null>(initialCart.imageUrl);
  const [scenarioRestaurantDistanceKm, setScenarioRestaurantDistanceKm] = useState<number | null>(initialCart.distanceKm);
  const [scenarioItems, setScenarioItems] = useState<ScenarioLine[]>(initialCart.items);
  const [cartOpen, setCartOpen] = useState<boolean>(false);

  const [activeEtaRequestId, setActiveEtaRequestId] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(ACTIVE_ORDER_KEY);
    } catch {
      return null;
    }
  });

  const setActiveOrderId = useCallback((id: string | null) => {
    setActiveOrderIdState(id);
    if (typeof window !== "undefined") {
      try {
        if (id) window.localStorage.setItem(ACTIVE_ORDER_KEY, id);
        else window.localStorage.removeItem(ACTIVE_ORDER_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const payload: PersistedCart = {
        restaurantId: scenarioRestaurantId,
        restaurantName: scenarioRestaurantName,
        isPartner: scenarioRestaurantIsPartner,
        imageUrl: scenarioRestaurantImageUrl,
        distanceKm: scenarioRestaurantDistanceKm,
        items: scenarioItems,
      };
      window.localStorage.setItem(CART_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [
    scenarioRestaurantId,
    scenarioRestaurantName,
    scenarioRestaurantIsPartner,
    scenarioRestaurantImageUrl,
    scenarioRestaurantDistanceKm,
    scenarioItems,
  ]);

  const setLocation = useCallback((loc: ChosenLocation) => {
    setLocationState(loc);
    setLastSavedLocation(loc);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LAST_LOC_KEY, JSON.stringify(loc));
      } catch {
        // ignore
      }
    }
  }, []);

  const addScenarioItem = useCallback(
    (restaurantId: string, restaurantName: string, item: MenuItemDTO, meta?: RestaurantCartMeta) => {
      const isPartner = meta?.isPartner ?? item.data_provenance === "partner";
      const imageUrl = meta?.imageUrl ?? null;
      const distanceKm = meta?.distanceKm ?? null;

      if (scenarioRestaurantId && scenarioRestaurantId !== restaurantId) {
        setScenarioRestaurantId(restaurantId);
        setScenarioRestaurantName(restaurantName);
        setScenarioRestaurantIsPartner(isPartner);
        setScenarioRestaurantImageUrl(imageUrl);
        setScenarioRestaurantDistanceKm(distanceKm);
        setScenarioItems([{ item, quantity: 1 }]);
        return;
      }
      setScenarioRestaurantId(restaurantId);
      setScenarioRestaurantName(restaurantName);
      setScenarioRestaurantIsPartner(isPartner);
      if (imageUrl !== null) setScenarioRestaurantImageUrl(imageUrl);
      if (distanceKm !== null) setScenarioRestaurantDistanceKm(distanceKm);

      setScenarioItems((prev) => {
        const hit = prev.find((l) => l.item.id === item.id);
        if (hit) return prev.map((l) => (l.item.id === item.id ? { ...l, quantity: l.quantity + 1 } : l));
        return [...prev, { item, quantity: 1 }];
      });
    },
    [scenarioRestaurantId]
  );

  const removeScenarioItem = useCallback((itemId: string) => {
    setScenarioItems((prev) => {
      const next = prev
        .map((l) => (l.item.id === itemId ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0);
      if (next.length === 0) {
        setScenarioRestaurantId(null);
        setScenarioRestaurantName("");
        setScenarioRestaurantIsPartner(false);
        setScenarioRestaurantImageUrl(null);
        setScenarioRestaurantDistanceKm(null);
      }
      return next;
    });
  }, []);

  const setScenarioItemQuantity = useCallback((itemId: string, quantity: number) => {
    setScenarioItems((prev) => {
      const next =
        quantity <= 0
          ? prev.filter((l) => l.item.id !== itemId)
          : prev.map((l) => (l.item.id === itemId ? { ...l, quantity: Math.min(20, quantity) } : l));
      if (next.length === 0) {
        setScenarioRestaurantId(null);
        setScenarioRestaurantName("");
        setScenarioRestaurantIsPartner(false);
        setScenarioRestaurantImageUrl(null);
        setScenarioRestaurantDistanceKm(null);
      }
      return next;
    });
  }, []);

  const deleteScenarioItem = useCallback((itemId: string) => {
    setScenarioItems((prev) => {
      const next = prev.filter((l) => l.item.id !== itemId);
      if (next.length === 0) {
        setScenarioRestaurantId(null);
        setScenarioRestaurantName("");
        setScenarioRestaurantIsPartner(false);
        setScenarioRestaurantImageUrl(null);
        setScenarioRestaurantDistanceKm(null);
      }
      return next;
    });
  }, []);

  const clearScenario = useCallback(() => {
    setScenarioItems([]);
    setScenarioRestaurantId(null);
    setScenarioRestaurantName("");
    setScenarioRestaurantIsPartner(false);
    setScenarioRestaurantImageUrl(null);
    setScenarioRestaurantDistanceKm(null);
  }, []);

  const scenarioItemCount = useMemo(
    () => scenarioItems.reduce((acc, l) => acc + l.quantity, 0),
    [scenarioItems]
  );

  const scenarioSubtotal = useMemo(
    () =>
      Number(
        scenarioItems
          .reduce((acc, l) => acc + (typeof l.item.price === "number" ? l.item.price * l.quantity : 0), 0)
          .toFixed(2)
      ),
    [scenarioItems]
  );

  const scenarioCurrency = useMemo(
    () => scenarioItems.find((l) => l.item.currency)?.item.currency || "GBP",
    [scenarioItems]
  );

  const val = useMemo<QuickBiteStateValue>(
    () => ({
      sessionId,
      location,
      lastSavedLocation,
      setLocation,
      radiusKm,
      setRadiusKm,
      scenarioRestaurantId,
      scenarioRestaurantName,
      scenarioRestaurantIsPartner,
      scenarioRestaurantImageUrl,
      scenarioRestaurantDistanceKm,
      scenarioItems,
      addScenarioItem,
      removeScenarioItem,
      setScenarioItemQuantity,
      deleteScenarioItem,
      clearScenario,
      scenarioItemCount,
      scenarioSubtotal,
      scenarioCurrency,
      cartOpen,
      setCartOpen,
      activeEtaRequestId,
      setActiveEtaRequestId,
      activeOrderId,
      setActiveOrderId,
    }),
    [
      sessionId,
      location,
      lastSavedLocation,
      setLocation,
      radiusKm,
      scenarioRestaurantId,
      scenarioRestaurantName,
      scenarioRestaurantIsPartner,
      scenarioRestaurantImageUrl,
      scenarioRestaurantDistanceKm,
      scenarioItems,
      addScenarioItem,
      removeScenarioItem,
      setScenarioItemQuantity,
      deleteScenarioItem,
      clearScenario,
      scenarioItemCount,
      scenarioSubtotal,
      scenarioCurrency,
      cartOpen,
      activeEtaRequestId,
      activeOrderId,
      setActiveOrderId,
    ]
  );

  return <Ctx.Provider value={val}>{children}</Ctx.Provider>;
}

export function useQuickBiteState(): QuickBiteStateValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useQuickBiteState must be inside QuickBiteStateProvider");
  return ctx;
}
