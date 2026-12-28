# 0001 — 後台採前端密碼搭配 Firebase Email/Password 驗證以強制隔離選票隱私

Status: accepted

一般投票者使用 Firebase Anonymous Auth 進行偽匿名投票，且系統要求在資料庫層級（`firestore.rules`）絕對禁止一般投票者讀取他人的 `ballots/{uid}` 或竄改 `config/settings`。由於 Firestore Security Rules 無法驗證純前端環境變數（`VITE_ADMIN_PASSWORD`），我們決定在 `/admin` 保留 `VITE_ADMIN_PASSWORD` 作為快速入口門檻，同時搭配 Firebase Email/Password 主持人帳號登入，並在 `firestore.rules` 中以非匿名之 Email/Password 身分（`sign_in_provider == 'password'`）作為主持人授權依據。

## Considered Options

- **純前端 `VITE_ADMIN_PASSWORD` + 全匿名 Auth**：設定最簡單，但 Firestore Rules 無法區分主持人與一般投票者，勢必得開放全體匿名使用者讀取 `ballots` 與寫入 `config/settings`，違反隱私隔離原則。
- **Firebase Custom Claims + 後端 Admin SDK**：權限控管最細，但需要額外部署 Cloud Functions 或後端服務，違反本專案純前端靜態部署至 GitHub Pages 的架構目標。

## Consequences

- 專案初始化時，主持人需於 Firebase Console 手動開啟 Email/Password 登入並建立一組主持人帳號（步驟記錄於 `README.md`）。
- 資料庫層可嚴格保證：匿名投票者只能讀寫自己的 `ballots/{uid}`，且完全無法列出他人選票或修改活動設定。
