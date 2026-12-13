import { test, expect } from "@playwright/test";
async function login(page, name) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(name + "@demo.invalid");
  await page.getByLabel("Password").fill("browser-test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}
test("public report, authenticated dispatch, crew progress and tracking", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await expect(page.getByText("2 ambulances on duty")).toBeVisible();
  await page.goto("/public");
  await page.getByLabel("Use a known area").selectOption("salt-lake");
  await page.getByRole("button", { name: "Find nearby" }).click();
  await expect(page.getByText(/km/).first()).toBeVisible();
  await page.goto("/incidents");
  await page.getByLabel("Use a known area").selectOption("salt-lake");
  await page.getByLabel("Bed required").selectOption("icu");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(
    page.getByText("Private tracking token", { exact: false }),
  ).toBeVisible();
  const desk = await browser.newPage();
  await login(desk, "dispatch");
  await desk.reload();
  await desk.getByRole("button", { name: "Confirm triage" }).click();
  await expect(desk.getByText(/urgent · triaged/)).toBeVisible();
  await desk.getByLabel("Ambulance", { exact: true }).selectOption("1");
  await desk.getByLabel("Hospital", { exact: true }).selectOption("1");
  await desk.getByLabel("Override reason").fill("Crew selected for demo");
  await desk.getByRole("button", { name: "Assign resources" }).click();
  await expect(desk.getByText(/urgent · assigned/)).toBeVisible();
  const crew = await browser.newPage();
  await login(crew, "driver");
  await crew.context().grantPermissions(["geolocation"]);
  await crew.context().setGeolocation({ latitude: 22.575, longitude: 88.367 });
  await crew.getByRole("button", { name: "Share crew location" }).click();
  await expect(crew.getByText(/Last accepted fix/)).toBeVisible();
  for (const stage of [
    "en route",
    "on scene",
    "transporting",
    "at hospital",
    "handover",
    "resolved",
  ]) {
    await crew.getByRole("button", { name: stage, exact: true }).click();
  }
  await expect(crew.getByText("Duty · idle")).toBeVisible();
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByText("Status · resolved")).toBeVisible();
  await desk.getByRole("button", { name: "Sign out" }).click();
  await expect(
    desk.getByRole("heading", { name: "Staff and citizen sign in" }),
  ).toBeVisible();
  await crew.close();
  await desk.close();
});
test("per-row inventory, analytics, admin audit and bank inbox", async ({
  page,
  browser,
}) => {
  await login(page, "hospital");
  const row = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "icu", exact: true }) });
  await row.getByLabel("Total", { exact: true }).fill("34");
  await row.getByRole("button", { name: "Save icu" }).click();
  await expect(row.getByText(/Total 34/)).toBeVisible();
  await page.goto("/requests");
  await page.getByLabel("Supplier facility ID").fill("3");
  await page.getByRole("button", { name: "Request supply" }).click();
  await expect(page.getByText(/0 of 1 delivered · pending/)).toBeVisible();
  const bank = await browser.newPage();
  await login(bank, "bank");
  await bank.getByRole("button", { name: "approved", exact: true }).click();
  await expect(page.getByText(/0 of 1 delivered · approved/)).toBeVisible();
  await bank.goto("/notifications");
  await bank
    .getByRole("button", { name: "Acknowledge", exact: true })
    .first()
    .click();
  await expect(
    bank.getByText("Acknowledged", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/analytics");
  await expect(page.getByText("Reports by day")).toBeVisible();
  await page.goto("/audit");
  await expect(page.getByText("Access denied.")).toBeVisible();
  const admin = await browser.newPage();
  await login(admin, "admin");
  await expect(admin.getByText(/Actor #/).first()).toBeVisible();
  await admin.close();
  await bank.close();
});

test("two desks contest one crew and the losing desk sees a conflict", async ({
  browser,
  request,
}) => {
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const r = await request.post("/api/incidents", {
      data: {
        latitude: 22.571,
        longitude: 88.361,
        priority: "urgent",
        kind: "other",
        bed: "icu",
      },
    });
    expect(r.status()).toBe(201);
    ids.push((await r.json()).id);
  }
  const desks = await Promise.all([browser.newPage(), browser.newPage()]);
  const cards = [];
  for (const [i, desk] of desks.entries()) {
    await login(desk, "dispatch");
    const card = desk.locator("article").filter({
      has: desk.getByRole("heading", {
        name: "Incident #" + ids[i] + " · other",
        exact: true,
      }),
    });
    await card.getByRole("button", { name: "Confirm triage" }).click();
    await card.getByLabel("Ambulance", { exact: true }).selectOption("1");
    await card.getByLabel("Hospital", { exact: true }).selectOption("1");
    await card.getByLabel("Override reason").fill("Resource race test");
    cards.push(card);
  }
  // Hold both browser requests until both users have confirmed the same unit.
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let waiting = 0;
  for (const desk of desks)
    await desk.route("**/assign", async (route) => {
      if (++waiting === 2) release();
      await gate;
      await route.continue();
    });
  const results = desks.map((d) =>
    d.waitForResponse((r) => r.url().endsWith("/assign")),
  );
  await Promise.all(
    cards.map((c) =>
      c.getByRole("button", { name: "Assign resources" }).click(),
    ),
  );
  const statuses = (await Promise.all(results)).map((r) => r.status());
  expect([...statuses].sort()).toEqual([200, 409]);
  await expect(cards[statuses.indexOf(409)].getByRole("alert")).toContainText(
    "unavailable",
  );
  await Promise.all(desks.map((d) => d.close()));
});

test("stale inventory save reloads the winning version", async ({ page }) => {
  await login(page, "hospital");
  const row = page.locator("article").filter({
    has: page.getByRole("heading", { name: "oxygen", exact: true }),
  });
  await row.getByLabel("Total", { exact: true }).fill("87");
  // Commit a different count between reading the form and delivering its PUT.
  await page.route("**/api/facilities/1/inventory", async (route) => {
    if (route.request().method() === "PUT") {
      const competing = await route.fetch({
        postData: { ...route.request().postDataJSON(), total: 88 },
      });
      expect(competing.status()).toBe(200);
    }
    await route.continue();
  });
  await row.getByRole("button", { name: "Save oxygen" }).click();
  await expect(row.getByRole("alert")).toContainText("Data changed");
  await expect(row.getByText(/Total 88/)).toBeVisible();
});

test("reconnect reads current public fleet count after a missed change", async ({
  page,
  request,
}) => {
  let disconnect,
    release,
    connections = 0;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.routeWebSocket("**/api/live", async (socket) => {
    connections++;
    if (connections > 1) await gate;
    const upstream = socket.connectToServer();
    upstream.onMessage((message) => {
      socket.send(message);
      if (JSON.parse(message).type === "ready")
        disconnect = () => {
          socket.close({ code: 1001, reason: "test disconnect" });
          upstream.close();
        };
    });
  });
  await page.goto("/");
  await expect(page.getByText("2 ambulances on duty")).toBeVisible();
  await expect.poll(() => typeof disconnect).toBe("function");
  disconnect();
  const login = await request.post("/api/auth/login", {
    data: { email: "driver2@demo.invalid", password: "browser-test-password" },
  });
  const headers = {
    Authorization: "Bearer " + (await login.json()).access_token,
  };
  const duty = await request.put("/api/ambulances/2/duty", {
    headers,
    data: { status: "out_of_service" },
  });
  expect(duty.ok()).toBeTruthy();
  release();
  await expect(page.getByText(/1 ambulance.*on duty/)).toBeVisible();
});
