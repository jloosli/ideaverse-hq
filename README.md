# Ideaverse HQ

A local dashboard for an Obsidian vault run by Claude Code skills. It shows what's on today, runs skills in the background with one click, and keeps a log of each run.

It runs on your own machine. A browser page can't read files or start processes, so a small local server in `server/` will read the vault and run `claude -p`. For now its endpoints return sample data. It listens on `127.0.0.1` only.

## Run it

```sh
npm install
npm run dev
```

`npm run dev` starts the server and Vite together. Vite proxies `/api` to the server (port 8787, or `API_PORT`).

To run the screens without the server, on the sample data in the browser:

```sh
VITE_SAMPLE=1 npm run dev:web
```

Press ⌘K to search skills.

## Layout

- `src/data/types.ts` defines `DataSource`, the only thing the screens talk to. The web app gets data from the local server; an Obsidian plugin version would implement the same interface over the vault API.
- `src/data/server.ts` is the `DataSource` the app uses by default. It calls the local server.
- `src/data/sample.ts` is made-up data for building the screens. The app uses it when `VITE_SAMPLE=1`.
- `server/` is the local server (Hono). `server/app.ts` has one endpoint per `DataSource` method.
- `src/components/ui/` holds shadcn/ui components. They're copied into the repo on purpose so they can be restyled.

## Configuration

Nothing about a particular vault goes in this repo. The vault location goes in `.env` (see `.env.example`), which git ignores.

## Stack

Vite, React, TypeScript, Tailwind, shadcn/ui, cmdk.
