'use strict';

// Portugal Código do Trabalho (Lei n.º 7/2009, alterada pela Lei n.º 13/2023 — Agenda do Trabalho Digno)
// Single-engine adapter backed directly by CalculatorKit + CalculatorDescriptor (calc-kit.js + calc-descriptor.js).
// Zero duplicate formula math: all statutory computations execute through the locked BigInt/UTC DAG engine.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ptRescisaoCalc = api;
  if (typeof module === 'undefined') {
    for (const [k, v] of Object.entries(api)) {
      root[k] = v;
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (root) => {
  const CK = (typeof module === 'object' && module.exports)
    ? require('./calc-kit.js')
    : root.CalculatorKit;
  const DESC = (typeof module === 'object' && module.exports)
    ? require('./calc-descriptor.js')
    : root.CalculatorDescriptor;

  if (!CK || !DESC) {
    throw new Error('pt-rescisao-calc: calc-kit.js and calc-descriptor.js must be loaded before calc.js');
  }

  const engine = CK.createCalculatorEngine(DESC);
  const DEFAULT_EVAL_DATE = '2026-06-01';
  const STATE_KEY = 'pt-rescisao-calc.state.v1';
  const LANG_KEY = 'pt-rescisao-calc.language';
  const MAX_SALARY_CENTS = 100_000_000; // €1,000,000.00/month safety cap

  const LAW_META = Object.freeze({
    region: DESC.LAW_META.region,
    taxYear: DESC.LAW_META.taxYear,
    effectiveFrom: DESC.LAW_META.effectiveFrom,
    reviewDue: DESC.LAW_META.reviewDue,
    authority: DESC.LAW_META.authority,
    officialUrl: DESC.LAW_META.officialUrl,
    timeZone: DESC.LAW_META.timeZone || 'Europe/Lisbon'
  });

  const LAW_CONSTANTS = Object.freeze({
    smnByYear: Object.freeze({
      2025: 87000,
      2026: 92000
    }),
    iasByYear: Object.freeze({
      2025: 52250,
      2026: 53713
    }),
    agendaEffectiveIso: '2023-05-01',
    pre2013Iso: '2013-10-01',
    severanceDaysPost2023: 14,
    severanceDaysPre2023: 12,
    fixedTermDaysPost2023: 24,
    fixedTermDaysPre2023: 18,
    vacationDaysPerYear: 22,
    admissionDaysPerMonth: 2,
    admissionMaxDays: 20,
    maxSalarySmnMultiple: 20,
    maxCompSalaryMultiple: 12,
    maxCompSmnMultiple: 240
  });

  function todayISO(now = new Date()) {
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function isLawReviewDue(now = new Date()) {
    return CK.checkLawReviewDue(LAW_META, now).due;
  }

  function parseISODateUTC(iso) {
    const p = CK.parseStrictIsoDate(typeof iso === 'string' ? iso : String(iso ?? ''));
    if (p.status !== 'ok') return null;
    const { year, month, day, dayIndex } = p.value;
    return { y: year, m: month, d: day, ms: dayIndex * 86_400_000, iso: p.value.iso };
  }

  function centsToDescriptorMoney(cents) {
    return CK.formatMinorToDecimalString(BigInt(Math.round(cents)), 2, ',');
  }

  function formatCentsInput(cents) {
    if (!cents) return '0';
    const str = CK.formatMinorToDecimalString(BigInt(Math.round(cents)), 2, ',');
    return str.endsWith(',00') ? str.slice(0, -3) : str;
  }

  function parseEuroCents(raw, fallback = null) {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw) || raw < 0) return fallback;
      const c = Math.round(raw * 100);
      return c <= MAX_SALARY_CENTS ? c : fallback;
    }
    const p = CK.parseStrictInputNumber(raw, {
      digits: 2,
      decimal: ',',
      group: '.',
      allowGrouping: true,
      allowSpaceGrouping: true,
      signed: false,
      min: 0n,
      max: BigInt(MAX_SALARY_CENTS)
    });
    if (p.status !== 'ok') return fallback;
    return CK.toSafeIntegerOrThrow(p.value);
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
      reason: 'dismissal',
      baseSalaryCents: 180000,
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
    if (!input || typeof input !== 'object' || Array.isArray(input)) return def;
    const reason = ['dismissal', 'fixedTerm', 'resignation'].includes(input.reason) ? input.reason : def.reason;
    const smnYear = input.smnYear === 2025 || input.smnYear === '2025' ? 2025 : 2026;
    const startDate = parseISODateUTC(input.startDate) ? String(input.startDate).trim() : def.startDate;
    const endDate = parseISODateUTC(input.endDate) ? String(input.endDate).trim() : def.endDate;
    const baseSalaryCents = Number.isInteger(input.baseSalaryCents) && input.baseSalaryCents >= 0 && input.baseSalaryCents <= MAX_SALARY_CENTS
      ? input.baseSalaryCents
      : def.baseSalaryCents;
    const diuturnidadesCents = Number.isInteger(input.diuturnidadesCents) && input.diuturnidadesCents >= 0 && input.diuturnidadesCents <= MAX_SALARY_CENTS
      ? input.diuturnidadesCents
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

  function stateToRawInputs(st) {
    return {
      reason: st.reason,
      baseSalary: centsToDescriptorMoney(st.baseSalaryCents),
      diuturnidades: centsToDescriptorMoney(st.diuturnidadesCents),
      startDate: st.startDate,
      endDate: st.endDate,
      unusedVacationDays: String(st.unusedVacationDays),
      priorSubsidioPaid: Boolean(st.priorSubsidioPaid),
      currentSubFeriasPaid: Boolean(st.currentSubFeriasPaid),
      duodecimos: Boolean(st.duodecimos),
      noticeShortfallDays: String(st.noticeShortfallDays),
      smnYear: String(st.smnYear)
    };
  }

  function toNum(v) {
    return typeof v === 'bigint' ? CK.toSafeIntegerOrThrow(v) : Number(v);
  }

  function evaluateRescisao(rawInputs = {}, options = {}) {
    const evalDate = options.evaluationDate || DEFAULT_EVAL_DATE;
    const engineRes = engine.evaluate(rawInputs, { evaluationDate: evalDate });

    if (!engineRes.actionsAllowed) {
      return {
        ok: false,
        actionsAllowed: false,
        status: engineRes.status,
        errorField: engineRes.errorField,
        reason: engineRes.reason,
        ruleSetId: engineRes.ruleSetId,
        evaluationDate: engineRes.evaluationDate,
        state: null,
        tenure: { valid: false, totalDays: 0, years: 0, months: 0, days: 0, decimalYears: 0, sameYear: false },
        smnCents: rawInputs.smnYear === '2025' || rawInputs.smnYear === 2025 ? 87000 : 92000,
        monthlyRefCents: 0,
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
        isSplitTenure: false,
        severanceCapped: false,
        noticeAdjustmentCents: 0,
        creditsSubtotalCents: 0,
        totalGrossCents: 0,
        irsExemptMaxCents: 0,
        severanceWithinIrsExempt: true,
        snapshot: null
      };
    }

    const o = engineRes.snapshot.outputs;
    const totalDays = toNum(o.totalDays);
    const years = toNum(o.tenureYears);
    const months = toNum(o.tenureMonths);
    const days = toNum(o.tenureDays);
    const yearSpanDays = toNum(o.yearSpanDays);
    const decimalYearsNum = toNum(o.decimalYearsNum);
    const decimalYears = yearSpanDays > 0 ? decimalYearsNum / yearSpanDays : 0;
    const preDays = toNum(o.preDays);
    const postDays = toNum(o.postDays);
    const sumSplit = Math.max(1, preDays + postDays);

    const sParsed = parseISODateUTC(rawInputs.startDate);
    const eParsed = parseISODateUTC(rawInputs.endDate);
    const baseParsed = parseEuroCents(rawInputs.baseSalary, 0);
    const diutParsed = parseEuroCents(rawInputs.diuturnidades, 0);
    const vacNum = Number(String(rawInputs.unusedVacationDays).trim().replace(',', '.'));

    const normalizedState = {
      schemaVersion: 1,
      reason: String(rawInputs.reason),
      baseSalaryCents: baseParsed,
      diuturnidadesCents: diutParsed,
      startDate: sParsed ? sParsed.iso : String(rawInputs.startDate),
      endDate: eParsed ? eParsed.iso : String(rawInputs.endDate),
      unusedVacationDays: Math.round(vacNum * 100) / 100,
      priorSubsidioPaid: Boolean(rawInputs.priorSubsidioPaid),
      duodecimos: Boolean(rawInputs.duodecimos),
      currentSubFeriasPaid: Boolean(rawInputs.currentSubFeriasPaid),
      noticeShortfallDays: Math.round(Number(rawInputs.noticeShortfallDays)),
      smnYear: Number(rawInputs.smnYear) === 2025 ? 2025 : 2026
    };

    const tenure = {
      valid: true,
      start: sParsed,
      end: eParsed,
      endExclMs: eParsed ? eParsed.ms + 86_400_000 : 0,
      totalDays,
      years,
      months,
      days,
      decimalYears,
      sameYear: Boolean(o.sameYear),
      completeMonthsSameYear: o.sameYear ? years * 12 + months : 0,
      workedDaysInYear: toNum(o.workedDaysInYear),
      cessYearSpanDays: toNum(o.cessYearSpanDays)
    };

    return {
      ok: true,
      actionsAllowed: true,
      status: 'ok',
      errorField: null,
      reason: null,
      ruleSetId: engineRes.ruleSetId,
      evaluationDate: engineRes.evaluationDate,
      state: normalizedState,
      tenure,
      smnCents: toNum(o.smnCents),
      monthlyRefCents: toNum(o.monthlyRefCents),
      statutoryNoticeDays: toNum(o.statutoryNoticeDays),
      dailyVacationCents: toNum(o.dailyVacationCents),
      dailySeveranceCents: toNum(o.dailySeveranceCents),
      unusedPriorVacationCents: toNum(o.unusedPriorVacationCents),
      unusedPriorSubsidioCents: toNum(o.unusedPriorSubsidioCents),
      propVacationDays: toNum(o.propVacationDaysHund) / 100,
      propVacationCents: toNum(o.propVacationCents),
      propSubFeriasCents: toNum(o.propSubFeriasCents),
      propSubNatalCents: toNum(o.propSubNatalCents),
      severanceCents: toNum(o.severanceCents),
      severanceDaysPerYear: toNum(o.severanceDaysPerYear),
      preAgendaYears: preDays > 0 ? decimalYears * (preDays / sumSplit) : 0,
      postAgendaYears: postDays > 0 ? decimalYears * (postDays / sumSplit) : 0,
      preDays,
      postDays,
      pre2013Flag: Boolean(o.pre2013Flag),
      isSplitTenure: Boolean(o.isSplitTenure),
      severanceCapped: Boolean(o.severanceCapped),
      noticeAdjustmentCents: toNum(o.noticeAdjustmentCents),
      creditsSubtotalCents: toNum(o.creditsSubtotalCents),
      totalGrossCents: toNum(o.totalGrossCents),
      irsExemptMaxCents: toNum(o.irsExemptMaxCents),
      severanceWithinIrsExempt: Boolean(o.severanceWithinIrsExempt),
      snapshot: engineRes.snapshot
    };
  }

  function computeTenureUTC(startIso, endIso) {
    const res = evaluateRescisao({
      ...stateToRawInputs(defaultState()),
      startDate: startIso,
      endDate: endIso
    });
    return res.tenure;
  }

  function getStatutoryNoticeDays(reason, tenure) {
    if (!tenure || !tenure.valid) return 0;
    if (tenure.start?.iso && tenure.end?.iso) {
      const res = evaluateRescisao({
        ...stateToRawInputs(defaultState()),
        reason,
        startDate: tenure.start.iso,
        endDate: tenure.end.iso
      });
      return res.ok ? res.statutoryNoticeDays : 0;
    }
    if (reason === 'resignation') return tenure.decimalYears > 2 ? 60 : 30;
    if (reason === 'fixedTerm') return 15;
    if (tenure.years < 1) return 15;
    if (tenure.years < 5) return 30;
    if (tenure.years < 10) return 60;
    return 75;
  }

  function calculateRescisao(rawState) {
    const st = normalizeState(rawState);
    const res = evaluateRescisao(stateToRawInputs(st));
    return { ...res, state: st };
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
    const formatted = CK.formatCsvCell({ kind: 'text', value: String(val ?? '') });
    if (formatted.startsWith('"') && formatted.endsWith('"')) return formatted;
    return `"${formatted.replaceAll('"', '""')}"`;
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

  return {
    ENGINE_VERSION: CK.ENGINE_VERSION,
    LAW_META,
    LAW_CONSTANTS,
    STORAGE_KEYS: Object.freeze({ stateV1: STATE_KEY, lang: LANG_KEY }),
    DEFAULT_EVAL_DATE,
    todayISO,
    isLawReviewDue,
    parseISODateUTC,
    parseEuroCents,
    formatCentsInput,
    stateToRawInputs,
    defaultState,
    normalizeState,
    computeTenureUTC,
    getStatutoryNoticeDays,
    evaluateRescisao,
    calculateRescisao,
    formatEuro,
    sanitizeCsvCell,
    buildCsvReport
  };
});
