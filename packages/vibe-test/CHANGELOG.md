# Changelog

All notable changes to `@esthernandez/vibe-test` will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.4.2] — 2026-12-16 · Coverage you can trust

### Fixed

- **The CI gate works.** The workflow that `/vibe-test:generate` offers runs the Vibe Test CLI, and that CLI scored every project 0.0. CLI 0.3.0 fixes it. The workflow now names that exact version and your audit's tier. It also installs pnpm, which GitHub runners do not have.
- **vitest projects are measured with vitest.** The skills said to wrap the tests in c8, which reads 0% there.
- **vitest 4: the proposed fix for an incomplete report works.** vitest 4 ignores `--coverage.all` without an error. The proposal is now `coverage.include`.
- **A cherry-picked report is never a pass.** The coverage state file carries the real result, and the gate reacts to it at any score.
- **Single-file components count as source.** `.vue` and `.svelte` files, and source folders named `build`, `out` or `coverage` below the project root, were missing from the count.
- **Security findings load.** The findings schema matches what vibe-sec writes.
- **Tier thresholds in the guide match the formula**: 30, 55, 70, 80 and 90.
- **The skills no longer say that the engine edits your config.** Claude applies the change, after you agree.

### Added

- A listing icon, the MIT license file, and tests in CI on Ubuntu and Windows.

## [0.4.1] — 2026-10-16

### Fixed

- **Commands now load their skills.** A plugin command shadows the skill with the same name, so the slash command loaded only the short command wrapper and the full skill instructions never loaded. Each wrapper now points the agent at its `SKILL.md`.
- **npm package version back in lockstep.** `@esthernandez/vibe-test` moves from 0.3.0 to 0.4.1 to match the plugin.

### Added

- **Static plugin check in CI** (`scripts/check-plugin.js`). Fails on SKILL or command frontmatter that would load with empty metadata, and on a command wrapper that doesn't point at its skill.

## [0.3.0] — 2026-06-09 · The tool learns its own product type (GAP-20 + GAP-13 Tier 1)

From the quality-net gap analysis (vibe-plugins `docs/quality-net-gap-analysis-2026-06-09.md`): the family's own test tool could not name the family's own app type — a shipped stable-channel plugin classified as "static site" and was gate-passable on one smoke test, and a .NET repo silently no-op'd into a zero-source "static" that read as coverage.

### Added

- **Four new app types.** `claude-code-plugin` (the `.claude-plugin/plugin.json` first-match rule — root, one level down, `packages/*`, `plugins/*`; denominator: schemas + scripts + skill contracts), `cli-tool` (package.json `bin` or a commander/yargs/oclif-class dep; denominator: command handlers + exit-code contract), `library` (entry points without surface; denominator: exported public API), and `unsupported-stack` (see below). Matrix rows with per-level requirements in `framework.md` + the guide SKILL; marketplace/registry-distributed plugins and CLIs floor at `public-facing` tier — published artifacts ship to strangers.
- **Honest decline (`unsupported-stack`).** Foreign-stack markers (dotnet/python/go/rust/jvm/luau/swift, bounded depth-3 scan) with no — or only a token — JS/TS manifest now produce a declared out-of-scope: audit stops after classification (no score, no `covered-surfaces.json` write), gate exits 2 ("cannot assess — this is not a pass"). A "static" classification on a stack the scanner can't read implied assessment that never happened.
- **Detector signals.** `DetectionResult` gains `pluginManifests`, `binEntries`, `libraryEntrySignals`, `foreignStacks`; `detectFrameworksPure` accepts them via a new optional `extras` param.
- **Classifier unit suite** (`tests/unit/scanner/classify-app-type.test.ts`) — the rule matrix had no direct tests; the pre-v0.3 absurdities (plugin→static, .NET→static) are pinned as regressions.

### Changed

- **Migration note (state contract).** `Classification.app_type` widened from 6 to 10 values; `state.json` `schema_version` stays 1 (additive enum). Older vibe-test installs reading a v0.3 `state.json` will see unfamiliar `app_type` strings — they render verbatim and harm nothing, but gate/audit semantics for the new values require v0.3.0. `covered-surfaces.json` (the vibe-sec seam) is unchanged.
- **Leak scrub (promotion-checklist burn-down).** All 8 personal-path findings from the 2026-06-09 marketplace-gate baseline removed (SECURITY.md, guide SKILL, the WSEYATM dogfood log). vibe-test's burn-down rows are clear.

Dogfood (real repos, not fixtures): Vibe-Doc → `claude-code-plugin` (0.95, was "static"); Sanduhr → `unsupported-stack` naming `swift + python + dotnet` (was a silent zero); vibe-test's own repo → `claude-code-plugin`. 317 tests green.

