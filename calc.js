'use strict';

// Portugal Código do Trabalho (Lei n.º 7/2009, alterada pela Lei n.º 13/2023 — Agenda do Trabalho Digno)
// Pure calculation engine in integer Euro cents & Date.UTC() to avoid floating-point and DST drift.

const LAW_META = Object.freeze({
  region: 'PT',
  taxYear: '2025-2026',
  effectiveFrom: '2023-05-01',
  reviewDue: '2027-01-01',
  authority: 'ACT · Código do Trabalho (Lei n.º 7/2009, alt. Lei n.º 13/2023)',
  officialUrl: 'https://portal.act.gov.pt/'
});

const LAW_CONSTANTS = Object.freeze({
  smnByYear: Object.freeze({
    2025: 87000, // €870.00 (RMMG Continente 2025)
    2026: 92000  // €920.00 (RMMG Continente 2026)
  }),
  iasByYear: Object.freeze({
    2025: 52250, // €522.50 (Portaria n.º 6-B/2025/1)
    2026: 53713  // €537.13 (Portaria n.º 480-A/2025/1)
  }),
  agendaEffectiveIso: '2023-05-01',
  pre2013Iso: '2013-10-01',
  severanceDaysPost2023: 14, // Art. 366.º CT (post-Agenda do Trabalho Digno)
  severanceDaysPre2023: 12,  // Art. 366.º CT (2013-10-01 to 2023-04-30)
  fixedTermDaysPost2023: 24, // Art. 344.º n.º 2 CT (caducidade contrato a termo)
  fixedTermDaysPre2023: 18,  // Art. 344.º CT (prior regime)
  vacationDaysPerYear: 22,
  admissionDaysPerMonth: 2,
  admissionMaxDays: 20,
  maxSalarySmnMultiple: 20,  // Cap 20x RMMG
  maxCompSalaryMultiple: 12, // Cap 12x base + diuturnidades
  maxCompSmnMultiple: 240    // Cap 240x RMMG
});

const DAY_MS = 86_400_000;
const MAX_SALARY_CENTS = 100_000_000; // €1,000,000/month safety cap

