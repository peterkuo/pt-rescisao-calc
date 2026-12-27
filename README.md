# PT Rescisão & Severance

Offline final pay and statutory severance calculator for Portugal (*Código do Trabalho*, Lei n.º 7/2009, as amended by **Lei n.º 13/2023 — Agenda do Trabalho Digno**).

## Features

- **Statutory Severance (Art. 366.º & Art. 344.º n.º 2 CT)**:
  - Dismissal / redundancy / mutual agreement: **14 days/year** post-May 2023 (automatically segmented at **12 days/year** for prior tenure from Oct 2013–Apr 2023).
  - Fixed-term contract expiry (*caducidade* by employer): **24 days/year** post-May 2023 (18 days/year prior).
  - Statutory caps enforced: 20× RMMG/SMN monthly ceiling and 12× salary / 240× RMMG global cap (2025 & 2026 SMN selectable).
- **Unused Vacation & Proportional 13th/14th Subsídios (Art. 239.º, 245.º, 263.º, 264.º CT)**:
  - Prior-year unused vacation (`22 working days/year` basis) and optional unpaid prior holiday allowance.
  - Cessation-year proportional vacation (including 2 days/month admission-year rule), *subsídio de férias* (14th), and *subsídio de Natal* (13th), with *duodécimos* and already-paid toggles.
- **Statutory Notice Periods (Art. 363.º & Art. 400.º CT)**:
  - Employee resignation: **30 days** (≤ 2 years) / **60 days** (> 2 years) + missing notice deduction option (Art. 401.º).
  - Employer dismissal: **15 / 30 / 60 / 75 days** by tenure; fixed-term expiry: **15 days**.
- **Exact Integer Euro Cents & UTC Dates**: Zero floating-point rounding drift and DST-immune tenure math.
- **Print A4 Statement, Copy Summary & CSV Export**: Built-in A4 print stylesheet, clipboard summary, and formula-safe UTF-8 BOM CSV export.
- **100% Local & Offline**: Bilingual `[pt, en]` Beta UI, zero external runtime dependencies, standalone `offline.html` export, and PWA support.

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under `/pt-rescisao-calc/` without URL parameters, fragments, or user input. Local previews, offline launches, and downloaded HTML files skip counting.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and license

Written under the pen name TaiOne. [MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
