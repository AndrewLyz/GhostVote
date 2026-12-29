# 0003 — 以 `events/{eventId}` 子集合階層隔離多場活動

Status: accepted

為支援同一套 GhostVote 部署同時管理多場活動（例如不同聚會、不同梯次或彩排測試），我們將原本單一全域文件 `config/settings` 與頂層 `ballots`、`aggregates` 集合，重構為以 `events/{eventId}` 為根節點的子集合階層：`events/{eventId}`（活動設定與狀態）、`events/{eventId}/ballots/{uid}`（該活動匿名票軌）與 `events/{eventId}/aggregates/{roundId}`（該活動各輪統計）。

## Considered Options

- **保留頂層 `ballots` / `aggregates` 並加上 `eventId` 欄位查詢**：需要為複合查詢建立額外 Firestore Index，且安全規則與刪除單一活動資料的維護成本較高，更容易發生跨活動資料誤讀。
- **為每場活動部署獨立 Firebase 專案**：隔離度最高，但每次辦活動都得重新建專案、改環境變數與重新部署，違背免改程式即可開新活動的目標。

## Consequences

- 每場活動的 `ballots` 與 `aggregates` 天然隔離，同一匿名 `uid` 可在不同活動各自獨立投票而不衝突。
- 刪除單一活動時，前端後台需批次刪除該活動底下的 `ballots` 與 `aggregates` 子集合文件後再刪除 `events/{eventId}`。
- `firestore.rules` 需同步更新為匹配 `/events/{eventId}` 及其子集合，並保留對舊版 `config/settings` 的主持人唯讀權限以支援既有活動一鍵匯入。
