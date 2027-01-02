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
let rawDraft = stateToRawInputs(state);
let undoSnapshot = null;
let toastTimer = 0;
let activeTab = 'calc';
let lastResult = null;
let editingActive = false;

const FIELD_INPUT_IDS = ['baseSalary', 'diuturnidades', 'startDate', 'endDate', 'unusedVacationDays', 'noticeShortfallDays'];

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaultState();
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

function syncReasonButtons() {
  for (const btn of document.querySelectorAll('[data-reason]')) {
    const active = btn.dataset.reason === rawDraft.reason;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function reasonLabel(reason, t) {
  if (reason === 'fixedTerm') return t.reasonFixedTerm;
  if (reason === 'resignation') return t.reasonResignation;
  return t.reasonDismissal;
}

function regimeBadgeLabel(res, t) {
  if (rawDraft.reason === 'resignation') return t.regimeResignation;
  if (rawDraft.reason === 'fixedTerm') return t.regimeFixedTerm;
  if (res.isSplitTenure) return t.regimeSplit;
  return t.regimeDismissal;
}

function errorMessageForField(fieldId, t) {
  if (fieldId === 'startDate' || fieldId === 'endDate') return t.invalidDatesMsg;
  if (fieldId === 'unusedVacationDays') return t.invalidDaysMsg;
  if (fieldId === 'noticeShortfallDays') return t.invalidNoticeDaysMsg;
  return t.invalidAmountMsg;
}

function clearFieldErrors() {
  for (const id of FIELD_INPUT_IDS) {
    const input = el(id);
    if (!input) continue;
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-errormessage');
    const errEl = el(id + 'Error');
    if (errEl) errEl.remove();
  }
}

function showFieldError(fieldId, message) {
  clearFieldErrors();
  if (!fieldId || fieldId === 'startDate' || fieldId === 'endDate') {
    const target = el(fieldId === 'startDate' ? 'startDate' : 'endDate');
    if (target) {
      target.setAttribute('aria-invalid', 'true');
      target.setAttribute('aria-errormessage', 'invalidDatesWarn');
    }
    return;
  }
  const input = el(fieldId);
  if (!input) return;
  const errId = fieldId + 'Error';
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-errormessage', errId);
  const small = document.createElement('small');
  small.id = errId;
  small.className = 'field-err';
  small.setAttribute('role', 'alert');
  small.textContent = message;
  input.insertAdjacentElement('afterend', small);
}

function setExportActionsEnabled(enabled) {
  for (const id of ['printBtn', 'copyBtn', 'csvBtn']) {
    const btn = el(id);
    if (btn) btn.disabled = !enabled;
  }
}

function render() {
  const code = currentLang();
  const t = messages[code];
  const res = evaluateRescisao(rawDraft);
  lastResult = res;

  // Cross-year reviewDue yellow banner (keeps calculator fully open, R130)
  el('lawReviewBanner').hidden = !isLawReviewDue();

  // Notice hint inside advanced options
  el('noticeShortfallHint').textContent = rawDraft.reason === 'resignation'
    ? t.noticeShortfallHintResign
    : t.noticeShortfallHintDismiss;

  const isDateErr = !res.ok && (res.errorField === 'startDate' || res.errorField === 'endDate');
  el('invalidDatesWarn').hidden = !isDateErr;

  if (!res.ok) {
    showFieldError(res.errorField, errorMessageForField(res.errorField, t));
    setExportActionsEnabled(false);

    el('tenurePill').textContent = `${t.tenurePrefix}: —`;
    el('totalOutput').textContent = '—';
    el('kpiSeverance').textContent = '—';
    el('kpiCredits').textContent = '—';
    el('kpiNotice').textContent = '—';
    el('noticeBadge').textContent = t.retractedMsg;

    el('mobileTotalVal').textContent = '—';
    el('mobileSevVal').textContent = '';

    el('docReasonVal').textContent = reasonLabel(rawDraft.reason, t);
    el('docTenureVal').textContent = '—';
    el('docRefWageVal').textContent = '—';
    el('docNoticeVal').textContent = '—';

    const tbody = el('breakdownBody');
    tbody.replaceChildren();
    const tr = document.createElement('tr');
    tr.className = 'is-retracted';
    const td = document.createElement('td');
    td.colSpan = 3;
    td.className = 'retracted-note';
    td.textContent = errorMessageForField(res.errorField, t);
    tr.append(td);
    tbody.append(tr);

    el('splitNote').hidden = true;
    el('pre2013Note').hidden = true;
    el('cappedNote').hidden = true;
    return res;
  }

  clearFieldErrors();
  setExportActionsEnabled(true);

  // Tenure badge
  const ten = res.tenure;
  el('tenurePill').textContent = `${t.tenurePrefix}: ${ten.years}${t.yearsShort} ${ten.months}${t.monthsShort} ${ten.days}${t.daysShort} (${ten.totalDays} ${t.daysUnit})`;

  // Hero & mobile live bar
  const totalStr = formatEuro(res.totalGrossCents, code);
  const sevStr = formatEuro(res.severanceCents, code);
  const credStr = formatEuro(res.creditsSubtotalCents, code);
  const noticeStr = `${res.statutoryNoticeDays} ${t.daysUnit}`;

  el('totalOutput').textContent = totalStr;
  el('kpiSeverance').textContent = sevStr;
  el('kpiCredits').textContent = credStr;
  el('kpiNotice').textContent = noticeStr;
  el('noticeBadge').textContent = regimeBadgeLabel(res, t);

  el('mobileTotalVal').textContent = totalStr;
  el('mobileSevVal').textContent = `${t.summarySeverance}: ${sevStr}`;

  // Print metadata
  el('docReasonVal').textContent = reasonLabel(res.state.reason, t);
  el('docTenureVal').textContent = `${ten.years}${t.yearsShort} ${ten.months}${t.monthsShort} ${ten.days}${t.daysShort}`;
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
      art: res.state.reason === 'fixedTerm' ? 'Art. 344.º n.º 2' : 'Art. 366.º CT',
      cents: res.severanceCents
    },
    {
      label: t.rowNoticeAdj,
      art: res.state.reason === 'resignation' ? 'Art. 401.º CT' : 'Art. 363.º CT',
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
  el('splitNote').hidden = !(res.isSplitTenure && res.severanceCents > 0);
  el('pre2013Note').hidden = !(res.pre2013Flag && res.severanceCents > 0);
  el('cappedNote').hidden = !res.severanceCapped;
  return res;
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

function applyDraft(patch) {
  editingActive = true;
  rawDraft = { ...rawDraft, ...patch };
  const res = render();
  if (res.ok && res.state) {
    state = res.state;
    saveState();
  }
}

// Event bindings
el('tabCalc').onclick = () => setTab('calc');
el('tabBreakdown').onclick = () => setTab('breakdown');
el('mobileLiveBar').onclick = () => setTab('breakdown');

for (const btn of document.querySelectorAll('[data-reason]')) {
  btn.onclick = () => {
    rawDraft = { ...rawDraft, reason: btn.dataset.reason };
    syncReasonButtons();
    const res = render();
    if (res.ok && res.state) {
      state = res.state;
      saveState();
    }
  };
}

el('baseSalary').oninput = e => {
  applyDraft({ baseSalary: e.target.value });
};
el('diuturnidades').oninput = e => {
  applyDraft({ diuturnidades: e.target.value });
};
el('startDate').oninput = e => {
  applyDraft({ startDate: e.target.validity?.badInput ? 'invalid' : e.target.value });
};
el('endDate').oninput = e => {
  applyDraft({ endDate: e.target.validity?.badInput ? 'invalid' : e.target.value });
};
el('unusedVacationDays').oninput = e => {
  applyDraft({ unusedVacationDays: e.target.validity?.badInput ? 'invalid' : e.target.value });
};
el('noticeShortfallDays').oninput = e => {
  applyDraft({ noticeShortfallDays: e.target.validity?.badInput ? 'invalid' : e.target.value });
};
el('smnYear').onchange = e => {
  applyDraft({ smnYear: e.target.value });
};
el('priorSubsidioPaid').onchange = e => {
  applyDraft({ priorSubsidioPaid: e.target.checked });
};
el('currentSubFeriasPaid').onchange = e => {
  applyDraft({ currentSubFeriasPaid: e.target.checked });
};
el('duodecimos').onchange = e => {
  applyDraft({ duodecimos: e.target.checked });
};

el('loadSampleBtn').onclick = () => {
  undoSnapshot = { ...state };
  state = defaultState();
  rawDraft = stateToRawInputs(state);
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
  rawDraft = stateToRawInputs(state);
  saveState();
  syncInputsFromState();
  render();
  showToast(messages[currentLang()].clearedToast, true);
};

el('toastUndo').onclick = () => {
  if (!undoSnapshot) return;
  state = normalizeState(undoSnapshot);
  rawDraft = stateToRawInputs(state);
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
  if (!lastResult?.ok) return;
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
  if (!lastResult?.ok) return;
  const code = currentLang();
  const t = messages[code];
  const res = lastResult;
  const lines = [
    `${t.docHeading} (${t.docSubheading})`,
    `${t.docReason}: ${reasonLabel(res.state.reason, t)}`,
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
  if (!lastResult?.ok) return;
  const code = currentLang();
  const t = messages[code];
  const res = lastResult;
  const csv = buildCsvReport(res, t);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', `pt-rescisao-${res.state.endDate}.csv`);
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

/* taione-share-result-v1 */
;(function () {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  function getFields() {
    var form = document.querySelector('main form') || document.querySelector('form') || document.querySelector('main') || document.body;
    if (!form) return [];
    var out = [];
    var nodes = form.querySelectorAll('input, select');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el.id || el.id === 'langSelect' || el.id === 'manualCopyArea' || el.id === 'manualCopyInput') continue;
      if (el.type === 'hidden' || el.type === 'file' || el.type === 'button' || el.type === 'submit' || el.type === 'reset') continue;
      out.push(el);
    }
    return out;
  }
  function encodeState() {
    var fields = getFields();
    var obj = {};
    for (var i = 0; i < fields.length; i++) {
      var el = fields[i];
      if (el.type === 'checkbox') obj[el.id] = el.checked ? 1 : 0;
      else if (el.type === 'radio') { if (el.checked) obj[el.id] = 1; }
      else if (el.value !== '') obj[el.id] = el.value;
    }
    try { return encodeURIComponent(JSON.stringify(obj)); } catch (_) { return ''; }
  }
  function applyHashState() {
    var h = location.hash || '';
    if (h.indexOf('#s=') !== 0) return;
    var raw = h.slice(3);
    if (!raw || raw.length > 4096) return;
    var data;
    try { data = JSON.parse(decodeURIComponent(raw)); } catch (_) { return; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    var fields = getFields();
    var changed = false;
    for (var i = 0; i < fields.length; i++) {
      var el = fields[i];
      if (!Object.prototype.hasOwnProperty.call(data, el.id)) continue;
      var val = data[el.id];
      if (el.type === 'checkbox') {
        el.checked = Boolean(val);
        el.dispatchEvent(new Event('change', { bubbles: true }));
        changed = true;
      } else if (el.type === 'radio') {
        if (val) { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); changed = true; }
      } else if (typeof val === 'string' || typeof val === 'number') {
        el.value = String(val);
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        changed = true;
      }
    }
    if (changed && typeof window.recalc === 'function') { try { window.recalc(); } catch (_) {} }
  }
  function buildSummary() {
    var lines = [document.title || 'TaiOne'];
    for (var i = 0; i < 4; i++) {
      var v = document.getElementById('kpi' + i + 'Val');
      if (!v) continue;
      var txt = (v.textContent || '').trim();
      if (!txt || txt === '—' || txt === '-') continue;
      var card = v.closest('.kpi, .kpi-card, .metric, div');
      var lblEl = card ? card.querySelector('.kpi-label, .label, dt, small, span') : null;
      var lbl = lblEl && lblEl !== v ? (lblEl.textContent || '').trim() : '';
      lines.push(lbl ? (lbl + ': ' + txt) : txt);
    }
    if (lines.length === 1) {
      var dts = document.querySelectorAll('main dt');
      for (var j = 0; j < Math.min(4, dts.length); j++) {
        var dd = dts[j].nextElementSibling;
        if (dd && dd.tagName === 'DD' && (dd.textContent || '').trim() && (dd.textContent || '').trim() !== '—') {
          lines.push((dts[j].textContent || '').trim() + ': ' + (dd.textContent || '').trim());
        }
      }
    }
    var isHttp = /^https?:$/.test(location.protocol);
    var url = '';
    if (isHttp) {
      var enc = encodeState();
      url = location.origin + location.pathname + (location.search || '') + (enc ? '#s=' + enc : '');
      lines.push(url);
    }
    return { title: document.title || 'TaiOne', text: lines.join('\n'), url: url };
  }
  function getMsg(key, fallback) {
    var lang = document.documentElement.lang || 'en';
    var M = (typeof messages === 'object' && messages) ? messages : (window.messages || null);
    if (M) {
      var d = M[lang] || M[lang.split('-')[0]] || M.en;
      if (d && d[key]) return d[key];
    }
    return fallback;
  }
  function initShareResult() {
    applyHashState();
    var btn = document.getElementById('shareResultBtn');
    if (!btn) return;
    var copyBtn = document.getElementById('copyBtn');
    if (copyBtn && typeof MutationObserver !== 'undefined') {
      btn.disabled = !!copyBtn.disabled;
      new MutationObserver(function () { btn.disabled = !!copyBtn.disabled; })
        .observe(copyBtn, { attributes: true, attributeFilter: ['disabled'] });
    }
    btn.addEventListener('click', function () {
      var payload = buildSummary();
      if (navigator.share) {
        var shareData = payload.url ? { title: payload.title, text: payload.text, url: payload.url } : { title: payload.title, text: payload.text };
        navigator.share(shareData).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          fallbackCopy(payload.text, btn);
        });
        return;
      }
      fallbackCopy(payload.text, btn);
    });
  }
  function fallbackCopy(text, btn) {
    var orig = btn.textContent;
    var okMsg = getMsg('shareCopied', 'Copied');
    var showOk = function () {
      btn.textContent = okMsg;
      setTimeout(function () { btn.textContent = getMsg('shareResult', orig); }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(showOk).catch(function () { showManual(text); });
    } else {
      showManual(text);
    }
  }
  function showManual(text) {
    var box = document.getElementById('manualCopyBox');
    var area = document.getElementById('manualCopyArea') || document.getElementById('manualCopyInput');
    if (box && area) {
      area.value = text;
      box.hidden = false;
      area.focus();
      area.select();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(initShareResult, 0); });
  else setTimeout(initShareResult, 0);
})();
