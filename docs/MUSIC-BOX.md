# 黑膠八音盒 · v1.8.3

船艙的黑膠唱片依序播放三首完整歌曲，最後一首結束後回到第一首：

1. Justin Bieber — Mistletoe
2. Mariah Carey — All I Want for Christmas Is You
3. Ariana Grande — Santa Tell Me

歌曲來自本次提供的音檔，以 160 kbps 立體聲 MP3 隨專案打包，不使用 SoundCloud 或外部串流播放器。八音盒保留整首歌曲；頂樓使用另外剪輯的 [Mistletoe 煙火片段](FINALE-MUSIC.md)。

## 播放方式

走近黑膠唱片，點擊或按 E 可播放／暫停。唱片右側有一顆銅色「下一首」實體按鍵，走近互動會切換歌曲並播放；提示文字顯示目前曲名與序號。最後一首之後會循環回第一首，播放與暫停只影響自己的聲音，不會替同行的人切歌。

頂樓配樂開始時，八音盒會記住目前位置並暫停，配樂結束或停止後再接續。若已手動暫停，則保持暫停。切換到其他分頁或將遊戲分頁隱藏時也會暫停，回到遊戲後接續；關閉分頁會停止播放，不保存跨重新開啟的播放位置。遊戲共用聲音開關仍控制最終輸出。

歌曲按需要載入與解碼，解碼快取只保留最近兩首，不會一開始就解碼整份歌單。瀏覽器允許播放前仍需要使用者互動；若載入失敗，可再次點唱片重試，或用右側銅鍵換下一首。

## 新增或替換歌曲

把本機音檔放入 `public/audio/music-box/`，在 `public/assets.json` 的 `musicBox.tracks` 按播放順序列出。可設定 **1–12 首**；加入第四首只需要新增檔案與一個陣列項目，不需修改播放器。以下為一首歌的設定格式：

```json
"musicBox": {
  "tracks": [
    {
      "url": "audio/music-box/mistletoe.mp3",
      "title": "Mistletoe",
      "artist": "Justin Bieber"
    }
  ],
  "volume": 0.7
}
```

`url` 相對於 `public/`，必須指向 `audio/` 內實際存在的本機 MP3、M4A、OGG 或 WAV，每檔最多 8 MiB。遠端網址、越出資料夾的路徑與符號連結會被拒絕；曲名必填，歌手可省略。`volume` 為 0–1，預設 0.7。歌單不設 `start` 或 `duration`，完整播放每首歌。

`scripts/music-box-assets.mjs` 驗證設定與音檔標頭；`scripts/build-offline.mjs` 把完整歌曲內嵌至 `開始遊玩.html`，角色工作室不重複內嵌。`scripts/check-release.mjs` 逐首比對離線成品與來源 bytes，並檢查 `dist/` 資產完整性。新增歌曲後重新建置：

```sh
npm test
npm run build
npm run check:release
```

上述檢查確認設定與打包完整性，不代表所有裝置都已實際播放或完成聆聽驗收；實際測試範圍記於 [發佈驗證紀錄](../VALIDATION.md)。
