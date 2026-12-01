import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";
import { PageTransition } from "../components/MotionPrimitives";

export function AdminPage() {
  const { location } = useQuickBiteState();
  const queryClient = useQueryClient();

  const [token, setToken] = useState<string | null>(() =>
    typeof window !== "undefined" ? window.localStorage.getItem("qb_auth_token") : null
  );
  const [email, setEmail] = useState("admin@quickbite.local");
  const [password, setPassword] = useState("quickbite-admin-demo");
  const [authError, setAuthError] = useState<string | null>(null);

  const [restName, setRestName] = useState("");
  const [restLat, setRestLat] = useState(location ? String(location.latitude) : "51.5135");
  const [restLon, setRestLon] = useState(location ? String(location.longitude) : "-0.135");
  const [restCuisine, setRestCuisine] = useState("pizza");
  const [isPartner, setIsPartner] = useState(true);
  const [prepMin, setPrepMin] = useState("15");
  const [savedRestId, setSavedRestId] = useState<string | null>(null);

  const [itemRestId, setItemRestId] = useState("partner-london-1");
  const [itemName, setItemName] = useState("");
  const [itemPrice, setItemPrice] = useState("12.50");

  const healthQuery = useQuery({ queryKey: ["providers-health"], queryFn: api.getProvidersHealth });
  const historyQuery = useQuery({ queryKey: ["eta-history"], queryFn: api.getEtaHistory });

  const loginMutation = useMutation({
    mutationFn: () => api.login(email, password),
    onSuccess: (res) => {
      window.localStorage.setItem("qb_auth_token", res.token);
      setToken(res.token);
      setAuthError(null);
    },
    onError: (err) => setAuthError(err instanceof Error ? err.message : "Login failed"),
  });

  const addRestMutation = useMutation({
    mutationFn: () =>
      api.adminUpsertRestaurant({
        name: restName,
        latitude: Number(restLat),
        longitude: Number(restLon),
        cuisine_group: restCuisine,
        is_partner: isPartner,
        verified: true,
        base_prep_time_min: Number(prepMin),
      }),
    onSuccess: (res) => {
      setSavedRestId(res.id);
      setItemRestId(res.id);
      setRestName("");
      queryClient.invalidateQueries({ queryKey: ["discover-nearby"] });
    },
  });

  const addItemMutation = useMutation({
    mutationFn: () =>
      api.adminAddMenuItem(itemRestId, {
        name: itemName,
        category_name: "Main course",
        price: Number(itemPrice),
        is_vegetarian: true,
      }),
    onSuccess: () => {
      setItemName("");
      queryClient.invalidateQueries({ queryKey: ["restaurant-menu", itemRestId] });
    },
  });

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">Admin & data management</h1>
            <p className="mt-1 text-sm text-secondary">
              Add and verify restaurants/menus, manage delivery availability, and monitor provider quotas.
            </p>
          </div>
          {token && (
            <button
              type="button"
              onClick={() => {
                window.localStorage.removeItem("qb_auth_token");
                setToken(null);
              }}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-secondary"
            >
              Sign out
            </button>
          )}
        </div>

        {!token ? (
          <div className="max-w-md rounded-card border border-border bg-surface p-6 space-y-4">
            <h2 className="text-base font-medium text-ink">Role sign-in</h2>
            <p className="text-xs text-secondary">
              Seeded demo admin: <code>admin@quickbite.local</code> / <code>quickbite-admin-demo</code>
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="adm-email" className="block text-secondary">Email</label>
                <input
                  id="adm-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-control border border-border bg-bg px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label htmlFor="adm-pass" className="block text-secondary">Password</label>
                <input
                  id="adm-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-control border border-border bg-bg px-3 py-2 text-ink"
                />
              </div>
              {authError && <div className="text-accent-text">{authError}</div>}
              <button
                type="button"
                onClick={() => loginMutation.mutate()}
                className="w-full rounded-control bg-accent px-4 py-2 font-medium text-accent-on"
              >
                Sign in
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Add / verify restaurant */}
            <div className="rounded-card border border-border bg-surface p-5 space-y-3 text-xs">
              <h2 className="text-base font-medium text-ink">Add or verify restaurant</h2>
              <input
                placeholder="Restaurant name"
                value={restName}
                onChange={(e) => setRestName(e.target.value)}
                className="w-full rounded-control border border-border bg-bg px-3 py-2 text-ink"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Latitude"
                  value={restLat}
                  onChange={(e) => setRestLat(e.target.value)}
                  className="rounded-control border border-border bg-bg px-3 py-2 text-ink tabular-nums"
                />
                <input
                  placeholder="Longitude"
                  value={restLon}
                  onChange={(e) => setRestLon(e.target.value)}
                  className="rounded-control border border-border bg-bg px-3 py-2 text-ink tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={restCuisine}
                  onChange={(e) => setRestCuisine(e.target.value)}
                  className="rounded-control border border-border bg-bg px-3 py-2 text-ink"
                >
                  {["pizza", "burger", "biryani", "south_indian", "north_indian", "chinese", "street_food", "bakery", "cafe", "other"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  placeholder="Verified prep (min)"
                  value={prepMin}
                  onChange={(e) => setPrepMin(e.target.value)}
                  className="rounded-control border border-border bg-bg px-3 py-2 text-ink tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 text-ink">
                <input type="checkbox" checked={isPartner} onChange={(e) => setIsPartner(e.target.checked)} />
                Integrated partner (verified delivery)
              </label>
              <button
                type="button"
                disabled={!restName.trim() || addRestMutation.isPending}
                onClick={() => addRestMutation.mutate()}
                className="rounded-control bg-accent px-4 py-2 font-medium text-accent-on disabled:bg-panel disabled:text-secondary disabled:border disabled:border-border"
              >
                Save verified restaurant
              </button>
              {savedRestId && <div className="text-success">Saved restaurant ID: {savedRestId}</div>}
            </div>

            {/* Add verified menu item */}
            <div className="rounded-card border border-border bg-surface p-5 space-y-3 text-xs">
              <h2 className="text-base font-medium text-ink">Add verified menu item</h2>
              <input
                placeholder="Restaurant ID (e.g. partner-london-1)"
                value={itemRestId}
                onChange={(e) => setItemRestId(e.target.value)}
                className="w-full rounded-control border border-border bg-bg px-3 py-2 text-ink"
              />
              <input
                placeholder="Item name"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="w-full rounded-control border border-border bg-bg px-3 py-2 text-ink"
              />
              <input
                placeholder="Verified price"
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
                className="w-full rounded-control border border-border bg-bg px-3 py-2 text-ink tabular-nums"
              />
              <button
                type="button"
                disabled={!itemName.trim() || addItemMutation.isPending}
                onClick={() => addItemMutation.mutate()}
                className="rounded-control bg-accent px-4 py-2 font-medium text-accent-on disabled:bg-panel disabled:text-secondary disabled:border disabled:border-border"
              >
                Add menu item
              </button>
              {addItemMutation.isSuccess && <div className="text-success">Menu item saved.</div>}
            </div>
          </div>
        )}

        {/* Recent prediction records & provider health summary */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5 text-xs">
            <h2 className="text-base font-medium text-ink">Recent ETA prediction records</h2>
            <div className="mt-3 space-y-2">
              {(historyQuery.data || []).slice(0, 8).map((h) => (
                <div key={h.eta_request_id} className="flex justify-between border-b border-border pb-2 last:border-b-0">
                  <span className="text-ink truncate">{h.eta_request_id} · {h.restaurant_name}</span>
                  <span className="tabular-nums text-secondary">{h.p50_min.toFixed(1)}m ({h.route_provider})</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5 text-xs">
            <h2 className="text-base font-medium text-ink">Recent provider health calls</h2>
            <div className="mt-3 space-y-2">
              {(healthQuery.data?.recent_logs || []).slice(0, 8).map((l) => (
                <div key={l.id} className="flex justify-between border-b border-border pb-2 last:border-b-0">
                  <span className="text-ink">{l.provider} ({l.endpoint})</span>
                  <span className={l.success ? "text-success tabular-nums" : "text-accent-text tabular-nums"}>
                    {l.success ? (l.cache_hit ? "cache" : `${l.latency_ms}ms`) : l.error_message || "error"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
