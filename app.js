'use strict';

const el = id => document.getElementById(id);
const STATE_KEY = 'pt-rescisao-calc.state.v1';
const LANG_KEY = 'pt-rescisao-calc.language';

const language = el('language');
const dialog = document.querySelector('dialog');
const toast = el('toast');
const toastText = el('toastText');
const toastUndo = el('toastUndo');

let state = loadState();
let undoSnapshot = null;
let toastTimer = 0;
let activeTab = 'calc';
let lastResult = null;
let editingActive = false;

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaultState();
    return normalizeState(parsed);
  } catch {
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function isSafeToReload() {
  return !editingActive;
}

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

el('version').textContent = RELEASE;
language.add(new Option('', 'auto'));
for (const [code, t] of Object.entries(messages)) {
  language.add(new Option(t.name, code));
}

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function showToast(message, canUndo = false) {
  if (!toast || !toastText) return;
  clearTimeout(toastTimer);
  toastText.textContent = String(message ?? '');
  if (toastUndo) toastUndo.hidden = !canUndo;
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (toastUndo) toastUndo.hidden = true;
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, canUndo ? 4000 : 1800);
}

function setTab(next) {
  activeTab = next === 'breakdown' ? 'breakdown' : 'calc';
  const isCalc = activeTab === 'calc';
  el('tabCalc').setAttribute('aria-selected', String(isCalc));
  el('tabBreakdown').setAttribute('aria-selected', String(!isCalc));
  el('panelCalc').classList.toggle('is-active', isCalc);
  el('panelBreakdown').classList.toggle('is-active', !isCalc);
}

