# @esthernandez/vibe-test-cli

The command-line half of [Vibe Test](https://github.com/estevanhernandez-stack-ed/vibe-test): audit, coverage, a tier gate and a status summary, for terminals and CI. No AI calls and no API key.

```bash
npx --yes @esthernandez/vibe-test-cli@latest gate --tier internal
```

## Commands

| Command | What it does | Writes |
|---|---|---|
| `vibe-test audit` | Scans the source, names the app type, lists routes, components, models and integrations. | A report in `docs/vibe-test/` and state in `.vibe-test/` |
| `vibe-test coverage` | Measures line coverage over every source file. | `docs/vibe-test/coverage.json` |
| `vibe-test gate` | Measures coverage and compares it with a tier threshold. | Nothing in the project |
| `vibe-test posture` | Prints the current state in 40 lines or fewer. | Nothing |

All take `--cwd <dir>`. `coverage` and `gate` take `--test-command <cmd>` (default `npm test`). `gate` takes `--tier <tier>` and `--ci`. Run `vibe-test <command> --help` for the rest.

Test generation and repair need Claude. They live in the [Claude Code plugin](https://github.com/estevanhernandez-stack-ed/vibe-test).

## The gate

| Exit code | Meaning |
|---|---|
| 0 | Pass: the score meets the threshold. |
| 1 | Fail: the score is too low, the test command failed, or the coverage report leaves out more than a quarter of the source files. |
| 2 | No verdict: coverage could not be measured. The message names the cause. |

| Tier | Threshold |
|---|---|
| `prototype` | 30 |
| `internal` (default) | 55 |
| `public-facing` | 70 |
| `customer-facing-saas` | 80 |
| `regulated` | 90 |

The gate does not read the tier from an earlier audit. Pass `--tier`.

## How coverage is measured

- **vitest projects** run with vitest's own coverage, set by command-line flags. Your config stays as it is. The project needs `@vitest/coverage-v8` or `@vitest/coverage-istanbul` in the same major version as vitest.
- **All other projects** run their test command under `npx c8 --all`. npx downloads [c8](https://www.npmjs.com/package/c8) from npm when it is not installed.

Both runs count source files that no test imports. Reports go to a temporary folder. Tests run with `CI=true` unless `CI` is set, so a watch mode cannot hang the run. A run stops after 5 minutes.

`--test-command` takes one command, with no shell operators such as `&&` or `|`. Put a longer chain in a `package.json` script and pass `npm run <script>`.

## GitHub Actions

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 22
- run: npm ci
- run: npx --yes @esthernandez/vibe-test-cli@0.3.0 gate --ci --tier public-facing
```

With `GITHUB_ACTIONS=true` or `--ci`, messages become annotations. The verdict also goes to the job summary.

Requires Node 20 or later. MIT, [626Labs LLC](https://626labs.dev).