Note: `@esthernandez/vibe-test-cli` bundles the engine at build time — the new app types reach the standalone CLI on its next publish.

## [0.2.5] — 2026-06-09 · Evolve-driven structural fixes + version-field correction

Applies all five proposals from the 2026-06-09 `/vibe-test:evolve` run (paper trail in `applied-changes.md`) and rolls the plugin manifest version forward, which had slipped behind the `vibe-test-v0.2.4` tag.

### Added

- **vitals Check #8 — release consistency (tag vs manifest)** — compares `.claude-plugin/plugin.json` `version` against the highest `vibe-test-v*` tag. Pass when equal, warn when the manifest is ahead (release staged, not yet tagged), fail when a tag shipped ahead of the manifest. Catches exactly the slip this release corrects.

### Changed

- **`/evolve` solo-repo identity gate** — the blocking prerequisite now verifies `remote.origin.url` resolves to `estevanhernandez-stack-ed/vibe-test` (and that the evolve SKILL exists under the resolved root) before any write, instead of gating on the retired Vibe Plugins monorepo. Protects the `proposed-changes.md` paper trail from forking into lookalike scratch/archive directories.
- **`/evolve` input hygiene** — synthetic smoke/CI self-test entries are excluded from weighting and baselines, and an empty 30-day window with older signal triggers a defined widen-to-all-time (weights flagged stale) or abort prompt instead of improvisation.

### Fixed

- **Manifest version corrected** — `.claude-plugin/plugin.json` read `0.2.3` while the `vibe-test-v0.2.4` tag had already shipped; rolled forward to `0.2.5` (skipping the mislabeled `0.2.4`). Banners, session-log entries, and Pattern #15 resolutions now report the right number.
- **Friction-trigger drift** — the `fix`, `gate`, `posture`, and `coverage` Friction Logging tables declared friction types absent from the `FrictionType` union and `friction-triggers.md`; all four are realigned to the canonical map so `/evolve` can weight the signal they emit. Two body-prose emissions of the same orphan types (`gate` default-tier, `fix` deferred-diagnosis) were removed.
- **Stale vitals runtime paths** — the vitals command-files row pointed at `.claude-plugin/commands/*.md`; corrected to `commands/*.md`. Sibling stale-path mentions in `guide` (framework.md location) and the framework-doc references in `evolve`/`vitals`/`guide` were repointed at canonical homes.

## [0.2.4] — 2026-04-19 · First release from solo repo

No functional code changes — this release marks the migration from the `vibe-plugins` monorepo into the dedicated solo repo at `github.com/estevanhernandez-stack-ed/vibe-test`.

### Changed

- `repository.url` now points at the solo repo (`vibe-test`) instead of the monorepo (`vibe-plugins`)
- `homepage` and `bugs` URLs updated to the new solo repo
- Git history preserved via `git filter-repo` — all 19 pre-existing commits and the four `vibe-test-v0.2.0`–`v0.2.3` tags are intact on the new remote

### Channel model

Vibe Test now ships on two channels:

- **Canary** tracks `main` on the solo repo at `github.com/estevanhernandez-stack-ed/vibe-test` — paste that URL in Claude Code's Add Marketplace dialog to see edge releases the moment they land
- **Stable** installs via the aggregated 626Labs marketplace at `github.com/estevanhernandez-stack-ed/vibe-plugins`, which pins this plugin to a specific tag. Promotion happens by bumping the `ref` field in that marketplace's `marketplace.json`

## [0.2.0] — 2026-04-18 · First public release

First shippable release of Vibe Test. Twelve `/checklist` items completed end-to-end, dogfooded against the real WeSeeYouAtTheMovies codebase.

### Added

