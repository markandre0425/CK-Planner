# CK-Planner

Booking & schedule planner for CK Transient Inn (Unit 4-224, The Courtyards, Baguio City).

## Features

- **Field Tracking**:
  - `Who`: Guest name and contact details.
  - `Where`: Booking platform (`Facebook`, `Airbnb`, `Agoda`, `Booking.com`, `Walk-in`, `Direct`).
  - `When`: Check-in date (`YYYY-MM-DD`, default 2:00 PM).
  - `Until When`: Check-out date (`YYYY-MM-DD`, default 11:00 AM).
- **Conflict Prevention Engine**:
  - Real-time overlap rejection: `(newWhen < existing.untilWhen && newUntilWhen > existing.when)`.
  - Supports same-day turnovers (Check-out at 11:00 AM and Check-in at 2:00 PM on the same date).
- **Planner Timeline**:
  - Monthly schedule grid highlighting occupied vs vacant dates.
  - Color-coded badges for booking channels.
- **Bookings Table**:
  - Filter by platform or reservation status.
  - Instant search across guest names and notes.

## Project Structure

```
CK-Planner/
├── apps/
│   ├── server/       # Node.js + Express + TypeScript API + conflict engine
│   └── web/          # Vite + React + TypeScript + Tailwind CSS dashboard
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
