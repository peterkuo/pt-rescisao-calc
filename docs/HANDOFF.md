# pt-rescisao-calc 接手紀錄

## 施工前查核與適用條件

- **查核日期**：2026-12-27／2026-12-28（Phase 3 全自動批次產線首發）
- **地區與類別標註**：**(A) 類硬法規／硬格式地區限定 App**，`data-region="PT"`（適用國家：Portugal）
- **版號標記**：`v001 · Beta`（`version.js` 為 `v001`，頁首純文字 `v001 · Beta by TaiOne`）
- **語系政策**：Beta 期採 `[pt, en]` 雙語介面（`#language` 收折於「？」彈窗頂端，不進 `<header>`）；首選不支援時自動回退 `en`；`tools/directory-names.json` 已填齊全部 18 語在地短名。**摘除 `Beta` 轉正式版前必補齊全 18 語系 UI 與 `PERSONA-QA` 黑盒驗收**。
- **導流與隱私定位**：`#moreApps` 只放「？」底部；本工具屬純個人試算工具，依 R053 將 `#shareBtn` 放「？」頂端且分享網址不夾帶薪資個資；100% 本機執行、零上傳。

## 法規常數與年度基準（`LAW_META`）

- 導出於 `calc.js`：`region: 'PT'`、`taxYear: '2025-2026'`、`effectiveFrom: '2023-05-01'`、`reviewDue: '2027-01-01'`、`authority: 'ACT · Código do Trabalho (Lei n.º 7/2009, alt. Lei n.º 13/2023)'`、`officialUrl: 'https://portal.act.gov.pt/'`。
- 內建 2025（RMMG €870.00 / IAS €522.50）與 2026（RMMG €920.00 / IAS €537.13）葡萄牙大陸法定參考值；跨過 `reviewDue` 時自動顯示 `#lawReviewBanner` 低調黃色警示條並保持開放試算。

## 硬防線與獨立評審團 2.1 驗收紀錄

- **預覽與離線單檔**：`node tools/prepare-preview.mjs` 產出 `v001` 與同步 `offline.html`（含 `calc.js` 內嵌）。
- **自動化測試**：`node --test tools/verify.mjs` **20/20 Pass**（涵蓋 `LAW_META`、`reviewDue`、整數歐分、UTC 年資、`Agenda do Trabalho Digno` 2023-05-01 分段 12d/14d 與定期契約 24d、30/60 日預告期、20×/240× RMMG 上限、CSV 公式注入跳脫、離線白名單、SW 隔離與 18 語清單）。
- **靜態掃描**：`node ../webapp-kit/tools/stability-lint.mjs . --strict` **0 error(s), 0 warn(s)**。
- **無頭煙霧測試**：`node ../webapp-kit/tools/stability-smoke.mjs .` **8/8 gates Pass**。
- **獨立唯讀評審團 2.1 成績**：
  - 第 1 輪：89/100（揪出 1 P1：`@media screen` `[hidden]` 導致列印顯示 `#lawReviewBanner[hidden]`；2 P2：`#copyBtn` 漏 `rowUnusedSub`、`#toast` 改頂部安全區與手機 `.art-col` 折行）。
  - 第 2 輪複驗：**94 / 100（零 P0、零 P1、零阻塞 P2）— PASS**。
  - 實測視口數據：桌機 `1280×800` `scrollHeight=800`（`shRatio=1.00`）；手機 `390×844` `<header>` `44px`（≤ 56px）、分頁一 `sh=976`（`shRatio=1.16`）、分頁二 `sh=1053`（`shRatio=1.25`），零水平溢位。

## 公開清單 18 語一句話自然簡介草稿（`R040`）