function formatCentsInput(cents) {
  if (!cents) return '0';
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

function syncInputsFromState() {
  el('baseSalary').value = formatCentsInput(state.baseSalaryCents);
  el('diuturnidades').value = formatCentsInput(state.diuturnidadesCents);
  el('startDate').value = state.startDate;
  el('endDate').value = state.endDate;
  el('unusedVacationDays').value = String(state.unusedVacationDays);
  el('noticeShortfallDays').value = String(state.noticeShortfallDays);
  el('smnYear').value = String(state.smnYear);
  el('priorSubsidioPaid').checked = state.priorSubsidioPaid;
  el('currentSubFeriasPaid').checked = state.currentSubFeriasPaid;
  el('duodecimos').checked = state.duodecimos;

  for (const btn of document.querySelectorAll('[data-reason]')) {
    const active = btn.dataset.reason === state.reason;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function reasonLabel(reason, t) {
  if (reason === 'fixedTerm') return t.reasonFixedTerm;
  if (reason === 'resignation') return t.reasonResignation;
  return t.reasonDismissal;
}

function render() {
  const code = currentLang();
  const t = messages[code];
  const res = calculateRescisao(state);
  lastResult = res;

  // Cross-year reviewDue yellow banner (keeps calculator fully open, R130)
  el('lawReviewBanner').hidden = !isLawReviewDue();

  // Tenure badge
  const ten = res.tenure;
  el('invalidDatesWarn').hidden = ten.valid;
  if (ten.valid) {
    el('tenurePill').textContent = `${t.tenurePrefix}: ${ten.years}${t.yearsShort} ${ten.months}${t.monthsShort} ${ten.days}${t.daysShort} (${ten.totalDays} ${t.daysUnit})`;
  } else {
    el('tenurePill').textContent = `${t.tenurePrefix}: —`;
  }

  // Notice hint inside advanced options
  el('noticeShortfallHint').textContent = state.reason === 'resignation'
    ? t.noticeShortfallHintResign
    : t.noticeShortfallHintDismiss;

  // Hero & mobile live bar
  const totalStr = formatEuro(res.totalGrossCents, code);
  const sevStr = formatEuro(res.severanceCents, code);
  const credStr = formatEuro(res.creditsSubtotalCents, code);
  const noticeStr = `${res.statutoryNoticeDays} ${t.daysUnit}`;

  el('totalOutput').textContent = totalStr;
  el('kpiSeverance').textContent = sevStr;
  el('kpiCredits').textContent = credStr;
  el('kpiNotice').textContent = noticeStr;
  el('noticeBadge').textContent = `${t.summaryNotice}: ${noticeStr}`;

  el('mobileTotalVal').textContent = totalStr;
  el('mobileSevVal').textContent = `${t.summarySeverance}: ${sevStr}`;

  // Print metadata
  el('docReasonVal').textContent = reasonLabel(state.reason, t);
  el('docTenureVal').textContent = ten.valid
    ? `${ten.years}${t.yearsShort} ${ten.months}${t.monthsShort} ${ten.days}${t.daysShort}`
    : '—';
  el('docRefWageVal').textContent = formatEuro(res.monthlyRefCents, code);
  el('docNoticeVal').textContent = noticeStr;

  // Breakdown table rows
  const rows = [
    { label: t.rowUnusedVac, art: 'Art. 245.º n.º 1 a)', cents: res.unusedPriorVacationCents },
    { label: t.rowUnusedSub, art: 'Art. 245.º n.º 1 a)', cents: res.unusedPriorSubsidioCents },
    { label: `${t.rowPropVac} (${res.propVacationDays} ${t.daysUnit})`, art: 'Art. 245.º n.º 1 b)', cents: res.propVacationCents },
    { label: t.rowPropSubFerias, art: 'Art. 245.º n.º 1 b)', cents: res.propSubFeriasCents },
    { label: t.rowPropSubNatal, art: 'Art. 263.º n.º 2 b)', cents: res.propSubNatalCents },
    {
      label: t.rowSeverance,
      art: state.reason === 'fixedTerm' ? 'Art. 344.º n.º 2' : 'Art. 366.º CT',
      cents: res.severanceCents
    },
    {
      label: t.rowNoticeAdj,
      art: state.reason === 'resignation' ? 'Art. 401.º CT' : 'Art. 363.º CT',
      cents: res.noticeAdjustmentCents
    }
  ];

  const tbody = el('breakdownBody');
  tbody.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    if (row.cents === 0) tr.classList.add('is-zero');
    if (row.cents < 0) tr.classList.add('is-negative');

    const tdLabel = document.createElement('td');
    tdLabel.textContent = row.label;
    const tdArt = document.createElement('td');
    tdArt.className = 'art-col';
    tdArt.dir = 'ltr';
    tdArt.textContent = row.art;
    const tdVal = document.createElement('td');
    tdVal.className = 'num';
    tdVal.dir = 'ltr';
    tdVal.textContent = formatEuro(row.cents, code);

    tr.append(tdLabel, tdArt, tdVal);
    tbody.append(tr);
  }

  const totalRow = document.createElement('tr');
  totalRow.className = 'is-total';
  const tdTotLabel = document.createElement('td');
  tdTotLabel.colSpan = 2;
  tdTotLabel.textContent = t.rowTotal;
  const tdTotVal = document.createElement('td');
  tdTotVal.className = 'num';
  tdTotVal.dir = 'ltr';
  tdTotVal.textContent = totalStr;
  totalRow.append(tdTotLabel, tdTotVal);
  tbody.append(totalRow);

  // Contextual legal notes
  el('splitNote').hidden = !(res.preAgendaYears > 0 && res.postAgendaYears > 0 && res.severanceCents > 0);
  el('pre2013Note').hidden = !(res.pre2013Flag && res.severanceCents > 0);
  el('cappedNote').hidden = !res.severanceCapped;
}

function translate() {
  const code = currentLang();
  const t = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = 'ltr';
  document.title = t.appTitle;

  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) {
    const node = el(id);
    if (node) node.setAttribute('aria-label', t[id]);
  }
  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (Object.hasOwn(t, key)) node.textContent = t[key];
  }
  const moreApps = el('moreApps');
  if (moreApps && t.moreAppsAria) moreApps.setAttribute('aria-label', t.moreAppsAria);
  const fb = el('feedback');
  if (fb) {
    fb.setAttribute('href', `https://peterkuo.github.io/webApps/feedback/?app=pt-rescisao-calc&lang=${encodeURIComponent(code)}`);
  }
  render();
}

function updateState(patch) {
  editingActive = true;
  state = normalizeState({ ...state, ...patch });
  saveState();
  render();
}

// Event bindings
el('tabCalc').onclick = () => setTab('calc');
el('tabBreakdown').onclick = () => setTab('breakdown');
el('mobileLiveBar').onclick = () => setTab('breakdown');

for (const btn of document.querySelectorAll('[data-reason]')) {
  btn.onclick = () => {
    updateState({ reason: btn.dataset.reason });
    syncInputsFromState();
  };
}

