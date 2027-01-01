# pt-rescisao-calc 專案知識庫

> 最後壓縮日期：2026-12-28
> 本檔為 `pt-rescisao-calc` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後建議 ≤ 150 行，不抄錄全域共通規範）。完整規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 為葡萄牙勞動者與 HR 提供 100% 本機離線、零上傳、可直印 A4 結算明細的 *Código do Trabalho* 離職結算與資遣費試算器，精確區分 2023 年 *Agenda do Trabalho Digno* 修法前後分段與 13/14 個月津貼比例。

### 🏛️ 不可動憲法原則
- **(A) 類硬法規地區限定**：嚴格標記 `data-region="PT"`，純邏輯檔 `calc.js` 導出 `LAW_META` 並保留 `reviewDue` 跨年度非阻塞黃色警示條。
- **整數歐分與 `Date.UTC()`**：所有金額以整數歐分運算、所有日曆天數與年資以 `Date.UTC()` 運算，絕不出現浮點尾差或 DST ±1 天誤差。
- **零上傳隱私**：`#shareBtn` 僅分享乾淨工具網址，絕不將薪資與離職條件編入 URL 或上傳伺服器。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- `2026-12-27`：「真人比評審團更貴。減少真人的介入」——出廠前須在 AI 內部完成硬防線全綠 ⇄ 獨立唯讀評審團 2.1 ≥ 90 分閉環。

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 專門用白話記錄「AI 知道、但真人未必清楚」的平台限制、隱藏假設、技術取捨代價與未來升級選項，供使用者隨時據以下決定。

- `2026-12-28`｜2023-05-01 修法分段與 2013 年前契約提示｜葡萄牙 *Agenda do Trabalho Digno*（Lei n.º 13/2023）不溯及既往，因此 2023-05-01 之前（2013-10-01 起）仍按 12 日/年（定期契約 18 日/年）、之後按 14 日/年（定期契約 24 日/年）計算；2013-10-01 以前入職者另有過渡上限（Lei n.º 69/2013），介面會主動顯示黃色提示而不強猜舊制複雜分段｜未來若須精算 2013 年前多段合約可於進階區加開過渡分段表。
- `2026-12-28`｜前一年假期津貼（Subsídio de férias）預設「已領」｜葡萄牙實務上多在夏季已發放前一年度完整假期津貼，未休完天數離職時通常僅補發「未休天數薪資」而非重領整份津貼，故將 `priorSubsidioPaid` 預設為勾選（可於進階區取消勾選）。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- `2026-12-28`｜採雙端單欄／雙欄雙分頁 + 原生 `@media print` A4 明細單｜桌機 `1280×800` 左輸入右 sticky 明細表 1 屏收盡（`shRatio=1.00`）；手機 `390×844` 拆「Dados / Resumo A4」雙分頁並於第一分頁置頂 `#mobileLiveBar` 即時顯示總額。

### 踩坑與解法（防重踩）
- `2026-12-28`｜`computeTenureUTC` 跨 12/31 滿年少算 1 年｜`2024-01-01` 至 `2025-12-31` 含頭尾實為 `endExclMs = 2026-01-01`（滿 2 年），若起始猜 `e.y - s.y` 會變成 `1` 年；改用 `new Date(endExclMs).getUTCFullYear() - s.y` 起算後回扣即完全精確。 `[promote:family]`
- `2026-12-28`｜`@media screen` 限縮 `[hidden]` 導致列印顯示 `#lawReviewBanner[hidden]`｜有 `.review-banner { display: flex; }` 與未限縮 `[hidden]` 顯示規則的試算單據，若把 `[hidden] { display: none !important; }` 寫在 `@media screen` 內，會使 `@media print` 下 `[hidden]` 元素現形；因本專案列印分頁採 `.panel` + `.is-active` 而非 `[hidden]`，將 `[hidden] { display: none !important; }` 放回全域並為 `#lawReviewBanner` 加 `.no-print` 即可同時通過 `R105`、`R161` 與真實列印檢查。 `[promote:family]`
- `2026-12-28`｜`#toast` `popover="manual"` 必須搭配 `#toast:not(:popover-open) { display: none; }` 並錨定頂部安全區（R137）｜避免初始與關閉後覆蓋頁面，且手機彈出時不遮擋底部匯出按鈕。

### 🚫 故意不做／已否決方案（Anti-Patterns）
- `2026-12-28`｜不做個人姓名、NIF 稅號與 IRS 累進級距預扣精算｜離職 IRS 預扣視家庭扶養與額外免稅門檻而異，留存純金額試算與 Art. 2.º n.º 4 CIRS 免稅參考提示即可兼顧極簡與零個資隱私。

- `2027-01-01`｜`calculator-kit` v1.1.0 缺少 `date.addDays`／`date.parts`／`date.overlapDays`｜為達成 `1900–9999` 精確含頭尾 UTC 年資、閏年夾緊與 `2023-05-01` 分段零閹割，本案於 `descriptor.json` 內建 400 年格里曆週期查表（`cycle400` / `cycle400Yoe`）並對齊 `isNextMonthHit`／`isYearBumped` 平行分支，節點數 `262/500`、DAG 深度 `29/32`（`descriptor.json` 約 163 KB）；日後母版若補原生日期原語即可大幅瘦身。 `[promote:family]`
- `2027-01-01`｜葡萄牙金額格式鎖定 `decimal: ","`、`group: "."`（支援空白千分位）｜與 `pt-PT` 官方習慣及 `fr-quotient-familial` 一致；`unusedVacationDays` 採 `<input type="number">` 內部 `.value` 固定用 `"."`，故該欄位在描述檔單獨指定 `decimal: "."`。
- `2027-01-01`｜10,000 組三方對拍抓出舊版 `calc.js` 3 組 `.5` 歐分浮點漂移｜舊版 `(monthlyRefCents / 30) * noticeShortfallDays` 在 `144057×85/30 = 408161.5` 等精確半歐分案會因 IEEE-754 變成 `.49999999994` 少算 1 歐分；換代改用 `math.mulDivRound(..., HALF_UP)` 根治，3 案例已鎖入 `tools/oracles/index.json` 與 `tools/verify.mjs`。 `[promote:family]`
- `2027-01-01`｜`PT-RESCISAO-CALC-P2-001` 非法底薪不再歸零｜改以 `evaluateRescisao(rawDraft)` 直驅單一引擎；非法輸入保留原字元、標註 `aria-invalid="true"` + 內聯警示、撤回所有 KPI／表格結果並停用列印／複製／CSV（保留 `#shareBtn`、範例與清除鍵），且不覆寫 `localStorage` 內最後有效狀態。

## 📥 第四層：近期討論收件區（待壓縮）

（`v002` 已完成 `calculator-kit` 同位取代，待發布後複驗）
