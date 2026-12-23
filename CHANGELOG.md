# Changelog

All notable project changes will be documented in this file. The format is
based on Keep a Changelog, and the project intends to use Semantic Versioning
for public software releases.

## [Unreleased]

### Changed

- Updated Python and Web development dependencies (`pyshp>=2.3,<4`, `httpx>=0.28,<0.30`, `pytest>=8.3,<10`, `electron` 45.3.2, `electron-builder` 26.18.0, `vite` 8.4.0, `vitest` 5.1.0, `maplibre-gl` 6.20.0, `jsdom` 31.0.1).
- Updated documented Node.js requirements to `^22.22.2`, `^24.15.0`, or `>=26.0.0`.

### Security

- Resolved transitive npm security advisories via lockfile updates and scoped overrides (`minimatch` 11.0.10, `tar` 8.1.12, `semver` 7.8.6).

## [0.1.1] - 2026-10-19

### Added

- Public open-source repository policy, Apache-2.0 license, contribution and
  security documentation, public CI, and release audit.
- Separate coverage metadata distinguishing snapshots, interval records,
  limited support, and empty viewport results while preserving source validity
  dates.
- Reviewed late-Qing institution notes matched by exact source type within
  1901–1911 under an explicit release boundary.
- Reproducible minimal, standard, and rich offline modern-reference basemap
  styles with all four required font stacks bundled and verified.
- Standalone Windows x64 portable packaging workflow and automated
  packaged-app smoke validation.

### Fixed

- Kept public tests and builds independent of restricted local datasets and
  hid settlement layers from User Mode.
- Resolved Electron and transitive npm security advisories (`source-map-js`,
  `sprintf-js`, and related dependencies) and aligned Python, Web, and desktop
  versions to `0.1.1`.

## [0.1.0] - 2026-08-11

### Added

- Reproducible TGAZ/CHGIS data POC and provenance-aware normalization.
- Viewport-driven MapLibre interface with an exact-year timeline.
- Manual historical layer controls, co-location grouping, defensive details,
  display modes, and modern-reference fallback.
- Source coverage, identity-safety, coordinate, and source-upgrade QA tools.

[Unreleased]: https://github.com/Shuo-Niu/chrono_china/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/Shuo-Niu/chrono_china/releases/tag/v0.1.1
[0.1.0]: https://github.com/Shuo-Niu/chrono_china/releases/tag/v0.1.0
