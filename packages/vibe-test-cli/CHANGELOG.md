# Changelog

All notable changes to `@esthernandez/vibe-test-cli` will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.3.0] — 2026-12-16 · The gate can pass

### Fixed

- **`gate` and `coverage` measure the project.** They looked for c8's report in its printed output. c8 writes it to a file. Every project scored 0.0, so the gate could not pass on any system. The report is now read from the file.
- **vitest projects get their real number.** c8 reads 0% for vitest. The CLI now uses vitest's own coverage, set by flags, and names the package to install when the project has no coverage provider.
- **Windows.** `npx` could not start there ([#3](https://github.com/estevanhernandez-stack-ed/vibe-test/issues/3)).
- **Build output no longer counts as source.** A `dist/` folder at the project root lowered the score.
- **`--test-command` accepts arguments.** `--test-command "npm run unit"` was read as one program name.
- **`--version` and audit reports** print the real version. Both said 0.2.0.
- **Bundled dependencies are up to date** within their version ranges. `pnpm audit` reported 47 advisories for the old set and reports 4 moderate ones now.

### Changed

- **Exit code 2 when coverage cannot be measured.** It was a score of 0 and exit code 1 from `gate`, and exit code 0 from `coverage`.
- **The gate fails when the test command fails**, and prints the last lines of its output.
- **The gate fails when the coverage report leaves out more than a quarter of the source files**, or when there are no source files. It names the missing files. This was a warning.

### Added

- The four app types of plugin v0.3.0 (`claude-code-plugin`, `cli-tool`, `library`, `unsupported-stack`) and single-file components (`.vue`, `.svelte`) in the source count.

## [0.2.5] — 2026-05-24

### Changed

- The engine is bundled, so the CLI has no runtime dependencies.

## [0.2.4] — 2026-04-19 · First release from solo repo

No functional code changes — this release exists to mark the migration from the `vibe-plugins` monorepo into the dedicated solo repo at `github.com/estevanhernandez-stack-ed/vibe-test`.

### Changed

- `repository.url` now points at the solo repo (`vibe-test`) instead of the monorepo (`vibe-plugins`)
- `homepage` and `bugs` URLs updated to the new solo repo
- Workspace dependency on `@esthernandez/vibe-test` resolves via pnpm workspace at the solo-repo root

## [0.2.3] and earlier

See the pre-migration git history at `github.com/estevanhernandez-stack-ed/vibe-plugins` — commits prior to `0eb2179` (the solo-repo scaffolding commit). Versions `0.2.0` through `0.2.3` shipped from the monorepo following the vibe-test package's version cadence.

### v0.2.0–v0.2.3 feature set

- `vibe-test audit` — scanner + classifier + reporter, emits all three output views (markdown / banner / JSON)
- `vibe-test coverage` — honest-denominator coverage measurement via c8 or the detected framework
- `vibe-test gate --ci` — tier-threshold pass/fail with GitHub Actions annotations, exit codes 0 (pass) / 1 (threshold breach) / 2 (tool error)
- `vibe-test posture` — read-only ambient summary of current test posture
- `vibe-test generate` and `vibe-test fix` — plugin-only in v0.2 (require LLM reasoning); exit 2 with a clear message pointing builders at the Claude Code plugin invocation. Headless versions land in v0.3 with `ANTHROPIC_API_KEY`.
