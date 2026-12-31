# LAW-SPEC: Portugal 2026 Severance & Notice Period — Rescisão (`pt-rescisao-calc`)

## 1. Metadata & Effective Window
- **App Slug**: `pt-rescisao-calc`
- **Jurisdiction**: Portugal (PT — Autoridade para as Condições do Trabalho / ACT)
- **Statute / Scheme**: Código do Trabalho (Art. 366 Severance — 14 Days Base Pay per Year of Service under Lei n.º 13/2023 Agenda do Trabalho Digno, 20× RMMG Base Cap & 12× Salary / 240× RMMG Total Cap; Art. 363 Employer Notice 15/30/60/75 Days; Art. 400 Employee Notice 30/60 Days)
- **Active Law Window**: `2026-01-01` to `2026-12-31`
- **Review Due (`reviewDue`)**: `2027-01-15`
- **Currency & Rounding**: EUR (€); rounded half-up to 2 decimal places (`r2`).
- **R0 Status**: `R0-VERIFIED`

## 2. Official Primary Sources
| ID | Authority | Document / Page | Official URL |
|---|---|---|---|
| S1 | Diário da República / ACT | Código do Trabalho (Art. 366.º Compensação 14 dias/ano — Lei n.º 13/2023 Agenda do Trabalho Digno; Art. 363.º & Art. 400.º Aviso Prévio) | https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2009-34546475 |
| S2 | ACT (act.gov.pt) | Simulador de Compensação por Cessação de Contrato de Trabalho (2026) | https://portal.act.gov.pt/Pages/SimuladorCompensacaoCessacaoContratoTrabalho.aspx |

## 3. Statutory Parameters, Rules & Exact Formula

### 3.1 Input Fields & Cross-Field Guards
| Field | Type | Range / Enum | Default | Guard / Validation Rule |
|---|---|---|---|---|
| `monthlyBaseEur` | number | `> 0` | `1500` | Monthly base salary + seniority (*retribuição base e diuturnidades*), capped at `20 × RMMG`. |
| `yearsOfService` | number | `>= 0` | `3` | Total service tenure in years (pro-rata for fractions). |

### 3.2 Core Statutory Rules (2026)
1. **Severance (Art. 366, eff. 1 May 2023)**: **`14 days`** of base pay per full year of service (`daily = monthlyBase / 30`), pro-rata for partial years. Total severance capped at `min(12 × monthlyBase, 240 × RMMG)`.
2. **Employer Notice (Art. 363)**: `< 1 yr` = **`15 days`**, `1–<5 yrs` = **`30 days`**, `5–<10 yrs` = **`60 days`**, `>= 10 yrs` = **`75 days`**.
3. **Employee Resignation Notice (Art. 400)**: `<= 2 yrs` = **`30 days`**, `> 2 yrs` = **`60 days`**.

### 3.3 Exact Calculation Algorithm
```text
cappedBase = min(monthlyBaseEur, 20 * rmmg)
rawSeverance = (cappedBase / 30) * 14 * yearsOfService
severanceEur = round2(min(rawSeverance, 12 * cappedBase, 240 * rmmg))
employerNoticeDays = yearsOfService < 1 ? 15 : yearsOfService < 5 ? 30 : yearsOfService < 10 ? 60 : 75
employeeNoticeDays = yearsOfService <= 2 ? 30 : 60
```

## 4. Independent Ground-Truth Spot Checks (5 Cases)
1. **Case 1 (Post-May 2023, €1,500/mo, 3 yrs -> 14 × €50 × 3 = €2,100.00; employer notice 30d)**: `monthlyBaseEur=1500, yearsOfService=3, severanceEur=2100, employerNoticeDays=30` (S1, S2).
2. **Case 2 (Post-May 2023, €3,000/mo, 5 yrs -> 14 × €100 × 5 = €7,000.00; employer notice 60d)**: `monthlyBaseEur=3000, yearsOfService=5, severanceEur=7000, employerNoticeDays=60` (S1, S2).
3. **Case 3 (Pro-rata: €2,400/mo, 2.5 yrs -> 14 × €80 × 2.5 = €2,800.00)**: `monthlyBaseEur=2400, yearsOfService=2.5, severanceEur=2800` (S1).
4. **Case 4 (Employer notice tiers: 0.5 yrs -> 15 days; 10 yrs -> 75 days)**: `years0_5_notice=15, years10_notice=75` (S1).
5. **Case 5 (Employee resignation notice: 1.5 yrs -> 30 days; 4 yrs -> 60 days)**: `empNotice1_5y=30, empNotice4y=60` (S1).

## 5. Uncertainties & Open Questions
- None.

## 6. Change Verification Gate Log
| Date | Verified By | Status | Summary | Sources Checked |
|---|---|---|---|---|
| 2026-12-31 | codex-law-backfill | `verified-enacted-in-force` | Independent R0 audit confirmed 2026 rules (RMMG €920, 14d/yr Art. 366, 20x/12x/240x caps, 15/30/60/75d employer & 30/60d employee notice) and all 5 spot checks match. | S1, S2 |
