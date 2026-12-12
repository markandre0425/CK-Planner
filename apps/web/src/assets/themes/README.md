# Unit 4-224 Theme Banner Assets

This folder holds the 3:1 header banner illustrations for Unit 4-224's Pinterest-style calendar themes.
`apps/web/src/utils/calendarThemes.ts` auto-discovers every `*.webp` file here via `import.meta.glob` and lazy-loads it only when that theme is selected.

## Status (16 ready · 5 missing)

| File | Theme | Status |
|---|---|---|
| `obsidian.webp` | Obsidian · Unit Photo | Ready (cropped from `livingroom.webp`) |
| `botanical.webp` | Cozy Botanical | Ready |
| `academia.webp` | Dark Academia | Ready |
| `pastel.webp` | Soft Pastel | Ready |
| `mocha.webp` | Minimal Mocha | Ready |
| `cottagecore.webp` | Cottagecore Meadow | Ready |
| `celestial.webp` | Celestial Night | Ready |
| `new-year.webp` | New Year | Ready |
| `panagbenga.webp` | Panagbenga (Baguio) | Ready |
| `valentines.webp` | Valentine's | Ready |
| `summer.webp` | PH Summer | Ready |
| `coastal.webp` | Coastal Breeze | Ready |
| `independence.webp` | Independence Day (PH) | Ready |
| `baguio-pine.webp` | Baguio Pine & Mist | Ready |
| `halloween.webp` | Halloween / Undas | Ready |
| `christmas.webp` | Pasko / Christmas | Ready |
| `sakura.webp` | Sakura Spring | **Missing** (quota limit hit) |
| `lavender.webp` | Lavender Dream | **Missing** (quota limit hit) |
| `autumn.webp` | Autumn Harvest | **Missing** (quota limit hit) |
| `winter.webp` | Winter Frost | **Missing** (quota limit hit) |
| `retro.webp` | Retro Checker | **Missing** (quota limit hit) |

## Specs for the 5 Missing Banners

- **Dimensions & Format:** `1500×500` px (3:1 wide aspect ratio), `.webp`, quality ~78 (~35–90 KB).
- **Composition:** Concentrate the main illustration on the **right ~40%** of the frame; keep the **left ~55%** calm and softly faded so the Month heading stays crisp and legible.
- **Rules:** Soft hand-painted watercolor + paper texture style. **No text, letters, numbers, logos, or watermarks.**

### Art Briefs & Palettes
1. **`sakura.webp`** — Japanese cherry blossom (sakura) spring branch with drifting soft pink petals; pale pink (`#f4a6c0`) + soft green (`#7aa874`) on warm cream (`#fff5f7`).
2. **`lavender.webp`** — Lavender field rows fading into a soft hazy lilac sky; lilac (`#a58be0`) + deep violet (`#5f4b8b`) + muted green on `#f6f2fb`.
3. **`autumn.webp`** — Falling maple & oak leaves in rust (`#c8643a`), mustard (`#d9a02b`), and burgundy with a few small pumpkins on warm cream (`#fbf3e8`).
4. **`winter.webp`** — Snow-dusted highland pine branches with frosty ice-blue light (`#9ed4f5`) and gentle snowflakes on deep slate navy (`#0b1624`).
5. **`retro.webp`** — Pastel Y2K pink (`#ff8fb1`), mint (`#7ad7c1`), and butter-yellow checkerboard accents with clean playful abstract stars and squiggles on cream (`#fff8e6`).

## How to Add Them
Drop any of the 5 `.webp` files above into this folder (`apps/web/src/assets/themes/`) with the exact lowercase filename and run `pnpm --filter web build`. No TypeScript or React code changes are required — Vite picks them up automatically.