function todayISO(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isLawReviewDue(now = new Date()) {
  return todayISO(now) > LAW_META.reviewDue;
}

function parseISODateUTC(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return { y, m: mo, d, ms };
}

function clampedDateUTC(year, month1, day) {
  const maxDay = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  return Date.UTC(year, month1 - 1, Math.min(day, maxDay));
}

function parseEuroCents(raw, fallback = 0) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return fallback;
    return Math.min(MAX_SALARY_CENTS, Math.round(raw * 100));
  }
  const cleaned = String(raw ?? '').replace(/[€\s]/g, '').trim();
  if (!cleaned) return fallback;
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let normalized = cleaned;
  if (lastComma > lastDot) {
    normalized = cleaned.replaceAll('.', '').replace(',', '.');
  } else if (lastDot > lastComma) {
    normalized = cleaned.replaceAll(',', '');
  } else {
    normalized = cleaned.replace(',', '.');
  }
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val) || val < 0) return fallback;
  return Math.min(MAX_SALARY_CENTS, Math.round(val * 100));
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(val, min, max, fallback) {
  const cleaned = typeof val === 'string' ? val.trim().replace(',', '.') : val;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function defaultState() {
  return {
    schemaVersion: 1,
    reason: 'dismissal', // 'dismissal' | 'fixedTerm' | 'resignation'
    baseSalaryCents: 180000, // €1,800.00
    diuturnidadesCents: 0,
    startDate: '2023-06-01',
    endDate: '2026-06-30',
    unusedVacationDays: 5,
    priorSubsidioPaid: true,
    duodecimos: false,
    currentSubFeriasPaid: false,
    noticeShortfallDays: 0,
    smnYear: 2026
  };
}

function normalizeState(input = {}) {
  const def = defaultState();
  const reason = ['dismissal', 'fixedTerm', 'resignation'].includes(input.reason) ? input.reason : def.reason;
  const smnYear = input.smnYear === 2025 ? 2025 : 2026;
  const startDate = parseISODateUTC(input.startDate) ? String(input.startDate) : def.startDate;
  const endDate = parseISODateUTC(input.endDate) ? String(input.endDate) : def.endDate;
  const baseSalaryCents = Number.isInteger(input.baseSalaryCents)
    ? Math.min(MAX_SALARY_CENTS, Math.max(0, input.baseSalaryCents))
    : def.baseSalaryCents;
  const diuturnidadesCents = Number.isInteger(input.diuturnidadesCents)
    ? Math.min(MAX_SALARY_CENTS, Math.max(0, input.diuturnidadesCents))
    : def.diuturnidadesCents;

  return {
    schemaVersion: 1,
    reason,
    baseSalaryCents,
    diuturnidadesCents,
    startDate,
    endDate,
    unusedVacationDays: clampFloat(input.unusedVacationDays, 0, 60, def.unusedVacationDays),
    priorSubsidioPaid: typeof input.priorSubsidioPaid === 'boolean' ? input.priorSubsidioPaid : def.priorSubsidioPaid,
    duodecimos: Boolean(input.duodecimos),
    currentSubFeriasPaid: Boolean(input.currentSubFeriasPaid),
    noticeShortfallDays: clampInt(input.noticeShortfallDays, 0, 90, def.noticeShortfallDays),
    smnYear
  };
}

function computeTenureUTC(startIso, endIso) {
  const s = parseISODateUTC(startIso);
  const e = parseISODateUTC(endIso);
  if (!s || !e || e.ms < s.ms) {
    return { valid: false, totalDays: 0, years: 0, months: 0, days: 0, decimalYears: 0, sameYear: false };
  }
  const endExclMs = e.ms + DAY_MS;
  const totalDays = Math.round((endExclMs - s.ms) / DAY_MS);

  let years = new Date(endExclMs).getUTCFullYear() - s.y;
  while (years > 0 && clampedDateUTC(s.y + years, s.m, s.d) > endExclMs) {
    years--;
  }
  const afterYearsMs = clampedDateUTC(s.y + years, s.m, s.d);
  let months = 0;
  while (months < 12) {
    const totalM = (s.m - 1) + months + 1;
    const targetY = s.y + years + Math.floor(totalM / 12);
    const targetM = (totalM % 12) + 1;
    if (clampedDateUTC(targetY, targetM, s.d) <= endExclMs) {
      months++;
    } else {
      break;
    }
  }
  const totalMFinal = (s.m - 1) + months;
  const afterMonthsMs = clampedDateUTC(s.y + years + Math.floor(totalMFinal / 12), (totalMFinal % 12) + 1, s.d);
  const days = Math.max(0, Math.round((endExclMs - afterMonthsMs) / DAY_MS));

  const nextAnnivMs = clampedDateUTC(s.y + years + 1, s.m, s.d);
  const yearSpanDays = Math.max(365, Math.round((nextAnnivMs - afterYearsMs) / DAY_MS));
  const remAfterYearsDays = Math.max(0, Math.round((endExclMs - afterYearsMs) / DAY_MS));
  const decimalYears = years + (remAfterYearsDays / yearSpanDays);

  // Months worked in the cessation calendar year
  const cessYearStartMs = Math.max(s.ms, Date.UTC(e.y, 0, 1));
  const cessYearSpanDays = Math.round((Date.UTC(e.y + 1, 0, 1) - Date.UTC(e.y, 0, 1)) / DAY_MS);
  const workedDaysInYear = Math.round((endExclMs - cessYearStartMs) / DAY_MS);

  return {
    valid: true,
    start: s,
    end: e,
    endExclMs,
    totalDays,
    years,
    months,
    days,
    decimalYears,
    sameYear: s.y === e.y,
    completeMonthsSameYear: s.y === e.y ? years * 12 + months : 0,
    workedDaysInYear,
    cessYearSpanDays
  };
}

function getStatutoryNoticeDays(reason, tenure) {
  if (!tenure.valid) return 0;
  if (reason === 'resignation') {
    // Art. 400.º CT: 30 days up to 2 years; 60 days over 2 years
    return tenure.decimalYears > 2 ? 60 : 30;
  }
  if (reason === 'fixedTerm') {
    // Art. 344.º n.º 1 CT: 15 days employer notice
    return 15;
  }
  // Art. 363.º / 371.º CT: 15 (<1y), 30 (1-<5y), 60 (5-<10y), 75 (>=10y)
  if (tenure.years < 1) return 15;
  if (tenure.years < 5) return 30;
  if (tenure.years < 10) return 60;
  return 75;
}

function calculateRescisao(rawState) {
  const st = normalizeState(rawState);
  const tenure = computeTenureUTC(st.startDate, st.endDate);
  const smnCents = LAW_CONSTANTS.smnByYear[st.smnYear] || LAW_CONSTANTS.smnByYear[2026];
  const monthlyRefCents = st.baseSalaryCents + st.diuturnidadesCents;
  const statutoryNoticeDays = getStatutoryNoticeDays(st.reason, tenure);

  if (!tenure.valid) {
    return {
      state: st,
      tenure,
      smnCents,
      monthlyRefCents,
      statutoryNoticeDays: 0,
      dailyVacationCents: 0,
      dailySeveranceCents: 0,
      unusedPriorVacationCents: 0,
      unusedPriorSubsidioCents: 0,
      propVacationDays: 0,
      propVacationCents: 0,
      propSubFeriasCents: 0,
      propSubNatalCents: 0,
      severanceCents: 0,
      severanceDaysPerYear: 0,
      preAgendaYears: 0,
      postAgendaYears: 0,
      pre2013Flag: false,
      severanceCapped: false,
      noticeAdjustmentCents: 0,
      creditsSubtotalCents: 0,
      totalGrossCents: 0,
      irsExemptMaxCents: 0,
      severanceWithinIrsExempt: true
    };
  }

  // Daily value for vacation (Retribuição mensal / 22)
  const dailyVacationCents = Math.round(monthlyRefCents / LAW_CONSTANTS.vacationDaysPerYear);

  // 1. Unused prior-year vacation (Férias vencidas não gozadas, Art. 245.º n.º 1 a)
  const effectiveUnusedDays = tenure.sameYear ? 0 : st.unusedVacationDays;
  const unusedPriorVacationCents = Math.round((monthlyRefCents * effectiveUnusedDays) / LAW_CONSTANTS.vacationDaysPerYear);
  const unusedPriorSubsidioCents = (!tenure.sameYear && effectiveUnusedDays > 0 && !st.priorSubsidioPaid)
    ? unusedPriorVacationCents
    : 0;

  // 2. Proportional vacation & subsídio de férias in cessation year (Art. 245.º n.º 1 b / Art. 239.º)
  let propVacationDays = 0;
  let propVacationCents = 0;
  if (tenure.sameYear) {
    propVacationDays = Math.min(
      LAW_CONSTANTS.admissionMaxDays,
      tenure.completeMonthsSameYear * LAW_CONSTANTS.admissionDaysPerMonth
    );
    propVacationCents = Math.round((monthlyRefCents * propVacationDays) / LAW_CONSTANTS.vacationDaysPerYear);
  } else {
    propVacationDays = Math.round(
      ((LAW_CONSTANTS.vacationDaysPerYear * tenure.workedDaysInYear) / tenure.cessYearSpanDays) * 100
    ) / 100;
    propVacationCents = Math.round((monthlyRefCents * tenure.workedDaysInYear) / tenure.cessYearSpanDays);
  }

  const propSubFeriasCents = (st.duodecimos || st.currentSubFeriasPaid) ? 0 : propVacationCents;

  // 3. Proportional 13th month / Subsídio de Natal (Art. 263.º n.º 2 b)
  const propSubNatalCents = st.duodecimos
    ? 0
    : Math.round((monthlyRefCents * tenure.workedDaysInYear) / tenure.cessYearSpanDays);

  // 4. Statutory severance (Art. 366.º or Art. 344.º n.º 2)
  const agendaMs = Date.UTC(2023, 4, 1);
  const pre2013Ms = Date.UTC(2013, 9, 1);
  const pre2013Flag = tenure.start.ms < pre2013Ms;

  let preAgendaYears = 0;
  let postAgendaYears = 0;
  if (tenure.endExclMs <= agendaMs) {
    preAgendaYears = tenure.decimalYears;
  } else if (tenure.start.ms >= agendaMs) {
    postAgendaYears = tenure.decimalYears;
  } else {
    const preDays = Math.max(0, Math.round((agendaMs - tenure.start.ms) / DAY_MS));
    const postDays = Math.max(0, Math.round((tenure.endExclMs - agendaMs) / DAY_MS));
    const sumDays = Math.max(1, preDays + postDays);
    preAgendaYears = tenure.decimalYears * (preDays / sumDays);
    postAgendaYears = tenure.decimalYears * (postDays / sumDays);
  }

  const cappedMonthlyRefCents = Math.min(monthlyRefCents, LAW_CONSTANTS.maxSalarySmnMultiple * smnCents);
  const dailySeveranceCents = Math.round(cappedMonthlyRefCents / 30);

  let severanceCents = 0;
  let severanceDaysPerYear = 0;
  let severanceCapped = false;

  if (st.reason === 'dismissal' || st.reason === 'fixedTerm') {
    const preRate = st.reason === 'fixedTerm' ? LAW_CONSTANTS.fixedTermDaysPre2023 : LAW_CONSTANTS.severanceDaysPre2023;
    const postRate = st.reason === 'fixedTerm' ? LAW_CONSTANTS.fixedTermDaysPost2023 : LAW_CONSTANTS.severanceDaysPost2023;
    severanceDaysPerYear = postAgendaYears > 0 ? postRate : preRate;

    const rawSeveranceCents = Math.round(
      (cappedMonthlyRefCents / 30) * (preAgendaYears * preRate + postAgendaYears * postRate)
    );
    const maxGlobalCapCents = Math.min(
      LAW_CONSTANTS.maxCompSalaryMultiple * monthlyRefCents,
      LAW_CONSTANTS.maxCompSmnMultiple * smnCents
    );
    severanceCapped = rawSeveranceCents > maxGlobalCapCents || monthlyRefCents > LAW_CONSTANTS.maxSalarySmnMultiple * smnCents;
    severanceCents = Math.min(rawSeveranceCents, maxGlobalCapCents);
  }

  // 5. Missing notice indemnity / deduction (Art. 363.º / Art. 401.º)
  let noticeAdjustmentCents = 0;
  if (st.noticeShortfallDays > 0) {
    const delta = Math.round((monthlyRefCents / 30) * st.noticeShortfallDays);
    noticeAdjustmentCents = st.reason === 'resignation' ? -delta : delta;
  }

  const creditsSubtotalCents =
    unusedPriorVacationCents +
    unusedPriorSubsidioCents +
    propVacationCents +
    propSubFeriasCents +
    propSubNatalCents;

  const totalGrossCents = Math.max(0, creditsSubtotalCents + severanceCents + noticeAdjustmentCents);

  // IRS & TSU exemption reference: Art. 2.º n.º 4 CIRS (1x monthly avg remuneration x years of service)
  const irsExemptMaxCents = Math.round(monthlyRefCents * tenure.decimalYears);

  return {
    state: st,
    tenure,
    smnCents,
    monthlyRefCents,
    statutoryNoticeDays,
    dailyVacationCents,
    dailySeveranceCents,
    unusedPriorVacationCents,
    unusedPriorSubsidioCents,
    propVacationDays,
    propVacationCents,
    propSubFeriasCents,
    propSubNatalCents,
    severanceCents,
    severanceDaysPerYear,
    preAgendaYears,
    postAgendaYears,
    pre2013Flag,
    severanceCapped,
    noticeAdjustmentCents,
    creditsSubtotalCents,
    totalGrossCents,
    irsExemptMaxCents,
    severanceWithinIrsExempt: severanceCents <= irsExemptMaxCents
  };
}

function formatEuro(cents, lang = 'pt') {
  const num = Math.round(cents) / 100;
  const locale = lang === 'pt' ? 'pt-PT' : 'en-IE';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  } catch {
    return num.toFixed(2) + ' €';
  }
}

