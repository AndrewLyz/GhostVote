# 0002 — 分離個人選票軌跡（`ballots`）與彙總統計（`aggregates`）

Status: accepted

系統同時需要兩項彼此衝突的能力：開票前與開票後都要能即時顯示投票人數與長條圖統計，但一般投票者與投影看板不得存取任何個人 `ballots/{uid}` 以維持匿名隱私。我們決定將資料拆分為 `ballots/{uid}`（個人跨輪多子題票軌，僅本人與主持人可讀）與 `aggregates/{roundId}`（去識別化的各輪累計票數與投票人數，公開可讀），並於投票送出時透過單一 Firestore `runTransaction` 同時寫入與原子累加。

## Considered Options

- **僅存 `ballots/{uid}`，由前端即時加總**：會迫使投票頁與投影頁讀取所有人的 `ballots`，直接破壞匿名隱私，且讀取成本隨投票人數線性放大。
- **透過 Cloud Functions 觸發器非同步更新 `aggregates`**：可降低前端邏輯，但需要 Firebase Blaze 計費方案與後端部署維護，不符合免費靜態部署需求。

## Consequences

- 投票送出的 Firestore `runTransaction` 與 `firestore.rules` 必須嚴格校驗每次送出對 `aggregates/{roundId}` 的增量合法性，防止惡意寫入灌票。
- 「重置票數」需同時清空 `ballots` 與 `aggregates` 兩個集合，以確保票軌與統計完全一致。
