# Ideaverse HQ

A local dashboard for an Obsidian vault run by Claude Code skills. It shows what's on today, runs skills in the background with one click, and keeps a log of each run.

It runs on your own machine. A browser page can't read files or start processes, so a small local server (not built yet) reads the vault and runs `claude -p`. The screens use sample data until then.

## Run it

```sh
npm install
npm run dev
```

Press ⌘K to search skills.

## Layout

- `src/data/types.ts` defines `DataSource`, the only thing the screens talk to. The web app gets data from the local server; an Obsidian plugin version would implement the same interface over the vault API.
- `src/data/sample.ts` is made-up data for building the screens.
- `src/components/ui/` holds shadcn/ui components. They're copied into the repo on purpose so they can be restyled.

## Configuration

Nothing about a particular vault goes in this repo. The vault location goes in `.env` (see `.env.example`), which git ignores.

## Stack

Vite, React, TypeScript, Tailwind, shadcn/ui, cmdk.
