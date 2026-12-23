import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, test } from "vitest";

import { parseCompactIndex, queryCompactIndex } from "./viewportQuery";

describe("viewport query real-data contract", () => {
  test("real compact index parses and post-load Beijing query stays below 100 ms", () => {
    const path = resolve("../data/processed/explore/tgaz_compact.json");
    const source = parseCompactIndex(JSON.parse(readFileSync(path, "utf8")));
    const result = queryCompactIndex(source, [115.4, 39.15, 117.4, 40.65], 1911);
    expect(source.records).toHaveLength(71393);
    expect(result.activeRecordCount).toBeGreaterThan(100);
    expect(result.queryLatencyMs).toBeLessThan(100);
  });
});
