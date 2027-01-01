import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fixedHTML } from './history.mjs';
import { offlineHTML } from './offline.mjs';
import { isAllowedPreviewFile } from './preview.mjs';
import { validateDirectoryNames } from './directory-names.mjs';

const { messages, detectLanguage } = createRequire(import.meta.url)('../locales.js');
const calc = createRequire(import.meta.url)('../calc.js');
const read = file => readFileSync(file,'utf8').replaceAll('\r\n','\n');

test('manual update instructions require a visible update control', () => {
  const page = read('index.html');
  assert.match(page, /id="update"[^>]*hidden[^>]*>[^<]*<\/button>\s*<p data-text="browserUpdates"/);
  assert.match(read('style.css'), /#update\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(page, /id="offline"[\s\S]*?<\/a>\s*<p data-text="downloadHelp"/);
  assert.doesNotMatch(read('offline.html'), /data-text="(?:updates|browserUpdates|downloadHelp)"/);
});

test('(A) PT region-locked UI supports pt and en with safe fallback', () => {
  assert.deepEqual(Object.keys(messages).sort(), ['en', 'pt']);
  for (const [lang, t] of Object.entries(messages)) {
    assert.equal(detectLanguage([lang]), lang);
    for (const field of Object.keys(messages.en)) assert.ok(t[field]?.trim(), lang + ' ' + field);
    for (const [, field] of read('index.html').matchAll(/data-text="([^"]+)"/g)) assert.ok(t[field], lang + ' missing ' + field);
  }
  assert.equal(detectLanguage(['pt-PT']), 'pt');
  assert.equal(detectLanguage(['pt-BR']), 'pt');
  assert.equal(detectLanguage(['pl-PL', 'pt-PT']), 'en');
  assert.equal(detectLanguage(['zh-TW']), 'en');
  assert.equal(detectLanguage([], 'pt-PT'), 'pt');
});

test('one portable file with same version and full license', () => {
  const html = read('offline.html');
  assert.equal(html,offlineHTML(),'Rebuild with node tools/offline.mjs');
  assert.ok(html.includes(read('LICENSE').trimEnd()));
  const release = read('version.js').trim().match(/^const RELEASE = '(v(?:\d{3}|[1-9]\d{3,}))';$/)?.[1];
  assert.ok(release, 'Unrecognized version.js');
  assert.ok(html.includes(read('version.js').trim()));
  // Tag-aware HTML attribute check (R136/R147): ignores JS comments, strings, variable names (src) & Blob a.href = url.
  const homeUrlRe = /^https:\/\/peterkuo\.github\.io\/webApps\/?$/;
  const feedbackUrlRe = /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?/;
  const staticHtml = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, m => m.slice(0, m.indexOf('>') + 1))
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const badRefs = [];
  for (const m of staticHtml.matchAll(/<([a-zA-Z][\w:-]*)\b([^>]*)>/g)) {
    const tag = m[1].toLowerCase();
    for (const am of m[2].matchAll(/\b(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
      const val = (am[2] ?? am[3] ?? am[4] ?? '').trim();
      if (!val || val.startsWith('#') || val.startsWith('data:') || val.startsWith('blob:')) continue;
      if (tag === 'a' && am[1].toLowerCase() === 'href' && (homeUrlRe.test(val) || feedbackUrlRe.test(val))) continue;
      badRefs.push(`${tag}[${am[1]}=${val}]`);
    }
  }
  assert.deepEqual(badRefs, [], 'Unexpected external/local href or src in offline.html');
  assert.doesNotMatch(staticHtml, /google-site-verification/i);
  assert.doesNotMatch(html, /goatcounter/i);
  assert.match(html, /id="moreApps" href="https:\/\/peterkuo\.github\.io\/webApps\/" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /id="feedback" href="https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=[^"&]+&amp;lang=en"/);
  const indexHtml = read('index.html');
  const fbVerMatch = /https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?[^"'<>]*?(?:\?|&amp;|&)v=(v\d{3,})/.exec(indexHtml);
  if (fbVerMatch) assert.equal(fbVerMatch[1], release, 'feedback ?v= must match version.js (R142)');
  assert.match(indexHtml, /<dialog\b[^>]*aria-labelledby="guide"[\s\S]*?id="moreApps"[\s\S]*?<\/dialog>/);
  assert.doesNotMatch(indexHtml.replace(/<dialog\b[\s\S]*?<\/dialog>/, ''), /id="moreApps"|https:\/\/peterkuo\.github\.io\/webApps\//);
  assert.doesNotMatch(read('style.css'),/@import\b|url\(/i);
  assert.match(indexHtml, /href="\.\/offline.html" download=/);
});

test('keyboard shortcuts trigger the download link', () => {
  let keydown, calls = 0;
  runInNewContext(read('download.js'), {document:{
    addEventListener(type,fn) { if (type==='keydown') keydown=fn; },
    getElementById(id) { assert.equal(id,'offline');return {click(){calls++;}}; }
  }});
  for (const [ctrlKey,metaKey] of [[false,true],[true,false],[false,false]]) {
    keydown({ctrlKey,metaKey,key:'s',cancelable:true,preventDefault(){}});
  }
  assert.equal(calls,2);
});

test('cache and home screen assets are local', () => {
  const files = new Set();
  const self = {registration:{scope:'https://example.org/project/'},addEventListener(){}};
  runInNewContext(read('sw.js')+'\nfor (const f of files) seen.add(f);',
    { self, seen:files, importScripts(){}, RELEASE:'test' });
  for (const f of files) assert.ok(f.startsWith('./') && existsSync(f), f);
  for (const [,url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(url),url);
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.scope,'./');
  assert.equal(manifest.start_url,'./');
  for (const icon of manifest.icons) assert.ok(files.has(icon.src), icon.src);
});

test('Help distinguishes browser and installed updates from fixed offline files', () => {
  const page = read('index.html');
  const file = read('offline.html');
  assert.match(page, /id="update".*data-text="checkUpdate"/);
  assert.match(page, /id="update"[\s\S]*?data-text="browserUpdates"[\s\S]*?id="offline"[\s\S]*?data-text="downloadHelp"/);
  assert.match(file, /data-text="fixedVersion"/);
  assert.doesNotMatch(file, /data-text="updates"|serviceWorker|location\.reload|id="offline"|id="update"|\bfetch\(/);
  for (const t of Object.values(messages)) {
    for (const key of ['checking','latest','updated','updateFailed','checkUpdate']) assert.ok(t[key]?.trim());
    assert.ok(t.updates.includes(t.checkUpdate) && t.downloadHelp.includes('HTML'));
    assert.ok(t.updates && t.browserUpdates && t.updates !== t.browserUpdates && t.fixedVersion.includes('HTML'));
  }
  assert.equal(messages['pt'].checkUpdate,'Verificar e instalar atualizações');
  assert.match(page, /<dialog\b(?:(?!<\/dialog>)[\s\S])*id="update"/);
  assert.match(messages['pt'].fixedVersion, /nunca se atualiza sozinho/);
});

test('a download keeps the blank HTML for the displayed release', async () => {
  const file = read('offline.html');
  for (const match of [true,false]) {
    const link = {href:'./offline.html'};
    const urls = [];
    runInNewContext(read('version.js')+'\n'+read('download.js'), {
      document:{getElementById:()=>link,addEventListener(){}},
      installedMode:true, window:{caches:{}}, navigator:{serviceWorker:{ready:Promise.resolve({scope:'https://example.org/app/'})}},
      caches:{match:async (url, options) => {
        assert.equal(options.cacheName, 'webapp:https://example.org/app/:manual');
        return new Response(match ? file : file.replace(read('version.js').trim(), "const RELEASE = 'other';"));
      }},
      URL:{createObjectURL(blob) { urls.push(blob); return 'blob:snapshot'; }}
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(link.href, match ? 'blob:snapshot' : './offline.html');
    if (match) assert.equal(await urls[0].text(), file);
  }
});

test('opening and worker replacement keep the installed release until a manual request', async () => {
  const events = {}, calls = [], replies = [];
  let online = 2, installed = 2;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const cache = {
    match:async () => version(installed),
    addAll:async requests => {
      calls.push('install');
      assert.ok(requests.length > 5);
      if (online === 4) throw Error('incomplete download');
      installed = online;
    }
  };
  const self = {registration:{scope:'https://example.org/app/'},
    addEventListener(type, fn) { events[type] = fn; }, skipWaiting(){}, clients:{claim(){}}};
  runInNewContext(read('sw.js'), {self, Request:class {},
    caches:{open:async () => cache, keys:async () => ['webapp:https://example.org/other/:manual']},
    fetch:async url => { calls.push(url); return version(online); }});
  let ready;
  const event = {waitUntil(p) { ready = p; }, ports:[{postMessage:n => replies.push(n)}]};
  for (const stage of ['install','activate']) {
    events[stage](event);
    await ready;
  }
  assert.deepEqual(calls, []);
  for (online of [2,3,4]) {
    events.message({...event, data:'check-and-update'});
    await ready;
  }
  assert.deepEqual(calls,['./version.js','./version.js','install','./version.js','install']);
  assert.deepEqual(replies,[2,3,null]);
  assert.equal(installed,3);
});

test('only a click checks for updates and work in progress prevents a reload', async () => {
  for (const busy of [false,true]) {
    let checks = 0, reloads = 0;
    const hint = {dataset:{text:"browserUpdates"}};
    const elements = {update:{}, updateStatus:{dataset:{}}, language:{addEventListener(){}},
      trash:{disabled:!busy}, undo:{disabled:true}};
    const document = {documentElement:{lang:'en'}, visibilityState:'visible',
      getElementById:id => elements[id], querySelector:q => q==='[data-text="browserUpdates"]' ? hint : q==='dialog' ? {open:true} : null};
    const active = {postMessage(message,[port]) {
      assert.equal(message,'check-and-update');
      checks++;
      port.postMessage(10);
    }};
    const navigator = {standalone:true,serviceWorker:{controller:active,register:async () => ({}), ready:Promise.resolve({active})}};
    runInNewContext(read('site.js'), {document, navigator, messages, RELEASE:'v009', count:busy ? 1 : 0,
      matchLanguage:() => null, URLSearchParams, MessageChannel, setTimeout, clearTimeout,
      location:{protocol:'https:', search:'', reload:() => reloads++}});
    assert.equal(hint.dataset.text,'updates');
    assert.equal(hint.textContent,messages.en.updates);
    assert.equal(checks,0);
    await elements.update.onclick();
    assert.equal(checks,1);
    assert.equal(reloads,busy ? 0 : 1);
    assert.equal(elements.updateStatus.textContent,messages.en.updated);
  }
});

test('reserve extra space below the top inset', () => {
  assert.match(read('index.html'), /viewport-fit=cover/);
  const css = read('style.css');
  assert.match(css, /calc\(env\(safe-area-inset-top,\s*0px\) \+ var\(--top-gap\)\)/);
  assert.match(css, /--top-gap:\s*[1-9]\d*px/);
});

test('localized public directory names (all 18 languages)', () => {
  const names = JSON.parse(read('tools/directory-names.json'));
  assert.equal(Object.keys(names).length, 18);
  validateDirectoryNames(names, 'pt-rescisao-calc');
});

test('LAW_META, reviewDue banner logic, and Portugal Código do Trabalho calculations', () => {
  assert.equal(calc.LAW_META.region, 'PT');
  for (const k of ['region', 'taxYear', 'effectiveFrom', 'reviewDue', 'authority', 'officialUrl']) {
    assert.ok(String(calc.LAW_META[k] ?? '').trim(), 'LAW_META missing ' + k);
  }
  assert.equal(calc.isLawReviewDue(new Date(Date.UTC(2026, 11, 28))), false);
  assert.equal(calc.isLawReviewDue(new Date(Date.UTC(2027, 0, 2))), true);

  // Post-2023 Agenda do Trabalho Digno: 14 days/yr dismissal, exact integer Euro cents
  const res = calc.calculateRescisao({
    reason: 'dismissal',
    baseSalaryCents: 180000,
    diuturnidadesCents: 0,
    startDate: '2023-06-01',
    endDate: '2026-05-31',
    unusedVacationDays: 0,
    priorSubsidioPaid: true,
    duodecimos: false,
    currentSubFeriasPaid: false,
    noticeShortfallDays: 0,
    smnYear: 2026
  });
  assert.equal(res.tenure.years, 3);
  assert.equal(res.tenure.months, 0);
  assert.equal(res.tenure.days, 0);
  assert.equal(res.statutoryNoticeDays, 30);
  // 3 years * 14 days * (180000 / 30) = 42 * 6000 = 252000 cents (2,520.00 EUR)
  assert.equal(res.severanceCents, 252000);
  assert.equal(
    res.creditsSubtotalCents + res.severanceCents + res.noticeAdjustmentCents,
    res.totalGrossCents
  );

  // Fixed-term expiry (Art. 344.º CT): 24 days/yr, 15d notice
  const ft = calc.calculateRescisao({
    reason: 'fixedTerm',
    baseSalaryCents: 150000,
    startDate: '2024-01-01',
    endDate: '2025-12-31',
    unusedVacationDays: 0,
    priorSubsidioPaid: true
  });
  assert.equal(ft.tenure.years, 2);
  assert.equal(ft.statutoryNoticeDays, 15);
  assert.equal(ft.severanceCents, 240000); // 2 * 24 * 5000 = 2400.00 EUR

  // Resignation (Art. 400.º CT): 0 severance, 30d <= 2y, 60d > 2y, notice shortfall deduction
  const resShort = calc.calculateRescisao({
    reason: 'resignation',
    baseSalaryCents: 150000,
    startDate: '2025-01-01',
    endDate: '2026-06-30',
    unusedVacationDays: 0,
    noticeShortfallDays: 10
  });
  assert.equal(resShort.severanceCents, 0);
  assert.equal(resShort.statutoryNoticeDays, 30);
  assert.equal(resShort.noticeAdjustmentCents, -50000);

  const resLong = calc.calculateRescisao({
    reason: 'resignation',
    baseSalaryCents: 150000,
    startDate: '2022-01-01',
    endDate: '2026-06-30',
    unusedVacationDays: 0
  });
  assert.equal(resLong.statutoryNoticeDays, 60);

  // 20x SMN cap check (2026 SMN = 92000 -> 20x = 1840000)
  const capped = calc.calculateRescisao({
    reason: 'dismissal',
    baseSalaryCents: 3000000, // €30,000/mo
    startDate: '2024-01-01',
    endDate: '2025-12-31',
    unusedVacationDays: 0,
    smnYear: 2026
  });
  assert.equal(capped.severanceCapped, true);
  assert.equal(capped.dailySeveranceCents, Math.round((20 * 92000) / 30));

  // Same-year admission: 2 days/complete month
  const sameYr = calc.calculateRescisao({
    reason: 'dismissal',
    baseSalaryCents: 110000,
    startDate: '2026-02-01',
    endDate: '2026-06-30',
    unusedVacationDays: 10 // ignored in admission year
  });
  assert.equal(sameYr.tenure.sameYear, true);
  assert.equal(sameYr.propVacationDays, 10); // 5 complete months * 2 = 10 days
  assert.equal(sameYr.unusedPriorVacationCents, 0);

  // CSV formula injection neutralization
  assert.equal(calc.sanitizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(calc.sanitizeCsvCell('+100'), `"'+100"`);
});

test('browser launches advance independently from installed windows, including offline retries',async()=>{
  const scope='https://example.org/app/';
  const events={}, state={manual:1,browser:1};
  let online=2, checks=0, broken=false;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const mode = key => key.split(':').at(-1);
  const caches = {
    open: async key=>({
      match:async()=>version(state[mode(key)]),
      addAll:async()=>{if(broken)throw Error('offline');state[mode(key)]=online;}
    }),
    match:async(file,{cacheName})=>new Response('<head></head><script src="./app.js"></script>'+state[mode(cacheName)])
  };
  const self={registration:{scope},addEventListener(k,fn){events[k]=fn;}};
  runInNewContext(read('sw.js'),{self,caches,Request:class {}, Response,URL,setTimeout,clearTimeout,
    fetch:async()=>{checks++;return version(online);}});
  async function open(search){
    let result;
    events.fetch({request:{url:scope+search,mode:'navigate',method:'GET'},respondWith(p){result=p;}});
    return (await result).text();
  }
  assert.match(await open('?lang=ja'),/navigator.standalone/);
  assert.match(await open('?__launch=installed'),/__assets=installed.*1$/);
  assert.equal(checks,0);
  assert.match(await open('?__launch=browser'),/__assets=browser.*2$/);
  assert.equal(checks,1);
  online=3;broken=true;
  assert.match(await open('?__launch=browser'),/__assets=browser.*2$/);
  assert.equal(checks,2);
  broken=false;
  assert.match(await open('?__launch=installed'),/__assets=installed.*1$/);
  assert.equal(checks,2);
  assert.match(await open('?__launch=browser'),/__assets=browser.*3$/);
  assert.deepEqual(state,{manual:1,browser:3});
});

test('one public GoatCounter visit, isolated from private URLs and offline use', () => {
  const entry = 'https://peterkuo.github.io/pt-rescisao-calc/';
  const code = read('site.js').split('// Count public page visits only.')[1].split('// End page count.')[0];
  function simulate(url, online = true, frame = false) {
    const hits = [], handlers = new Set();
    const document = {
      visibilityState: 'hidden', title: 'private',
      addEventListener: (_, fn) => handlers.add(fn),
      removeEventListener: (_, fn) => handlers.delete(fn)
    };
    const self = {};
    runInNewContext(code.slice(code.indexOf('\n')), {
      location:new URL(url), navigator:{onLine:online}, window:{self,top:frame ? {} : self},
      document, fetch:(u,options) => { hits.push([new URL(u),options]); return Promise.reject(Error('blocked')); }
    });
    assert.equal(hits.length,0);
    document.visibilityState = 'visible';
    for (let i=0; i<2; i++) for (const fn of handlers) fn();
    return hits;
  }
  for (const suffix of ['?lang=ja&room=private#private','index.html']) {
    const hits = simulate(entry+suffix);
    assert.equal(hits.length,1);
    const [[u,options]] = hits;
    assert.equal(u.origin+u.pathname,'https://taione.goatcounter.com/count');
    assert.deepEqual([...u.searchParams.keys()],['p','t','rnd']);
    assert.equal(u.searchParams.get('p'),'/pt-rescisao-calc/');
    assert.equal(u.searchParams.get('t'),'pt-rescisao-calc');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'origin');
  }
  for (const addr of ['file:///pt-rescisao-calc/index.html','http://localhost/pt-rescisao-calc/',
    'https://example.org/pt-rescisao-calc/',entry+'other.html',entry+'offline.html',entry+'nested/']) {
    assert.equal(simulate(addr).length,0);
  }
  assert.equal(simulate(entry,false).length,0);
  assert.equal(simulate(entry,true,true).length,0);
});

test('history stays on demand, separate from offline files and automatic upgrades', () => {
  const page = read('index.html'), worker = read('sw.js');
  assert.match(page, /<dialog\b[^>]*aria-labelledby="guide"[\s\S]*?id="versions"[\s\S]*?<\/dialog>/);
  assert.match(page,/src="\.\/versions\.js"/);
  assert.ok(worker.includes("'./versions.js'"));
  assert.doesNotMatch(worker,/\.\/history\//);
  assert.doesNotMatch(read('offline.html'),/id="versions"|\.\/history\/|src="\.\/versions\.js"/);
  for (const t of Object.values(messages)) {
    for (const key of ['pastTitle','pastCurrent','pastHint','openPast','savePast','pastAll',
        'pastLoading','pastEmpty','pastUnavailable']) assert.ok(t[key]?.trim(),key);
  }
});

test('archive index is complete, newest first, with isolated, fixed, licensed copies', () => {
  const rows = JSON.parse(read('history/index.json'));
  const blocked = JSON.parse(read('tools/blocked-versions.json'));
  assert.ok(Array.isArray(rows) && Array.isArray(blocked));
  const files = ['index.json'];
  let previous = Infinity;
  for (const version of blocked) assert.match(version,/^v\d{3,}$/);
  for (const {version,date,commit} of rows) {
    assert.match(version,/^v\d{3,}$/);
    assert.ok(!blocked.includes(version),version+' is blocked');
    assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
    assert.match(commit,/^[0-9a-f]{40}$/);
    const number = Number(version.slice(1));
    assert.ok(number>0 && number<previous);
    previous = number;
    const file = version+'.html';
    files.push(file);
    const html = read('history/'+file);
    assert.ok(html.includes("const RELEASE = '"+version+"';"));
    assert.match(html,/Content-Security-Policy.*default-src 'none'/);
    assert.match(html,/MIT License/);
    assert.doesNotMatch(html,/serviceWorker|goatcounter|sessionStorage|\bfetch\s*\(/i);
    for (const call of html.matchAll(/(?:localStorage\.\w+|indexedDB\.open)\((.*)/g)) {
      assert.ok(call[1].startsWith("'archive:pt-rescisao-calc:"+version+":' + "),file);
    }
  }
  assert.deepEqual(readdirSync('history').sort(),files.sort());
});

test('archive builder refuses networked, unlicensed or unsupported storage copies', () => {
  const html = read('offline.html'), license = read('LICENSE');
  const version = html.match(/const RELEASE = '(v\d+)';/)[1];
  assert.match(fixedHTML(html,version,license),/Content-Security-Policy/);
  assert.throws(()=>fixedHTML(html.replace('</body>','<script>fetch(url)</script></body>'),version,license));
  assert.throws(()=>fixedHTML(html,version,''));
  assert.throws(()=>fixedHTML(html.replace('</body>','<script>localStorage.clear()</script></body>'),version,license));
});

test('preview server allows every local asset referenced by index.html and sw.js', () => {
  const files = new Set();
  const self = {registration:{scope:'https://example.org/project/'},addEventListener(){}};
  runInNewContext(read('sw.js')+'\nfor (const f of files) seen.add(f);',
    { self, seen:files, importScripts(){}, RELEASE:'test' });
  for (const [,url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) files.add(url);
  for (const f of files) {
    if (f === './') continue;
    const rel = f.replace(/^\.\//, '');
    assert.ok(isAllowedPreviewFile(rel), 'preview.mjs must allow ' + rel);
  }
});

test('qr.js helper must be called directly instead of QrEncode.encodeQR', () => {
  if (!existsSync('qr.js')) return;
  const targets = ['index.html', ...readdirSync('.').filter(f => f.endsWith('.js') && f !== 'qr.js')];
  for (const file of targets) {
    assert.doesNotMatch(read(file), /\bQrEncode\.encodeQR\b/, file + ' must call QrEncode(url, ...) directly');
  }
});

test('interactive controls with ids in index.html are wired in scripts', () => {
  const html = read('index.html');
  const scripts = readdirSync('.').filter(f => f.endsWith('.js') && f !== 'sw.js').map(read).join('\n');
  const dialogFormCloseIds = new Set(
    [...html.matchAll(/<form[^>]*method="dialog"[^>]*>[\s\S]*?<\/form>/gi)]
      .flatMap(m => [...m[0].matchAll(/<button\b[^>]*\bid="([^"]+)"/gi)].map(b => b[1]))
  );
  for (const [, tag, id] of html.matchAll(/<(button|select|input)\b[^>]*\bid="([^"]+)"/gi)) {
    if (dialogFormCloseIds.has(id)) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wired = new RegExp(`(['"\`#])${escaped}\\b`).test(scripts);
    assert.ok(wired, `Orphan <${tag} id="${id}"> in index.html is never referenced by any script`);
  }
});

test('calculator-kit single-engine adapter, strict validation & retraction (PT-RESCISAO-CALC-P2-001)', () => {
  assert.ok(existsSync('calc-kit.js'), 'Missing compiled calc-kit.js');
  assert.ok(existsSync('calc-descriptor.js'), 'Missing compiled calc-descriptor.js');
  assert.ok(existsSync('tools/calculator-kit/descriptor.json'), 'Missing descriptor.json');
  assert.ok(existsSync('tools/calculator-kit/calculator-kit.lock.json'), 'Missing calculator-kit.lock.json');
  assert.ok(existsSync('tools/oracles/index.json'), 'Missing oracles/index.json');
  assert.equal(calc.ENGINE_VERSION, '1.1.0');

  const valid = calc.stateToRawInputs(calc.defaultState());
  const okRes = calc.evaluateRescisao(valid);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.actionsAllowed, true);
  assert.equal(okRes.ruleSetId, 'pt-ct-2025-2026');

  // Invalid / negative / malformed inputs MUST retract cleanly instead of coercing to 0
  for (const [field, badVal] of [
    ['baseSalary', '-1'],
    ['baseSalary', ''],
    ['baseSalary', 'abc'],
    ['baseSalary', '1800.50'],
    ['baseSalary', '1000000,01'],
    ['diuturnidades', '-5'],
    ['unusedVacationDays', '-0.5'],
    ['unusedVacationDays', '60.01'],
    ['unusedVacationDays', '1.555'],
    ['noticeShortfallDays', '91'],
    ['noticeShortfallDays', '1.5'],
    ['endDate', '2023-05-31'],
    ['endDate', '2023-02-29']
  ]) {
    const bad = calc.evaluateRescisao({ ...valid, [field]: badVal });
    assert.equal(bad.ok, false, `Expected retraction for ${field}=${JSON.stringify(badVal)}`);
    assert.equal(bad.actionsAllowed, false);
    assert.equal(bad.totalGrossCents, 0);
  }

  // Exact-half rounding corrections caught by 10k triple differential (legacy float drifted -1 cent)
  const fc1 = calc.evaluateRescisao({
    reason: 'dismissal', baseSalary: '1440,57', diuturnidades: '0',
    startDate: '2028-04-08', endDate: '2033-10-24', unusedVacationDays: '6.02',
    priorSubsidioPaid: true, currentSubFeriasPaid: true, duodecimos: false,
    noticeShortfallDays: '85', smnYear: '2026'
  });
  assert.equal(fc1.noticeAdjustmentCents, 408162);
  assert.equal(fc1.totalGrossCents, 1054988);

  const fc2 = calc.evaluateRescisao({
    reason: 'fixedTerm', baseSalary: '4922,43', diuturnidades: '0',
    startDate: '2027-04-29', endDate: '2035-07-27', unusedVacationDays: '7.32',
    priorSubsidioPaid: true, currentSubFeriasPaid: false, duodecimos: true,
    noticeShortfallDays: '45', smnYear: '2026'
  });
  assert.equal(fc2.noticeAdjustmentCents, 738365);
  assert.equal(fc2.totalGrossCents, 4429849);

  const fc3 = calc.evaluateRescisao({
    reason: 'dismissal', baseSalary: '1322,38', diuturnidades: '671,11',
    startDate: '2035-09-29', endDate: '2045-12-31', unusedVacationDays: '37.44',
    priorSubsidioPaid: true, currentSubFeriasPaid: false, duodecimos: false,
    noticeShortfallDays: '75', smnYear: '2026'
  });
  assert.equal(fc3.noticeAdjustmentCents, 498373);
  assert.equal(fc3.totalGrossCents, 2389930);

  // Recovery & v1 state migration + rollback round-trip fidelity
  const legacyV1 = {
    schemaVersion: 1,
    reason: 'fixedTerm',
    baseSalaryCents: 215050,
    diuturnidadesCents: 7500,
    startDate: '2024-02-29',
    endDate: '2026-06-30',
    unusedVacationDays: 7.5,
    priorSubsidioPaid: false,
    duodecimos: false,
    currentSubFeriasPaid: false,
    noticeShortfallDays: 0,
    smnYear: 2025
  };
  const migrated = calc.normalizeState(legacyV1);
  assert.deepEqual(migrated, legacyV1);
  const res = calc.calculateRescisao(migrated);
  assert.equal(res.ok, true);
  assert.equal(res.smnCents, 87000);
  // Simulate rollback to v001 schema: serialized JSON preserves identical v1 fields
  const roundTrip = JSON.parse(JSON.stringify(res.state));
  assert.deepEqual(roundTrip, legacyV1);
  // Corrupt stored object falls back safely without throwing
  assert.deepEqual(calc.normalizeState(null), calc.defaultState());
  assert.equal(calc.normalizeState({ baseSalaryCents: -100 }).baseSalaryCents, calc.defaultState().baseSalaryCents);
});

test('all 15 independent Oracles in tools/oracles/index.json match single-engine calc.js', () => {
  const oracleDoc = JSON.parse(read('tools/oracles/index.json'));
  assert.ok(oracleDoc.cases.length >= 12);
  for (const oc of oracleDoc.cases) {
    const res = calc.evaluateRescisao(oc.input, { evaluationDate: oc.evaluationDate });
    assert.equal(res.ok, true, oc.id + ' failed evaluation');
    const outputs = res.snapshot.outputs;
    for (const [k, want] of Object.entries(oc.expected)) {
      const got = typeof outputs[k] === 'bigint' ? outputs[k].toString() : outputs[k];
      assert.equal(got, want, `${oc.id}.${k} got ${got} expected ${want}`);
    }
  }
});
