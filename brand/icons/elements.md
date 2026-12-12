# Element Registry — CK Transient Inn Icon Set

Shared root attributes on every SVG:
`xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`

## Envelopes (`24px` grid, `padding = 2`)
- **Square (`18 × 18`, `rx = 2`)**: `x=3..21, y=3..21` (`calendar-stay`, `palette-theme`)
- **Horizontal (`20 × 16`, `rx = 2`)**: `x=2..22, y=4..20` (`key-card`, `car-parking`, `banknote-peso`, `camera-export`)
- **Vertical (`16 × 20`, `rx = 2`)**: `x=4..20, y=2..22` (`door-arch`, `receipt-doc`, `gate-permit`)
- **Circle (`20 dia`)**: `cx=12, cy=12, r=10` (`clock-turnover`, `no-smoking`, `refresh-sync`)

## Recurring Parts
- **Square frame (`rx=2`)**: `<rect x="3" y="4.5" width="18" height="16.5" rx="2"/>`
- **Horizontal card frame (`rx=2`)**: `<rect x="2" y="5" width="20" height="14" rx="2"/>`
- **Tall permit/doc outline (`rx=2`)**: `M 6 2 H 18 A 2 2 0 0 1 20 4 V 20 A 2 2 0 0 1 18 22 H 6 A 2 2 0 0 1 4 20 V 4 A 2 2 0 0 1 6 2 Z`
- **Person head (`r=3.5`)**: `<circle cx="12" cy="7" r="3.5"/>`
- **Person shoulders**: `M 5 20.5 V 19 A 4 4 0 0 1 9 15 H 15 A 4 4 0 0 1 19 19 V 20.5`
- **Checkmark (`0°/45°` disciplined)**: `M 8.5 14 L 11 16.5 L 15.5 12`
- **Prohibition slash (`TL -> BR`)**: `M 5 5 L 19 19`
- **Arrowhead (`4`-unit arms, `0°/90°`)**: `M 19.5 4 V 8 H 15.5`