- **Router + 7 subcommand SKILLs** — `/vibe-test` (identity + next-step), `/vibe-test:audit`, `/vibe-test:generate`, `/vibe-test:fix`, `/vibe-test:coverage`, `/vibe-test:gate`, `/vibe-test:posture`. An eighth SKILL, `/vibe-test:evolve`, ships for Pattern #10 agent-authored changelogs.
- **Deterministic primitives** — `src/scanner/` (typescript-estree AST walk, framework detector for vitest/jest/playwright/cypress/mocha, route/component/model/integration inventories, harness-break detectors for the three WSYATM-class failure modes), `src/coverage/` (vitest + jest adapters with adaptation-prompt UX, c8 --all fallback, cherry-picked-denominator check, weighted-score pure function), `src/reporter/` (ReportObject + markdown/banner/JSON renderers with tier-adaptive language), `src/composition/` (Pattern #13 anchored registry + dynamic discovery capped at 1 suggestion).
- **Audit SKILL + classifier** — 6 app types × 5 maturity tiers × 5 context modifiers, mixed-stack graceful degradation with confidence drop from 0.9 → 0.6, F2 harness-break finding types separated from test-logic breaks.
- **Generate SKILL** — confidence-tiered routing (auto ≥0.90 / stage 0.70–0.89 / inline <0.70), env-var detection (`process.env.*`, `import.meta.env.*`, dotenv), HEAD-hash branch-switch check on pending accept, rejection-pattern probe at ≥3 consecutive rejects (captures to friction.jsonl or wins.jsonl), idiom matching (vitest / jest), scoped generation honoring prior audit scope, `--dry-run` + `--apply-last-dry-run` with 24h cache TTL.
- **Fix / Coverage / Gate / Posture SKILLs** — F1 confidence-routed repair with deferral to `superpowers:systematic-debugging`, F2 harness-level break detection, F3 scoped fix, rollback hook to `.vibe-test/pending/`; honest-denominator coverage with Tessl deferral and CI sidecar; gate with exit 0/1/2 + GitHub Actions `::error::`/`::warning::` annotations under `GITHUB_ACTIONS=true`; posture read-only ambient summary (≤40 lines, <3s).
- **Builder-sustainable handoff** — `docs/TESTING.md` (6 framework-agnostic sections), `docs/test-plan.md` (chronological decision log), opt-in `.github/workflows/vibe-test-gate.yml` stub with env-placeholder block, graduating-to-next-tier section, H7 ecosystem recommendations surfaced per repo.
- **Runtime hooks** — `--with-runtime=dev-server` probe (free-port allocation, stdio-redirected spawn, readiness polling, route probing with schema-valid payloads, signal-handled shutdown), `--with-runtime=playwright` MCP bridge with graceful degradation to static-only.
- **CLI package** — `@esthernandez/vibe-test-cli` ships `audit`/`coverage`/`gate`/`posture` deterministic commands; `generate`/`fix` exit `2` with plugin-only message pointing at Claude Code session. Commander-based entrypoint, GH Actions annotation auto-detection, exit-code contract.
- **Self-Evolving Plugin Framework**
  - **Pattern #4** — memory decay (preferred_framework 90d TTL, testing_experience 180d)
  - **Pattern #6** — friction-logger SKILL with per-command trigger contracts
  - **Pattern #7** — schema-versioned state with idempotent migrations + `.bak` writes
  - **Pattern #8** — `/vibe-test:vitals` self-test SKILL
  - **Pattern #10** — `/vibe-test:evolve` agent-authored proposals from friction.jsonl + wins.jsonl + 30d session logs
  - **Pattern #11** — `data-contract.md` documenting ownership of every state file
  - **Pattern #12** — beacons for cross-plugin coordination (vibe-sec handshake)
  - **Pattern #13** — anchored "Plays well with" registry (7 complements) + dynamic discovery rule
  - **Pattern #14** — `wins.jsonl` with three capture techniques (absence-of-friction, explicit success, external validation)
  - **Pattern #15** — `.claude-plugin/active-path.json` + `RESOLVE.md`
  - **Pattern #16** — blocking vs shaping prereqs declared in every SKILL
- **WSYATM regression fixture** at `tests/fixtures/wseyatm-snapshot/` — reduced, anonymized snapshot reproducing the three known WSYATM findings (broken vitest forks-pool, missing jest binary, cherry-picked denominator).
- **Dogfood report** at `docs/dogfood-wseyatm-v0.2.md` — first-patient validation run of all four CLI sub-tests against the real WeSeeYouAtTheMovies codebase.

### Security

- `pnpm audit` at monorepo root reports 2 moderate CVEs in transitive dev dependencies (esbuild, vite — both via `@vitest/coverage-v8 → vitest`). Neither touches shipped runtime surface. See [`SECURITY.md`](./SECURITY.md) for status + deferral rationale.
- Secrets scan across `packages/vibe-test/` + `packages/vibe-test-cli/` history: clean. All `api_key`/`password`/`token`/`secret` matches are detector patterns in source code, not committed credentials.
- `.env.example` is an explicit non-deliverable — Vibe Test consumes no environment variables itself; env-var detection runs against the user's app.
- `pnpm-lock.yaml` committed at monorepo root; deps pinned via caret ranges managed by pnpm's workspace resolution.

### Not in v0.2 (deferred)

- Python test generation — paired with the Sanduhr "second patient" in v0.3
- Headless CLI `generate` / `fix` — requires `ANTHROPIC_API_KEY`; v0.3
- Team-concurrent pending/ merge semantics — v0.2 ships awareness-only warnings
- Docker / containerization for dev-server isolation
- Flaky test detection
- Visual regression test generation
- Mutation testing — outside diagnostic-and-retrofit positioning

## [0.0.1] — reserved

Placeholder slot for the pre-v0.2 marketplace declaration. Not published.
