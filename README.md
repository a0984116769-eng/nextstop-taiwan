# 下一站・台灣（台灣旅遊攻略）

App 名稱：「下一站・台灣」，標語：「台灣那麼美，下一站由你決定。」私人使用。

以「下一站（國外旅遊攻略）」為範本做的台灣國內版，GitHub 儲存庫與 Supabase 專案都和國外版分開。選縣市（與地區）、天數、預算，請 AI 整理一份台灣旅遊攻略。不需要登入，所有攻略公開。需求見 [需求筆記.txt](需求筆記.txt)，專案規則見 [AGENTS.md](AGENTS.md)。

## 和國外版的差別

| 國外版 | 台灣版 |
| --- | --- |
| 國家／城市 | 出發地 → 目的地縣市（全台 22 個，分北、中、南、東、離島）／地區（鄉鎮、景區），並選交通工具 |
| 只填國家時推薦 5 個城市 | 只填縣市時推薦 5 個地區；目的地地區可複選最多 5 個，統整成一份攻略 |
| 簽證與入境須知 | 交通與預約須知（高鐵台鐵訂票、景點預約、入山入園申請、連假人潮） |
| 交通方式（機場到市區） | 怎麼到這裡（從你的出發地、用你選的交通工具）＋ 當地交通 |
| 預算快選 1,500／3,000／5,000／8,000 | 1,000／2,000／3,500／6,000（每人每天，不含往返交通） |
| 旅行翻譯、常用句子、語音輸入 | 拿掉 |
| 伴手禮附「能不能帶回台灣」 | 拿掉檢疫提醒，類型改成糕餅點心、農特產、茶與飲品、工藝品、文創 |
| 官方查證網站：領事事務局、疾管署 | 觀光署、中央氣象署、台灣高鐵、臺鐵 |

資料與國外版完全分開：獨立的 Supabase 專案「下一站，台灣」，資料表是 `tw_guides`、`tw_comments`、`tw_reports`，函式是 `generate-tw-guide`。

## 檔案

| 檔案 | 用途 |
| --- | --- |
| `index.html`、`style.css`、`app.js` | 網頁（純 HTML／CSS／JavaScript） |
| `config.js` | Supabase 網址與 publishable key |
| `manifest.webmanifest`、`sw.js`、`icons/` | PWA：安裝到主畫面、離線開啟。修改網頁檔案後，請把 `sw.js` 的 `VERSION` 加 1 |
| `supabase/keepalive.sql` | 自動喚醒用的心跳表與 `tw_keepalive()` 函式（在 SQL Editor 執行一次） |
| `supabase/schema.sql` | 資料表 `tw_guides`、`tw_comments`、`tw_reports` 與存取規則 |
| `supabase/functions/generate-tw-guide/index.ts` | 伺服器端函式：產生攻略、推薦地區 |
| `places.js` | 縣市、地區下拉選單資料 |
| `districts.js` | 出發地的地區選單：全台 368 個鄉鎮市區 |
| `images/hero/` | 首頁輪播的台灣風景照片（維基共享資源，來源見頁尾） |
| `vendor/qrcode-generator-1.4.4.js` | 產生「分享／轉移收藏」QR Code 的程式庫（MIT 授權） |
| `tests/` | 自動測試 |
| `.github/workflows/supabase-keepalive.yml` | 每天自動使用資料庫與伺服器函式，避免 Supabase 免費專案被暫停 |
| `.github/workflows/guide-refresh.yml` | 每週一自動更新超過 30 天的攻略 |

## 第一次設定（在 Supabase 後台操作）

資料表與函式已經建立在 Supabase 專案「下一站，台灣」裡。重新建立時：

