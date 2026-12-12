# CK-Planner

Booking & schedule planner for CK Transient Inn (Unit 4-224, The Courtyards, Baguio City), plus a Taxi planner and the Receipt & Gate Authorization Generator.

**Production:** https://ck-planner-taupe.vercel.app/ (deploys from `main` on Vercel)

## Features

### Unit 4-224 (admin only)
- **Field Tracking**: `Who` (guest), `Where` (`Facebook`, `Airbnb`, `Agoda`, `Booking.com`, `Walk-in`, `Direct`), `When` (check-in, 2:00 PM), `Until When` (check-out, 11:00 AM), plus `Amount` and `DP`.
- **Conflict Prevention Engine**: rejects overlaps `(newWhen < existing.untilWhen && newUntilWhen > existing.when)`; same-day turnovers (11:00 AM out / 2:00 PM in) are allowed.
- **Calendar**: monthly grid with platform color + icon on every chip, matching legend pills, `IN`/`OUT` markers, dashed outlines for **pending** bookings, same-day turnover badges, Quick-Peek detail modal, PH/Baguio holiday labels, and 21 selectable Pinterest/seasonal full-page themes (`Auto by Month` + swatch picker). Theme banner artwork status and instructions for the 5 remaining banners live in [apps/web/src/assets/themes/README.md](apps/web/src/assets/themes/README.md).
- **Bookings Table**: filter by platform/status, search guest names and notes, confirm/delete, open any booking in the Generator.
- **Monthly profit**: stat cards show the selected month's profit from booking amounts.

### Generator tab (admin only)
- Receipt & Gate Authorization image generator (`generator/`), embedded as a tab and at `/generator/` (blocked for logged-out and viewer users).
- Chat parser, automatic Baguio rate engine, Copy / Save / Share images, Google Calendar draft.
- **Save to Planner** adds the booking to Unit 4-224 with success/error toast alerts.

### Taxi
- Taxi driver schedule with driver colors, Wednesday notes, and default **boundary** and **cashbond** settings.
- Viewer accounts get read-only Taxi access.

### Automation
- `automation/agoda_to_calendar.gs`: Google Apps Script that turns Agoda / Airbnb / Booking.com confirmation emails into Google Calendar events (conflict-checked against imported iCal feeds), with deep links to `https://ck-planner-taupe.vercel.app/generator/`. Setup steps in `automation/README.md`.
- After editing the script, paste it into script.google.com and click **Save**.

## Project Structure

```
CK-Planner/
├── apps/
│   ├── server/       # Node.js + Express + TypeScript API, auth, conflict engine
│   └── web/          # Vite + React + TypeScript + Tailwind CSS dashboard
├── api/              # Bundled server for Vercel
├── generator/        # Static Receipt & Authorization generator (served at /generator/)
├── automation/       # Google Apps Script email → Calendar sync
├── tests/generator/  # Generator, parser, and auth tests
├── vercel.json
├── package.json
└── pnpm-workspace.yaml
```

## Running the Application

In the root directory:

```bash
# Run both frontend and backend concurrently
pnpm dev

# Or run separately:
pnpm dev:server   # Starts API at http://localhost:3001
pnpm dev:web      # Starts Web UI at http://localhost:5173
```

## Tests & Builds

```bash
pnpm test:generator          # Generator, Agoda parser, and admin-gate tests
pnpm --filter web build      # Type-check + build the dashboard
pnpm --filter server build   # Type-check the API
```

## Deployment

Push to `main` → Vercel Production. Feature branches get Vercel Preview URLs. Environment variables (auth, database) must be set for both Production and Preview in Vercel project settings.
