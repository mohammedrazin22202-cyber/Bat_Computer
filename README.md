# Batcomputer — 2027 Life Planner

A Batman-inspired minimalist 2027 life planner built with vanilla ES modules, Node.js/Express, and **MongoDB Atlas** — featuring an interactive zero-dependency 3D hologram viewport, drag-and-drop Kanban board, offline sync queue, multi-step undo (`Ctrl+Z`), and domain-specific goal trackers.

## Features

- **Overview Cockpit**: Live KPIs, up-next tasks, quick habit logging, 12-week habit consistency heatmap, top 3 weekly priorities, JSON backup/restore, and a compact interactive **3D showcase** (`Emblem`, `Gotham`, `Stats` — drag to orbit 360°, scroll to zoom, fullscreen mode).
- **Today**: List & HTML5 **drag-and-drop Kanban board** (`Queued`, `In progress`, `Done`), recurring tasks (`daily`, `weekdays`, `weekly`), search/filters, and floating **Focus Timer**.
- **Calendar**: Interactive month grid showing goal deadlines, habit hit counts, and tasks due with a day-detail panel.
- **Habits**: Weekly tracker for Gym, Reading, Water, and Sleep with streaks, quick-log steppers, 14-day trend area charts, and exact numeric logging.
- **Goals**:
  - **Run a Half Marathon**: Dated run mileage log with cumulative km chart.
  - **Read 12 Books**: Interactive book shelf (`queued` → `reading` → `finished`).
  - **Launch One App**: Milestone checklist with auto-synced progress.
- **Weekly Review**: Auto-computed weekly telemetry, 1–10 score slider, wins, friction points, Top 3 next week (with one-click promote to Today), and notes.
- **Groceries**: Flat or aisle-grouped list, quick staples, clipboard copy, and clear checked.
- **Extras**: Global `Ctrl+K` / `⌘K` command palette, multi-step undo (`Ctrl+Z`), persistent offline sync replay queue, and **Gotham Night / Wayne Tower Day** theme toggle.

## Project Structure

```
server.js          Express API with strict validation, rate limiting & Atlas sync
seedData.js        Initial 2027 example dataset (auto-seeds empty DB only)
verify-db.js       MongoDB Atlas connectivity check
test-api.js        Automated API & validation smoke test suite
public/
  index.html       App shell
  styles.css       Matte-obsidian & warm-stone design system
  js/
    app.js         State, views, drag-and-drop Kanban, undo, command palette
    api.js         Sync client with persistent offline replay queue
    holo3d.js      Zero-dependency 3D Canvas engine (emblem, city, data towers)
    seed.js        Client-side seed fallback for offline/local mode
    utils.js       Date helpers, SVG rings/charts, icons
```

## Quick Start

1. Copy `.env.example` to `.env` and add your MongoDB Atlas credentials:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the server:
   ```bash
   npm start
   ```
4. Open `http://127.0.0.1:3000`.

## Scripts

- `npm start` — start the Express server (`127.0.0.1:3000`)
- `npm run dev` — start with `node --watch`
- `npm run verify` — ping MongoDB Atlas and list collections
- `npm test` — run API validation, seed-guard, and CRUD round-trip tests

## Security

- `.env` is excluded via `.gitignore` — **never commit database credentials**.
- `POST /api/seed` requires `{ "confirm": "RESET_ALL_DATA" }` to prevent accidental wipes.
- All endpoints enforce strict field validation, ID sanitization, security headers (`nosniff`, `SAMEORIGIN`), and request rate limiting.
