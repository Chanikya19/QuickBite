import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = "../docs/screenshots_v4";

test.describe("QuickBite ETA full-stack E2E, Visual QA, and Motion QA", () => {
  test("location entry -> non-delivery discovery -> sample menu -> Mode B ETA -> Mode A partner tracking -> research & sources -> reduced motion", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Seed an unverified dine-in business in SQLite via Admin API so E2E detail/menu/ETA endpoints are 100% real
    const loginRes = await request.post("http://127.0.0.1:8000/auth/login", {
      data: { email: "admin@quickbite.local", password: "quickbite-admin-demo" },
    });
    expect(loginRes.ok()).toBeTruthy();
    const { token: adminToken } = (await loginRes.json()) as { token: string };

    const upsertRes = await request.post("http://127.0.0.1:8000/admin/restaurants", {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        id: "e2e-dine-in-cafe",
        name: "Wardour Roast Coffeehouse",
        category_tag: "cafe",
        cuisine_group: "cafe",
        address: "42 Wardour St, Soho, London",
        latitude: 51.5138,
        longitude: -0.1342,
        is_partner: false,
        verified: false,
        delivery_status_code: "dine_in_only",
        official_menu_url: "https://example.org/wardour-menu",
      },
    });
    expect(upsertRes.ok()).toBeTruthy();

    // Recorded fixtures for external map tiles, geocoding, and Overpass discovery
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ version: 8, name: "Offline E2E Style", sources: {}, layers: [] }),
      })
    );

    await page.route("http://127.0.0.1:8000/geo/search**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          query: "Soho, London",
          provider: "nominatim",
          error: null,
          results: [
            {
              latitude: 51.5141,
              longitude: -0.135,
              label: "Soho, City of Westminster, London, United Kingdom",
              short_label: "Soho, London",
              provider: "nominatim",
              category: "place",
              address: { suburb: "Soho", city: "London", country: "United Kingdom" },
            },
          ],
        }),
      })
    );

    await page.route("http://127.0.0.1:8000/discover/nearby**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          center: { latitude: 51.5141, longitude: -0.135 },
          radius_km: 5,
          total: 2,
          provider: "overpass_fixture",
          is_live: false,
          cache_hit: true,
          error: null,
          suggest_larger_radius: false,
          next_radius_km: null,
          attribution: "© OpenStreetMap contributors",
          restaurants: [
            {
              id: "e2e-dine-in-cafe",
              osm_id: "node/990001",
              name: "Wardour Roast Coffeehouse",
              brand: null,
              category_tag: "cafe",
              cuisine_raw: "coffee_shop",
              cuisine_group: "cafe",
              cuisine_provenance: "derived",
              address: "42 Wardour St, Soho, London",
              latitude: 51.5138,
              longitude: -0.1342,
              distance_km: 0.06,
              phone: null,
              website: null,
              official_menu_url: "https://example.org/wardour-menu",
              opening_hours_raw: null,
              image_url: null,
              image_attribution: null,
              diet_vegetarian: null,
              diet_vegan: null,
              outdoor_seating: true,
              data_provenance: "osm",
              verification_status: "unverified",
              is_partner: false,
              delivery_status_code: "dine_in_only",
              delivery_status_label: "Dine-in reported in OpenStreetMap (unverified)",
              delivery_available: false,
              takeaway_available: false,
              rating: null,
              assumed_prep_time_min: 10,
              prep_time_source: "assumed",
            },
            {
              id: "partner-london-1",
              osm_id: null,
              name: "Soho Hearth Kitchen (Demo Partner)",
              brand: null,
              category_tag: "restaurant",
              cuisine_raw: "neapolitan pizza",
              cuisine_group: "pizza",
              cuisine_provenance: "partner",
              address: "18 Berwick St, Soho, London W1F 0PX",
              latitude: 51.5136,
              longitude: -0.1365,
              distance_km: 0.12,
              phone: null,
              website: null,
              official_menu_url: null,
              opening_hours_raw: "Mo-Su 11:00-23:00",
              image_url: null,
              image_attribution: null,
              diet_vegetarian: true,
              diet_vegan: true,
              outdoor_seating: null,
              data_provenance: "partner",
              verification_status: "verified",
              is_partner: true,
              delivery_status_code: "partner_verified",
              delivery_status_label: "Verified partner delivery (simulated)",
              delivery_available: true,
              takeaway_available: true,
              rating: 4.7,
              assumed_prep_time_min: 15,
              prep_time_source: "verified",
            },
          ],
        }),
      })
    );

    await page.addInitScript(() => {
      (window as unknown as { __qbCls: number }).__qbCls = 0;
      try {
        const obs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!entry.hadRecentInput && entry.value) {
              (window as unknown as { __qbCls: number }).__qbCls += entry.value;
            }
          }
        });
        obs.observe({ type: "layout-shift", buffered: true });
      } catch {
        // unsupported
      }
    });

    // 1. Home location picker (1440 / 390 / 768)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByText("Find real nearby food places and neural ETA")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/home_1440_light.png`, fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/home_390_light.png`, fullPage: false });

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/home_768_light.png`, fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Submit-only manual location search
    await page.locator("#manual-location-input").fill("Soho, London");
    await page.getByTestId("location-search-submit").click();
    await expect(page.getByTestId("geo-result-0")).toBeVisible();
    await page.getByTestId("geo-result-0").click();

    // 2. Nearby discovery shows both non-delivery business and demo partner
    await page.waitForURL(/\/nearby/);
    await expect(page.getByTestId("nearby-rest-e2e-dine-in-cafe")).toBeVisible();
    await expect(page.getByTestId("nearby-rest-partner-london-1")).toBeVisible();
    await expect(page.getByText("Dine-in reported in OpenStreetMap (unverified)")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/nearby_1440_light.png`, fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/nearby_390_light.png`, fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 3. Inspect non-delivery restaurant -> honest Menu unavailable -> Sample menu -> Mode B hypothetical ETA
    await page.getByTestId("nearby-rest-e2e-dine-in-cafe").click();
    await page.waitForURL(/\/restaurants\/e2e-dine-in-cafe/);
    await expect(page.getByText("Menu information unavailable", { exact: true })).toBeVisible();
    await page.getByTestId("preview-sample-menu-btn").click();
    await expect(page.getByText("Sample menu, not verified by restaurant.").first()).toBeVisible();
    await expect(page.getByText("Price not available").first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/restaurant_nondelivery_1440_light.png`, fullPage: false });

    await page.getByTestId("estimate-eta-btn").click();
    await page.waitForURL(/\/eta\?/);
    await expect(page.getByTestId("eta-p50-value")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("eta-mode-banner")).toContainText("hypothetical delivery scenario");
    await expect(page.getByText("Weather data by Open-Meteo.com").first()).toBeVisible();
    await expect(page.getByText(/Modelled, not live/i).first()).toBeVisible();
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/eta_hypothetical_1440_light.png`, fullPage: false });

    // 4. Mode A Partner restaurant cart -> payment checkout -> simulated order & tracking
    await page.getByRole("link", { name: "Discover & ETA" }).first().click();
    await page.getByRole("button", { name: /Use last location/i }).click();
    await page.waitForURL(/\/nearby/);
    await page.getByTestId("nearby-rest-partner-london-1").click();
    await page.waitForURL(/\/restaurants\/partner-london-1/);
    await expect(page.getByText("Soho Hearth Kitchen (Demo Partner)")).toBeVisible();
    const firstAddBtn = page.locator('[data-testid^="add-scenario-"]').first();
    await firstAddBtn.click();
    await page.getByTestId("navbar-cart-btn").click();
    await expect(page.getByTestId("cart-drawer")).toBeVisible();
    await page.getByTestId("drawer-checkout-btn").click();
    await page.waitForURL(/\/checkout/);
    await expect(page.getByText("Checkout & Payment")).toBeVisible();
    await page.getByTestId("payment-method-card_demo").click();
    await page.getByTestId("place-simulated-order-btn").click();
    await page.waitForURL(/\/orders\/.*\/track/);
    await expect(page.getByText("Stage: Placed")).toBeVisible();
    await page.getByTestId("advance-partner-order-btn").click();
    await expect(page.getByText("Stage: Preparing")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/tracking_partner_1440_light.png`, fullPage: false });

    // 5. Research Replay & ML Dashboard
    await page.goto("/research/replay");
    await expect(page.getByText("ETA request replay")).toBeVisible();
    await page.getByRole("button", { name: /Neural network forward pass/i }).click();
    await expect(page.getByText("256 units")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/replay_1440_light.png`, fullPage: false });

    await page.goto("/research/ml");
    await expect(page.getByText("ML research dashboard")).toBeVisible();
    await expect(page.getByText("ETA-DNN (P50)")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/ml_dashboard_1440_light.png`, fullPage: false });

    // 6. Data Sources & Admin portal
    await page.goto("/sources");
    await expect(page.getByText("Data sources & attributions")).toBeVisible();
    await expect(page.getByText("OpenStreetMap Nominatim")).toBeVisible();
    await expect(page.getByText("Open-Meteo Forecast API")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/sources_1440_light.png`, fullPage: false });

    await page.goto("/admin");
    await expect(page.getByText("Admin & data management")).toBeVisible();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Add or verify restaurant")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/admin_1440_light.png`, fullPage: false });

    // 7. Reduced motion check + CLS + zero console/page errors
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByText("Find real nearby food places and neural ETA")).toBeVisible();

    const cls = await page.evaluate(() => (window as unknown as { __qbCls?: number }).__qbCls ?? 0);
    expect(cls).toBeLessThan(0.05);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