function sanitizeCsvCell(val) {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

function buildCsvReport(res, labels) {
  const rows = [
    [labels.colItem, labels.colArticle, labels.colAmount],
    [labels.rowUnusedVac, 'Art. 245.º n.º 1 a) CT', (res.unusedPriorVacationCents / 100).toFixed(2)],
    [labels.rowUnusedSub, 'Art. 245.º n.º 1 a) CT', (res.unusedPriorSubsidioCents / 100).toFixed(2)],
    [labels.rowPropVac, 'Art. 245.º n.º 1 b) CT', (res.propVacationCents / 100).toFixed(2)],
    [labels.rowPropSubFerias, 'Art. 245.º n.º 1 b) CT', (res.propSubFeriasCents / 100).toFixed(2)],
    [labels.rowPropSubNatal, 'Art. 263.º n.º 2 b) CT', (res.propSubNatalCents / 100).toFixed(2)],
    [labels.rowSeverance, res.state.reason === 'fixedTerm' ? 'Art. 344.º n.º 2 CT' : 'Art. 366.º CT', (res.severanceCents / 100).toFixed(2)],
    [labels.rowNoticeAdj, res.state.reason === 'resignation' ? 'Art. 401.º CT' : 'Art. 363.º CT', (res.noticeAdjustmentCents / 100).toFixed(2)],
    [labels.rowTotal, 'Total Bruto', (res.totalGrossCents / 100).toFixed(2)]
  ];
  return '\uFEFF' + rows.map(r => r.map(sanitizeCsvCell).join(',')).join('\r\n') + '\r\n';
}

if (typeof module !== 'undefined') {
  module.exports = {
    LAW_META,
    LAW_CONSTANTS,
    todayISO,
    isLawReviewDue,
    parseISODateUTC,
    parseEuroCents,
    defaultState,
    normalizeState,
    computeTenureUTC,
    getStatutoryNoticeDays,
    calculateRescisao,
    formatEuro,
    sanitizeCsvCell,
    buildCsvReport
  };
}