1. **建立資料表：** 到 SQL Editor，貼上 `supabase/schema.sql` 的內容並執行（可以重複執行）。
2. **建立函式：** 到 Edge Functions 新增函式，名稱填 `generate-tw-guide`，貼上 `supabase/functions/generate-tw-guide/index.ts` 的內容並部署。
3. **關閉 JWT 驗證：** 在 `generate-tw-guide` 的設定中關閉「Verify JWT / Enforce JWT verification」。網頁用 publishable key 呼叫，不關閉會被拒絕。
4. **設定金鑰：** 到 Edge Functions → Secrets 新增：
   - `GEMINI_API_KEY`：Google AI Studio 的 Gemini API 金鑰（免費版）。
   - `TAVILY_API_KEY`（建議）：tavily.com 的搜尋金鑰；沒設定時攻略會標示「未經上網查證」。
   - （可選）`GEMINI_MODEL` 指定優先使用的模型。

   金鑰只放這裡，不要寫進任何檔案。

## 網址

https://a0984116769-eng.github.io/nextstop-taiwan/

開啟方式：GitHub 儲存庫的 Settings → Pages，Source 選「Deploy from a branch」，分支 `main`、資料夾 `/ (root)`。

## 安裝到手機（PWA）

- **Android（Chrome）：** 打開網址後，點頁面上的「安裝」，或瀏覽器選單的「安裝應用程式」。
- **iPhone（Safari）：** 點下方的「分享」按鈕，再選「加入主畫面」。

## 自動喚醒 Supabase

Supabase 免費方案約一週沒使用就會暫停專案。`.github/workflows/supabase-keepalive.yml` 每天台灣時間 09:17 讀攻略、留言兩張資料表並計算筆數，再呼叫一次伺服器函式（故意不帶縣市，馬上回 400，不會呼叫 AI），最後寫入一次「心跳」（更新 `tw_keepalive` 表唯一的一列，見 `supabase/keepalive.sql`），只用 publishable key。曾經每 2 天只讀一筆資料，Supabase 仍寄信說活動不足，所以改成現在的做法。失敗時會開 Issue，GitHub 會寄信通知；也可以到 Actions 頁面選「Supabase 自動喚醒」→「Run workflow」手動執行。

## 攻略自動更新

`.github/workflows/guide-refresh.yml` 每週一台灣時間 10:37 檢查一次，把整理日期超過 30 天的攻略，用當初的條件（出發地、交通工具、目的地、天數、預算）重新上網搜尋、重寫，網址不變。

- 每次最多更新 6 篇（每篇約用 4 次 Tavily 搜尋與 1 次 Gemini），控制免費額度；超過 6 篇的下週接著更新。
- 伺服器函式用 `{ "regenerate_id": "<攻略編號>" }` 重新產生，30 天內已更新過的會被擋下（409），不會重複更新。
- 單篇失敗時保留原本的內容，下週再試；全部失敗或沒有搜尋金鑰時會開 Issue，GitHub 會寄信通知。
- 只使用 publishable key，不需要任何 secret。也可以到 Actions 頁面選「攻略自動更新」→「Run workflow」手動執行。

## 本機預覽

```bash
python3 -m http.server 8000
```

在儲存庫根目錄執行後，打開 http://localhost:8000/ 。

## 測試

測試不會連到真正的 Supabase，也不會呼叫 AI 或寫入資料。第一次執行：

```bash
cd tests
```

```bash
npm install
```

```bash
npx playwright install chromium
```

之後每次修改完，在 `tests` 執行：

```bash
npm test
```

| 測試檔 | 內容 |
| --- | --- |
| `e2e.test.js` | 完整流程：推薦地區、產生攻略、地圖、收藏、留言、回報、安裝設定、離線開啟 |
| `dropdowns.test.js` | 縣市、地區下拉選單與預算快選 |
| `multi-area.test.js` | 目的地地區複選：最多 5 個、移除、自己輸入、送出的資料、攻略頁顯示多個地區 |
| `origin-transport.test.js` | 出發地縣市與地區、交通工具：表單、記住上次的選擇、攻略頁的查詢條件與導航連結 |
| `features.test.js` | 等待進度、分享／轉移收藏 |
| `souvenirs.test.js` | 攻略頁的必買伴手禮卡片 |
| `download-app.test.js` | 下載 App 按鈕與各平台的安裝說明 |
| `function-guide.test.mjs` | 伺服器函式：攻略、推薦地區、出發地與交通工具、座標範圍、店名檢查、自動更新 |

截圖會存到 `tests/output/`（不放進 Git）。
