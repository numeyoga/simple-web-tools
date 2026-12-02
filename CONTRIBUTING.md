# Contributing

Thanks for your interest. These apps are small on purpose: please open an issue to discuss
any new feature before writing code.

## Ground rules

- **Local-first.** No backend, no third-party request at runtime, no analytics. Fonts, icons
  and libraries are bundled, never loaded from a CDN.
- **No runtime framework.** Vanilla JavaScript (ES modules) and native CSS. Vite is a
  development and build tool only.
- **English everywhere in code**: identifiers, comments, JSDoc, commit messages, docs.
  User-facing strings go through the app's translation catalog (English, French).
- **Accessible.** WCAG 2.2 AA: keyboard operable, visible focus, labelled controls. Browser
  tests run axe.

## Architecture

New code follows the reference architecture described in
[decision 0004](docs/decisions/0004-reference-architecture.md):

- `src/core/`: pure domain logic, no DOM and no storage. Unit-tested with Vitest.
- `src/adapters/`: IndexedDB, DOM views, files. Covered by Playwright tests.
- Types are written in JSDoc and checked by `tsc --checkJs --strict`.
- ESLint, Prettier and `jsconfig` settings live in [`packages/config`](packages/config/README.md);
  an app extends them instead of copying them.
- **Adding an app.** Register it in [`packages/suite`](packages/suite/README.md) (`src/apps.js`):
  its sidebar brand and the links between apps come from there, and a test fails when `apps/`
  and the registry differ.

## Translations

An app keeps one catalog module per locale (`en`, `fr`) and builds its translator with
[`packages/i18n`](packages/i18n/README.md). Add a one-line test that its `fr` catalog matches
`en` (`compareCatalogs`), and never leave a hard-coded string in a view.

## Before opening a pull request

```bash
npm run verify
npm run test:e2e
```

Both must pass locally. CI runs the checks of `npm run verify` but **not** the browser tests, which
take too long there: nothing else catches a broken journey before `main` is deployed.

A `pre-push` hook runs the browser tests of the pushed commits, in a temporary worktree, and stops
the push when one fails. Enable it once per clone (install scripts are disabled, so `npm install`
cannot do it):

```bash
git config core.hooksPath .githooks
```

It needs a browser: a Playwright server on `ws://127.0.0.1:3000`, or `npx playwright install chromium`.

Pull requests also run the [automated security checks](docs/decisions/0007-supply-chain-security.md):
dependency audit and review, CodeQL and a workflow audit. A new dependency needs a license
compatible with MIT and a reason in the app's README.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), with the app or package name as
the scope:

```text
feat(chrono): add a CSV export to the weekly report
fix(storage): keep the write lock when the tab is hidden
docs: explain the single-origin storage rule
```

## Storage rules

All apps share one origin on GitHub Pages, so every persisted name is prefixed with the app
name: IndexedDB databases, `localStorage` keys, Web Locks, `BroadcastChannel` names and
Service Worker scopes. See [decision 0005](docs/decisions/0005-single-origin-hosting.md).

A schema change ships with a migration and a test that opens data written by the previous
version.
