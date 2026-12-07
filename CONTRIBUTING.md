# Contributing to ShiftSync

Thanks for your interest! Bug reports, ideas and pull requests are all welcome.

## Development setup

```bash
nvm use            # Node 24 (see .nvmrc); Node 22+ with npm 11+ also works
npm install
npm run dev        # http://localhost:5173
```

> npm 10 has a known crash (`Cannot read properties of null (reading 'edgesOut')`) when resolving this project's peer dependencies. Use npm 11+ (bundled with Node 24), or run `npx npm@11 install`.

## Before opening a PR

```bash
npm run typecheck
npm test
npm run build
```

CI runs the same three steps on every pull request.

## Where things go

- **Domain logic** (dates, recurrence, editing, planning, export, storage) goes in `src/lib/` as **pure functions** with tests in `src/lib/__tests__/`. Please add or update tests for any behavior change here.
- **UI** goes in `src/components/`; app wiring in `src/App.tsx`; state in `src/state/useStore.ts`.
- **Styles** go in `src/styles.css`, using the CSS variables at the top so light and dark mode both work.
- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first if you're touching time handling or recurrence. Times are floating local strings on purpose.

## Conventions

- TypeScript strict mode; avoid `any`.
- Keep components accessible: labelled controls, keyboard support, visible focus.
- Small, focused commits with descriptive messages.
- Never commit personal data: backup `.json` and `.ics` files are git-ignored for a reason.

## Reporting bugs

Open an issue with steps to reproduce and your device/browser. Please leave real schedule details out of screenshots.
