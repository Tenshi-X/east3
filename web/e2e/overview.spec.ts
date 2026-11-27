import { test, expect } from "./fixtures";
import { shiftTimes } from "../../shared/life";

for (const [width, theme] of [
  [320, "dark"],
  [390, "light"],
  [768, "dark"],
  [1280, "light"],
] as const) {
  test(`daily overview and navigation at ${width}px in ${theme}`, async ({
    page,
    mock,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (value) => localStorage.setItem("east3_theme", value),
      theme,
    );
    await page.goto("/");
    const overview = page.getByRole("region", {
      name: "Prioritas hari ini",
    });
    await expect(
      overview.getByRole("img", { name: "Prioritas selesai: 0 dari 5" }),
    ).toBeVisible();
    await expect(overview).toContainText("5 prioritas masih menunggu");
    await expect(
      page.getByRole("status", { name: "Memuat", exact: true }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("link", { name: "Buka rencana hari ini", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: `test-results/overview-${width}-${theme}.png`,
    });

    await overview.getByRole("link", { name: "0/1 kebiasaan" }).click();
    await expect(
      page.getByRole("heading", { name: "Kebiasaan", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Kembali", exact: true }).click();
    await page.getByRole("link", { name: "Ruang Saya", exact: true }).click();
    await page.screenshot({ path: `test-results/space-${width}-${theme}.png` });
    await page.getByRole("button", { name: /Workout Program/ }).click();
    await expect(
      page.getByRole("heading", { name: "Workout", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Kembali", exact: true }).click();
    await page.getByRole("link", { name: "Beranda", exact: true }).click();
    await page
      .getByRole("button", {
        name: `Gunakan tema ${theme === "dark" ? "terang" : "gelap"}`,
      })
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      theme === "dark" ? "light" : "dark",
    );
    await overview.getByRole("link", { name: "1 agenda" }).click();
    await expect(
      page.getByRole("heading", { name: "Kalender", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Beranda", exact: true }).click();
    await overview.getByRole("link", { name: "Keuangan bulan ini" }).click();
    await expect(
      page.getByRole("heading", { name: "Keuangan", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Beranda", exact: true }).click();
    await overview
      .getByRole("link", { name: "Buka rencana hari ini", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Rencana hari ini", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Kembali", exact: true }).click();
    expect(errors).toEqual([]);
  });
}

test("daily ring follows task completion and rollback without another request", async ({
  page,
  mock,
}) => {
  await page.goto("/");
  const ring = page.locator(".day-overview .progress-ring");
  await expect(ring).toHaveAttribute(
    "aria-label",
    "Prioritas selesai: 0 dari 5",
  );
  await page
    .getByRole("button", { name: "Selesaikan Prioritas 1", exact: true })
    .click();
  await expect(ring).toHaveAttribute(
    "aria-label",
    "Prioritas selesai: 1 dari 5",
  );
  mock.fail.add("priorities");
  await page
    .getByRole("button", { name: "Selesaikan Prioritas 2", exact: true })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Layanan sedang tidak tersedia" }),
  ).toBeVisible();
  await expect(ring).toHaveAttribute(
    "aria-label",
    "Prioritas selesai: 1 dari 5",
  );
});

test("overview distinguishes unavailable resources from an empty day", async ({
  page,
  mock,
}) => {
  mock.fail.add("priorities");
  mock.fail.add("habits");
  await page.goto("/");
  const overview = page.locator(".day-overview");
  await expect(overview).toContainText("Prioritas belum dapat dimuat");
  await expect(overview.getByRole("img")).toHaveCount(0);
  await expect(
    overview.getByRole("link", { name: "- kebiasaan" }),
  ).toBeVisible();
  await expect(overview.getByRole("link", { name: "1 agenda" })).toBeVisible();
  mock.fail.clear();
  mock.tables.priorities = [];
  await page.reload();
  await expect(overview).toContainText("Belum ada prioritas");
  await expect(
    overview.getByRole("img", { name: "Prioritas selesai: 0 dari 0" }),
  ).toBeVisible();
});

test("keyboard use of offscreen cards keeps app navigation in view", async ({
  page,
  mock,
}) => {
  await page.goto("/");
  const track = page.getByLabel("Kartu Aktivitas hari ini", { exact: true });
  await track.focus();
  await track.press("ArrowRight");
  await expect(
    page.getByRole("heading", { name: "Prioritas", exact: true }),
  ).toBeInViewport();
  await expect(page.locator(".app-bar")).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("navigation", { name: "Navigasi utama" }),
  ).toBeInViewport({ ratio: 1 });
});

test("home shows the shift, logs water, and opens a selected calendar day", async ({
  page,
  mock,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-17T02:00:00Z"));
  mock.tables.shift_assignments = [
    {
      id: "shift-today",
      date: "2026-10-17",
      code: "1",
      ...shiftTimes("2026-10-17", "1", "Asia/Jakarta"),
    },
  ];
  Object.assign(mock.tables.habits[0], {
    target_value: 2000,
    step_value: 250,
    settings: { template: "water", glass_ml: 250 },
  });
  await page.goto("/");
  const shift = page.getByRole("region", { name: "Jadwal kerja" });
  await expect(shift).toContainText("Shift pagi");
  await expect(shift.getByText(/06:00.*14:00/)).toBeVisible();
  const routines = page.getByRole("region", { name: "Rutinitas" });
  const water = routines.getByRole("progressbar", {
    name: "Progres minum air",
  });
  await expect(water).toHaveAttribute("value", "0");
  await routines
    .getByRole("button", { name: "Tambah 1 gelas (250 ml) air minum" })
    .click();
  await expect(water).toHaveAttribute("value", "250");
  await page.getByRole("link", { name: "Kalender", exact: true }).click();
  await page.getByRole("link", { name: "Beranda", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Tanggal minggu ini" })
    .getByRole("link", { name: "Jumat, 16 Oktober" })
    .click();
  await expect(page).toHaveURL(/\/calendar\?date=2026-10-16$/);
  await expect(
    page.getByRole("heading", { name: "Jumat, 16 Oktober" }),
  ).toBeVisible();
});

test("quick capture returns to its source and child screens keep the main navigation", async ({
  page,
  mock,
}) => {
  await page.goto("/calendar?date=2026-10-16");
  const tabs = page.getByRole("navigation", { name: "Navigasi utama" });
  const calendar = tabs.getByRole("link", { name: "Kalender" });
  await page.getByRole("link", { name: "Buka catat cepat" }).click();
  await expect(
    page.getByRole("heading", { name: "Catat cepat", exact: true }),
  ).toBeVisible();
  await expect(calendar).toHaveAttribute("aria-current", "location");
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page).toHaveURL(/calendar\?date=2026-10-16$/);
  await tabs.getByRole("link", { name: "Ruang Saya" }).click();
  await page
    .getByRole("region", { name: "Rencana & jadwal" })
    .getByRole("button", { name: /Jadwal shift/ })
    .click();
  await expect(tabs.getByRole("link", { name: "Ruang Saya" })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page).toHaveURL(/\/space$/);
  await tabs.getByRole("link", { name: "Beranda" }).click();
  await expect(
    page.getByRole("heading", { name: "Hari ini", exact: true }),
  ).toBeVisible();
});
