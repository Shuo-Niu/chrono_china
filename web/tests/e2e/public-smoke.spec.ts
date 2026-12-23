import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const institutionNotes = readFileSync(
  resolve("../data/processed/knowledge/qing_late_institution_notes_v0.1.json"),
  "utf8",
);

const syntheticIndex = JSON.stringify({
  schema_version: "1.0",
  generated_at: "2026-12-23T00:00:00Z",
  fields: [
    "tgaz_id",
    "name",
    "name_pinyin",
    "valid_from",
    "valid_to",
    "lon",
    "lat",
    "feature_type",
    "parent_source_id",
    "parent_name",
    "location_confidence",
  ],
  source: {
    dataset: "synthetic-public-ci-fixture",
    normalized_path: "synthetic",
    normalized_sha256: "synthetic",
    record_count: 4,
    canonical_uri_template: "https://example.invalid/place/{TGAZ_ID}",
    license: null,
  },
  records: [
    ["syn_prov_1", "测试行省", "Ceshi Xingsheng", 1901, 1911, 116.4, 39.9, "省", null, null, "source_point"],
    ["syn_county_1", "测试州县", "Ceshi Zhouxian", 1800, 1911, 118.8, 32.0, "县", "syn_prov_1", "测试行省", "source_point"],
    ["syn_town_1", "测试村镇", "Ceshi Cunzhen", 1911, 1911, 114.3, 30.6, "村镇", "syn_county_1", "测试州县", "source_point"],
    ["syn_bce_1", "测试古县", "Ceshi Guxian", -200, -50, 108.9, 34.3, "县", null, null, "source_point"],
  ],
});

const rawCoverage = JSON.parse(
  readFileSync(resolve("../data/metadata/historical_layer_coverage.json"), "utf8"),
);
const coverageMetadata = JSON.stringify({
  ...rawCoverage,
  canonical_index: {
    ...rawCoverage.canonical_index,
    bytes: Buffer.byteLength(syntheticIndex, "utf8"),
    record_count: 4,
    sha256: createHash("sha256").update(syntheticIndex, "utf8").digest("hex"),
    observed_envelope: { min_year: -200, max_year: 1911 },
  },
});

function yearToOrdinal(year: number): number {
  if (year === 0) throw new Error("year zero is unsupported");
  return year < 0 ? year : year - 1;
}

async function setYear(page: Page, year: number): Promise<void> {
  const map = page.getByTestId("map");
  await page.getByTestId("timeline-range").evaluate((element, ordinal) => {
    const input = element as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      input,
      String(ordinal),
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, yearToOrdinal(year));
  await expect(map).toHaveAttribute("data-snapshot-year", String(year));
  await expect(map).toHaveAttribute("data-query-result-year", String(year));
}

test("public synthetic Chromium smoke verifies rendering, timeline, layer controls, and details", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));

  await page.route("**/explore/tgaz_compact.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: syntheticIndex }),
  );
  await page.route("**/coverage/historical_layer_coverage.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: coverageMetadata }),
  );
  await page.route("**/knowledge/qing_late_institution_notes_v0.1.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: institutionNotes }),
  );

  await page.goto("/?qa=1");

  const map = page.getByTestId("map");
  await expect(map).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  await expect(map).toHaveAttribute("data-explore-index-status", "ready", { timeout: 30_000 });
  await expect(map).toHaveAttribute("data-coverage-metadata-status", "ready", { timeout: 30_000 });
  await expect(map).toHaveAttribute("data-institution-notes-status", "ready", { timeout: 30_000 });

  await expect(map).toHaveAttribute("data-snapshot-year", "1911");
  await expect(map).toHaveAttribute("data-historical-point-count", "1");
  await expect(page.locator('[data-legend-tier="unclassified"]')).toHaveCount(0);

  const countyToggle = page.locator('[data-legend-tier="county"]');
  await expect(countyToggle).toHaveAttribute("aria-pressed", "false");
  await countyToggle.click();
  await expect(countyToggle).toHaveAttribute("aria-pressed", "true");
  await expect(map).toHaveAttribute("data-historical-point-count", "2");

  await setYear(page, -100);
  await expect(map).toHaveAttribute("data-historical-point-count", "1");
  await expect(map).toHaveAttribute("data-historical-point-ids", /syn_bce_1/);

  await setYear(page, 1911);
  await expect(map).toHaveAttribute("data-historical-point-count", "2");

  await page.getByRole("button", { name: "仅点" }).click();
  await expect(map).toHaveAttribute("data-historical-display-mode", "point_only");
  await page.getByRole("button", { name: "点/标签" }).click();
  await expect(map).toHaveAttribute("data-historical-display-mode", "point_label");

  const provinceMarker = page.locator('[data-member-ids*="syn_prov_1"]').first();
  await expect(provinceMarker).toBeVisible();
  await provinceMarker.click();
  const institutionNote = page.getByTestId("institution-note");
  await expect(institutionNote).toBeVisible();
  await expect(institutionNote).toContainText("清末的省");

  expect(pageErrors).toEqual([]);
});