1. **en**: Calculate Portugal final pay, unused vacation, 13th/14th subsídios, 30/60-day notice, and 14/24 days/year statutory severance offline (Portugal).
2. **zh-TW**: 葡萄牙離職結算與資遣費離線試算：涵蓋未休年假、第13/14月津貼比例、30/60日預告期與每年14/24日法定資遣費（適用葡萄牙）。
3. **zh-CN**: 葡萄牙离职结算与遣散费离线试算：涵盖未休年假、第13/14月津贴比例、30/60日预告期与每年14/24日法定遣散费（适用葡萄牙）。
4. **ja**: ポルトガル労働法に基づく退職精算（未消化有給・13/14ヶ月手当・予告期間30/60日・年14/24日解雇手当）のオフライン計算機（ポルトガル向け）。
5. **ko**: 포르투갈 노동법 기준 미사용 연차, 13·14개월 상여 비례액, 30/60일 예고기간 및 연 14/24일 퇴직수당 오프라인 계산기(포르투갈 전용).
6. **es**: Calculadora sin conexión del finiquito en Portugal: vacaciones pendientes, pagas 13/14 proporcionales, preaviso de 30/60 días e indemnización de 14/24 días/año (Portugal).
7. **pt**: Simulador offline de acerto final em Portugal: férias não gozadas, proporcionais de férias e Natal, aviso prévio (30/60 dias) e compensação de 14/24 dias/ano (Portugal).
8. **fr**: Calculateur hors ligne du solde de tout compte au Portugal : congés non pris, 13e/14e mois au prorata, préavis de 30/60 jours et indemnité de 14/24 jours/an (Portugal).
9. **de**: Offline-Rechner für Portugal: Resturlaub, anteiliges 13./14. Monatsgehalt, 30/60-Tage-Kündigungsfrist und 14/24 Tage/Jahr Abfindung (Portugal).
10. **it**: Calcolatore offline di liquidazione per il Portogallo: ferie non godute, 13ª/14ª proporzionali, preavviso 30/60 giorni e TFR/indennità 14/24 giorni/anno (Portogallo).
11. **ru**: Офлайн-калькулятор расчёта при увольнении в Португалии: отпускные, пропорциональные 13/14-я выплаты, срок уведомления 30/60 дней и выходное пособие 14/24 дня в год (Португалия).
12. **tr**: Portekiz iş yasasına göre kullanılmamış izin, orantılı 13./14. maaş, 30/60 gün ihbar süresi ve yıllık 14/24 gün kıdem tazminatı çevrimdışı hesaplayıcısı (Portekiz).
13. **ar**: حاسبة بدون إنترنت لتسوية نهاية الخدمة في البرتغال: الإجازات غير المستنفدة، والراتب 13/14 التناسبي، وفترة الإشعار 30/60 يوماً، وتعويض 14/24 يوماً سنوياً (البرتغال).
14. **hi**: पुर्तगाल श्रम कानून के अनुसार बकाया अवकाश, आनुपातिक 13वां/14वां बोनस, 30/60 दिन नोटिस और 14/24 दिन/वर्ष विच्छेद भुगतान की ऑफ़लाइन गणना (पुर्तगाल)।
15. **bn**: পর্তুগালের শ্রম আইন অনুযায়ী অব্যবহৃত ছুটি, আনুপাতিক ১৩/১৪তম ভাতা, ৩০/৬০ দিনের নোটিশ ও বছরে ১৪/২৪ দিনের ছাঁটাই ভাতা অফলাইনে হিসাব করুন (পর্তুগাল)।
16. **id**: Kalkulator luring pesangon & gaji akhir Portugal: sisa cuti, tunjangan ke-13/14 proporsional, pemberitahuan 30/60 hari, dan pesangon 14/24 hari/tahun (khusus Portugal).
17. **vi**: Công cụ tính ngoại tuyến tiền nghỉ việc tại Bồ Đào Nha: phép chưa nghỉ, lương tháng 13/14 theo tỷ lệ, báo trước 30/60 ngày và trợ cấp 14/24 ngày/năm (Bồ Đào Nha).
18. **th**: เครื่องคำนวณเงินชดเชยเลิกจ้างโปรตุเกสแบบออฟไลน์: วันลาคงเหลือ โบนัสเดือนที่ 13/14 ตามสัดส่วน แจ้งล่วงหน้า 30/60 วัน และค่าชดเชย 14/24 วัน/ปี (เฉพาะโปรตุเกส)

## 發布與交接狀態

- **目前狀態**：已完成 `v001 · Beta` 本機開發、全硬防線、獨立評審團 2.1（94/100）、乾淨本機 `git commit` 與 Local `catalog.mjs` 登記。
- **待辦交接**：**待 GH 發布員統一建倉、推送、啟用 Pages 與投遞 `directory-queue`**（依 `R181` 單線處理，開發對話不自行建倉）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-27T19:10:06.052Z
- **GitHub 儲存庫**：https://github.com/peterkuo/pt-rescisao-calc（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/pt-rescisao-calc/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs pt-rescisao-calc --sync --queue` 投遞至 `webApps` 待合批收錄。