el('baseSalary').oninput = e => {
  updateState({ baseSalaryCents: parseEuroCents(e.target.value, 0) });
};
el('diuturnidades').oninput = e => {
  updateState({ diuturnidadesCents: parseEuroCents(e.target.value, 0) });
};
el('startDate').oninput = e => {
  if (parseISODateUTC(e.target.value)) updateState({ startDate: e.target.value });
};
el('endDate').oninput = e => {
  if (parseISODateUTC(e.target.value)) updateState({ endDate: e.target.value });
};
el('unusedVacationDays').oninput = e => {
  updateState({ unusedVacationDays: e.target.value });
};
el('noticeShortfallDays').oninput = e => {
  updateState({ noticeShortfallDays: e.target.value });
};
el('smnYear').onchange = e => {
  updateState({ smnYear: Number(e.target.value) });
};
el('priorSubsidioPaid').onchange = e => {
  updateState({ priorSubsidioPaid: e.target.checked });
};
el('currentSubFeriasPaid').onchange = e => {
  updateState({ currentSubFeriasPaid: e.target.checked });
};
el('duodecimos').onchange = e => {
  updateState({ duodecimos: e.target.checked });
};

el('loadSampleBtn').onclick = () => {
  undoSnapshot = { ...state };
  state = defaultState();
  saveState();
  syncInputsFromState();
  render();
  showToast(messages[currentLang()].sampleLoadedToast, true);
};

el('clearBtn').onclick = () => {
  undoSnapshot = { ...state };
  state = normalizeState({
    ...defaultState(),
    baseSalaryCents: 0,
    diuturnidadesCents: 0,
    unusedVacationDays: 0,
    noticeShortfallDays: 0
  });
  saveState();
  syncInputsFromState();
  render();
  showToast(messages[currentLang()].clearedToast, true);
};

el('toastUndo').onclick = () => {
  if (!undoSnapshot) return;
  state = normalizeState(undoSnapshot);
  undoSnapshot = null;
  saveState();
  syncInputsFromState();
  render();
  toast.classList.remove('show');
  if (toastUndo) toastUndo.hidden = true;
  if (typeof toast.hidePopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
  }
};

el('printBtn').onclick = () => {
  if (typeof window.print === 'function') window.print();
};

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

el('copyBtn').onclick = async () => {
  const code = currentLang();
  const t = messages[code];
  const res = lastResult || calculateRescisao(state);
  const lines = [
    `${t.docHeading} (${t.docSubheading})`,
    `${t.docReason}: ${reasonLabel(state.reason, t)}`,
    `${t.docTenure}: ${res.tenure.years}${t.yearsShort} ${res.tenure.months}${t.monthsShort} ${res.tenure.days}${t.daysShort}`,
    `${t.rowUnusedVac}: ${formatEuro(res.unusedPriorVacationCents, code)}`,
    `${t.rowUnusedSub}: ${formatEuro(res.unusedPriorSubsidioCents, code)}`,
    `${t.rowPropVac}: ${formatEuro(res.propVacationCents, code)}`,
    `${t.rowPropSubFerias}: ${formatEuro(res.propSubFeriasCents, code)}`,
    `${t.rowPropSubNatal}: ${formatEuro(res.propSubNatalCents, code)}`,
    `${t.rowSeverance}: ${formatEuro(res.severanceCents, code)}`,
    `${t.rowNoticeAdj}: ${formatEuro(res.noticeAdjustmentCents, code)}`,
    `${t.rowTotal}: ${formatEuro(res.totalGrossCents, code)}`,
    t.disclaimer
  ];
  const ok = await copyText(lines.join('\n'));
  showToast(ok ? t.copiedToast : t.shareFailed);
};

el('csvBtn').onclick = () => {
  const code = currentLang();
  const t = messages[code];
  const res = lastResult || calculateRescisao(state);
  const csv = buildCsvReport(res, t);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', `pt-rescisao-${state.endDate}.csv`);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t.csvExportedToast);
};

// Help dialog & language & share
el('help').onclick = () => dialog.showModal();
el('close').onclick = () => dialog.close();
dialog.addEventListener('click', e => {
  if (e.target === dialog) dialog.close();
});

language.onchange = () => {
  choice = language.value === 'auto' ? undefined : language.value;
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  translate();
};

el('shareBtn').onclick = async () => {
  const t = messages[currentLang()];
  const cleanUrl = location.origin === 'null' || location.protocol === 'file:'
    ? 'https://peterkuo.github.io/pt-rescisao-calc/'
    : `${location.origin}${location.pathname}?lang=${encodeURIComponent(currentLang())}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: t.appTitle, url: cleanUrl });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  const ok = await copyText(cleanUrl);
  showToast(ok ? t.shareCopied : t.shareFailed);
};

window.addEventListener('languagechange', () => {
  if (!choice) translate();
});

syncInputsFromState();
translate();
