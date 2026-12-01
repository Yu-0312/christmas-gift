# 發佈驗證紀錄

## 可重現檢查

```sh
npm ci
npm test
npm run build
npm run check:release
```

GitHub Actions 會在 Windows、macOS、Linux 的 Node.js 22 環境執行上述流程。
這是原始碼建置與資源完整性檢查，不等於三平台瀏覽器實機測試。

## 瀏覽器實測

2026-12-02，macOS 上的內嵌瀏覽器：以本機 HTTP 載入實際單檔成品，
透過 Content-Security-Policy 禁止外部資源與 fetch 連線；圖片與字型僅允許內嵌 data URL，Worker 僅允許 Blob/data。

- 主遊戲成功顯示飛船與地球、啟動音效、拆開六個禮盒並播放特效。
- 星間旅行可抵達星球，探索手記從第一步開始，未直接顯示彩蛋。
- 角色工作室可切換星球合照，小王子與狐狸正常載入。
- 以上頁面未出現瀏覽器 console error 或 warning。
- 8 項探索流程測試通過，包含順序、跳關防護、物品狀態及重玩。

自動化瀏覽器安全政策不允許開啟 file://，因此尚未完成直接雙擊 HTML 的瀏覽器實測。
單檔成品已將程式、WASM、貼圖、字型與設定內嵌，設計為可直接雙擊開啟；
仍需由收件人在實際電腦上驗證。Windows／Linux 的桌面瀏覽器與手機觸控未實測。

需現代桌面瀏覽器、WebGL2 與 GPU 加速，無法保證所有舊設備均能執行。
若特定瀏覽器限制本機檔案功能，可使用 README 的本機 HTTP 預覽備用方法。
