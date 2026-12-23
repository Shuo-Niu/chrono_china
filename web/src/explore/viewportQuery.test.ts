import { describe, expect, test } from "vitest";

import {
  compactIndexYearRange,
  parseCompactIndex,
  queryCompactIndex,
  type CompactHistoricalIndex,
} from "./viewportQuery";

function index(records: CompactHistoricalIndex["records"]): CompactHistoricalIndex {
  return {
    schema_version: "1.0",
    generated_at: "2026-08-10T00:00:00Z",
    fields: [
      "tgaz_id", "name", "name_pinyin", "valid_from", "valid_to", "lon", "lat",
      "feature_type", "parent_source_id", "parent_name", "location_confidence",
    ],
    source: {
      dataset: "test",
      normalized_path: "test",
      normalized_sha256: "test",
      record_count: records.length,
      canonical_uri_template: "http://example/{TGAZ_ID}",
      license: null,
    },
    records,
  };
}

describe("viewport query", () => {
  test("validates compact index schema and computes observed year range", () => {
    const valid = index([
      ["a", "A", "A", -201, 14, 116, 36, "县", null, null, "source_point"],
      ["b", "B", null, 1800, 1911, 117, 37, "府", "p1", "省", "unresolved_conflict"],
    ]);
    expect(parseCompactIndex(valid)).toBe(valid);
    expect(compactIndexYearRange(valid)).toEqual([-201, 1911]);

    expect(() => parseCompactIndex({ ...valid, schema_version: "2.0" })).toThrow("invalid compact historical index schema");
    expect(() => parseCompactIndex({ ...valid, fields: ["tgaz_id"] })).toThrow("invalid compact historical index schema");
    expect(() => parseCompactIndex({
      ...valid,
      source: { ...valid.source, record_count: 99 },
    })).toThrow("invalid compact historical index schema");
  });

  test("uses inclusive exact-year filtering including BCE", () => {
    const source = index([
      ["a", "A", null, -201, 14, 116, 36, "县", null, null, "source_point"],
      ["b", "B", null, 15, 20, 116, 36, "县", null, null, "source_point"],
    ]);
    expect(queryCompactIndex(source, [115, 35, 117, 37], -201).activeRecordCount).toBe(1);
    expect(queryCompactIndex(source, [115, 35, 117, 37], 14).activeRecordCount).toBe(1);
    expect(queryCompactIndex(source, [115, 35, 117, 37], 15).activeRecordCount).toBe(1);
    expect(() => queryCompactIndex(source, [115, 35, 117, 37], 0)).toThrow("non-zero");
    expect(() => queryCompactIndex(source, [115, 35, 117, 37], 1911.5)).toThrow("non-zero");
  });

  test("reports viewport records independently from source coverage", () => {
    const source = index([
      ["a", "A", null, 100, 200, 116, 36, "县", null, null, "source_point"],
    ]);
    expect(queryCompactIndex(source, [115, 35, 117, 37], 50).viewportResult).toBe("NO_RECORDS");
    expect(queryCompactIndex(source, [115, 35, 117, 37], 50).spatialRecordCount).toBe(1);
    expect(queryCompactIndex(source, [115, 35, 117, 37], 100).viewportResult).toBe("HAS_RECORDS");
    expect(queryCompactIndex(source, [120, 30, 121, 31], 100).viewportResult).toBe("NO_RECORDS");
    expect(queryCompactIndex(source, [84, 40, 86, 42], 100).viewportResult).toBe("NO_RECORDS");
  });

  test("maps unresolved location conflicts, antimeridian bboxes, and deterministic latency", () => {
    const source = index([
      ["c1", "东界", "Dongjie", 1900, 1911, 179.5, 20, "县", "p1", "省", "unresolved_conflict"],
      ["c2", "西界", null, 1900, 1911, -179.5, 20, "县", null, null, "source_point"],
    ]);
    let tick = 10;
    const result = queryCompactIndex(source, [179, 19, -179, 21], 1911, () => {
      tick += 5;
      return tick;
    });
    expect(result.activeRecordCount).toBe(2);
    expect(result.queryLatencyMs).toBe(5);
    expect(result.collection.features[0].properties.location_assertion_status).toBe("unresolved_conflict");
    expect(result.collection.features[1].properties.location_assertion_status).toBe("resolved");
    expect(result.collection.features[0].properties.distance_to_anchor_km).toBeGreaterThan(0);
  });
});
