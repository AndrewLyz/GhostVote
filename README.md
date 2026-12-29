# GhostVote — 即時多輪多子題匿名投票與開票分析系統

免改程式碼、直接在網頁後台設定與控場的即時偽匿名投票系統。參與者掃碼免登入即可跨輪投票，開票後主持人可在後台進行匿名代號交叉分析與 CSV 匯出。

- **前端技術**：React 19 + TypeScript + Vite + Tailwind CSS v4 + `HashRouter`（相容 GitHub Pages SPA 路由）
- **後端與同步**：Firebase Anonymous Auth + Email/Password Admin Auth + Cloud Firestore（`runTransaction` 原子寫入）
- **領域文件**：[GLOSSARY.md](./GLOSSARY.md) · [ADR-0001 權限與隱私隔離](./docs/adr/0001-admin-auth-for-ballot-privacy.md) · [ADR-0002 票軌與統計分離](./docs/adr/0002-split-ballots-and-aggregates.md) · [ADR-0003 多活動子集合隔離](./docs/adr/0003-multi-event-subcollections.md)

---

## 頁面路由一覽

| 路由 | 用途 | 說明 |
| --- | --- | --- |
| `/#/?event=<eventId>` | 手機端投票頁 | 自動背景匿名登入，支援 `?event=<eventId>`（亦相容 `/?event=<eventId>`），未帶參數時自動載入預設（`isActive`）或最新活動 |
| `/#/results?event=<eventId>` | 投影看板頁 | 適合現場大螢幕投影：投票中顯示該活動專屬 QR Code 與即時人數；開票支援跨輪合併直條圖、懸念唱票／模擬選舉隨機唱票與開完切換各輪 |
| `/#/admin` | 主持人後台 | Firebase 主持人登入，支援多活動建立（可複製現有活動輪次）、切換預設活動、專屬 PNG/SVG QR Code、即時控場、交叉分析、CSV 匯出、模擬票數與刪除活動 |

---

## 一、Firebase Console 手動設定步驟

### 1. 建立 Firebase 專案與 Web App
1. 前往 [Firebase Console](https://console.firebase.google.com/)，點選 **Add project** 建立新專案。
2. 進入專案總覽 → 點擊 **`</>`（Web）** 圖示新增 Web App，取得 `firebaseConfig` 中的 6 組設定值（`apiKey`、`authDomain`、`projectId`、`storageBucket`、`messagingSenderId`、`appId`）。

### 2. 開啟 Authentication（匿名登入 + 主持人帳號）
1. 左側選單進入 **Build → Authentication → Get started**。
2. 在 **Sign-in method** 分頁中啟用以下兩項：
   - **Anonymous（匿名）**：開啟並儲存（供現場一般投票者自動背景登入）。
   - **Email/Password（電子郵件／密碼）**：開啟並儲存（供 `/#/admin` 主持人驗證身分，詳見 [ADR-0001](./docs/adr/0001-admin-auth-for-ballot-privacy.md)）。
3. 切換到 **Users** 分頁 → 點選 **Add user**，手動建立一組主持人 Email 與密碼（例如 `host@ghostvote.local`）。

### 3. 建立 Cloud Firestore 並發布 `firestore.rules`
1. 左側選單進入 **Build → Firestore Database → Create database**（選擇就近區域，例如 `asia-east1`，先以 Production mode 建立）。
2. 建立完成後，點擊上方 **Rules** 分頁。
3. 完整複製本專案根目錄的 [`firestore.rules`](./firestore.rules) 內容，貼上覆蓋編輯器內容後點擊 **Publish** 發布。
   - 此規則會確保一般匿名投票者**只能讀寫自己的 `ballots/{uid}`，完全無法讀取或列出他人的 `ballots`**，且無法竄改 `config/settings`。

---

## 二、本機開發與完整測試流程

### 1. 設定環境變數與啟動
```bash
cp .env.example .env
# 請編輯 .env，填入上述 Firebase 6 組金鑰與自訂的 VITE_ADMIN_PASSWORD

npm install
npm run dev
```

### 2. 測試多輪多子題投票、交叉分析與匯出 CSV
1. **初始化活動**：
   - 開啟瀏覽器前往 `http://localhost:5173/GhostVote/#/admin`。
   - 先輸入 `.env` 設定的 `VITE_ADMIN_PASSWORD`，再登入步驟 2 建立的 Firebase 主持人帳號。
   - 首次進入時點擊上方「**一鍵套用範例活動**」（或切至「題目與輪次設定」分頁自訂多輪次、子題票數、是否允許同子題重複投同一人、是否禁止跨子題投同一人，再按「儲存設定並同步至全場」）。
2. **模擬多位匿名投票者**：
   - 開啟 **2～3 個不同的無痕視窗**（或不同瀏覽器／手機），分別前往 `http://localhost:5173/GhostVote/#/`。
   - 每個視窗會自動取得獨立的匿名代號（顯示於頁尾，如 `P-A3F9`）。
   - 在第 1 輪同時選擇「🏆 最佳 MVP」與「💣 最雷戰犯」（可測試「禁止跨子題重複選同一選項」的自動鎖定效果），確認送出後畫面會鎖定並隱藏票數。
3. **切換輪次與投影看板**：
   - 另開分頁前往 `http://localhost:5173/GhostVote/#/results` 觀看投影看板。
   - 回到 `/#/admin` 控場面板點擊「**切換下一輪**」，觀察所有投票頁即時自動跳至第 2 輪。
   - 完成第 2 輪投票後，依序點選「**全部截止（鎖定）**」→「**進入統一開票**」→「**揭曉下一個子題**」，確認投影看板播放 3-2-1 倒數與長條圖動畫。
4. **交叉分析與匯出 CSV**：
   - 在 `/#/admin` 切換到「**票軌與交叉分析**」分頁。
   - 在交叉分析篩選器選擇任一輪次、子題與候選項，即時查看投給該選項的不重複參與者群體在其他子題的票數分佈。
   - 點擊「**匯出 CSV**」，下載含 UTF-8 BOM 的 `.csv` 檔案，直接以 Excel 或 Google Sheets 開啟即無亂碼。
5. **執行核心領域單元測試**：
   ```bash
   npm test
   ```

---

## 三、部署到 GitHub Pages

本專案已內建 `HashRouter`、支援 `VITE_BASE_PATH` 的 `vite.config.ts`，以及自動部署腳本 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)。

1. 將本專案推送至 GitHub Repository（預設分支為 `main`）。
2. 在 GitHub Repo 頁面進入 **Settings → Secrets and variables → Actions → New repository secret**，依序新增以下 7 個 Secrets：
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_ADMIN_PASSWORD`
3. 進入 **Settings → Pages**，將 **Source** 改為 **GitHub Actions**。
4. 推送至 `main` 或於 **Actions** 分頁手動觸發 `Deploy GhostVote to GitHub Pages` workflow，完成後即可透過 `https://<你的帳號>.github.io/<Repo名稱>/` 使用（`deploy.yml` 會自動帶入正確的 `VITE_BASE_PATH`）。
5. **別忘了將 GitHub Pages 網域加入 Firebase 授權網域**：回到 Firebase Console → **Authentication → Settings → Authorized domains**，確認 `<你的帳號>.github.io` 已在清單中。
