[繁體中文](README.md) · [简体中文](README.zh-CN.md)

# 給依依的聖誕禮物 · 星間漫步版

一艘可以漫步、拆禮物、抱玩偶與飛向 B-612 的聖誕飛船。雪鴞、輕鬆熊、米菲兔，以及星球上的小王子和狐狸，都以柔軟可愛的布偶風格陪妳探索；藏在旅程裡的小驚喜，留給妳親手發現。

## 下載後直接遊玩

1. 下載 ZIP，先**完整解壓縮**；不要在壓縮檔的預覽視窗裡直接開啟。
2. 在解壓後的資料夾中，雙擊 **`開始遊玩.html`**，用桌面瀏覽器開啟。
3. 點畫面上的登艦按鈕，開始探索。音效會在這次點擊後啟用。

`開始遊玩.html` 是已建置的自包含單檔，遊玩時**不需要 Node.js、npm、Python、本機伺服器或網路連線**。想單獨欣賞角色，可雙擊 **`角色工作室.html`**，拖曳旋轉、滾輪縮放，也可以切換角度和合照。

也附有使用系統預設瀏覽器開啟遊戲的捷徑：

- macOS：`開始預覽.command`。
- Windows：`開始預覽.bat`。
- Linux：在該資料夾執行 `sh 開始預覽.sh`。

如果系統不允許執行啟動腳本，直接雙擊 HTML 即可；不需要修改安全設定。若 HTML 被文字編輯器開啟，請用「開啟方式」選擇瀏覽器。

### 裝置需求

請使用支援 **WebGL2**、已啟用 **GPU／硬體加速**的現代桌面瀏覽器，並搭配鍵盤與滑鼠或觸控板。這是即時 3D 場景；手機觸控尚未完整適配，也不保證所有舊電腦、舊瀏覽器或 GPU 都能順暢執行。若畫面無法顯示，可先更新瀏覽器、確認硬體加速已開啟，再重新開啟遊戲。

### 從私人 GitHub 下載與分享

原始碼與遊玩成品存放於私人儲存庫：[Yu-0312/yiyi-christmas-gift](https://github.com/Yu-0312/yiyi-christmas-gift)。只有已獲授權的 GitHub 帳號能開啟與下載。登入後，選擇 **Code → Download ZIP**，再依上面的步驟完整解壓。

也可以將下載的 ZIP 直接分享給依依。收到 ZIP 的人不必擁有 GitHub 帳號，解壓後即可在自己的電腦遊玩；單獨分享私人儲存庫網址則仍需要帳號授權。

## 給依依的小提示

登艦後先拖動畫面看看四周，用 **WASD／方向鍵**走近禮物、玩偶或有微光的物件，再按 **E** 或點擊互動。控制台中央藏著一張星圖，走近它，就能開始前往 B-612 的旅程；舷窗與艙門手輪也各有一段風景等妳發現。

降落後，妳會用第一人稱親自走在小徑與草地上。留意身邊的地標，和狐狸聊聊；想回顧線索時，按 **N** 翻開「**星間手記**」。手記會隨經歷寫下幾句話，方向留給妳慢慢體會。想回飛船時，沿路回到降落小徑旁，走近發光的信標再互動即可。

## 這一版的內容

- **六個玩偶**：兩隻米菲兔、兩隻輕鬆熊與兩隻雪鴞。雪鴞依實物照片，將心形面盤改為連續白臉，補上灰色羽斑、短翅與深灰小腳；輕鬆熊保留圓臉、奶油色口鼻與軟胖短身，搭配毛絨布面。走近後可拆盒、抱起玩偶，欣賞呼吸與歪頭的小動作。
- **小王子精修**：圓潤臉頰、貼合布面的霧面刺繡小眼、淡眉弧、微凸鼻頭、柔和微笑與淡腮紅；金髮分成圓厚髮束，圍巾、袖口和鈕扣補上細縫線。
- **B-612 漫步**：小王子與狐狸陪伴著分層玫瑰、玻璃罩、草地、岩層、火山、池塘、小屋和夕陽椅。從船內星圖啟程，降落後親自步行，透過狐狸對話、地標和詩意手記逐步展開故事。
- **聖誕生活艙**：分層樹枝、緞帶、吊球、樹裙，以及可點擊的「給依依」聖誕卡。床枕與沙發補上飽滿曲面、滾邊和垂落織毯；抽屜有實際內腔、滑軌與圓弧拉手，熱可可則細修杯壁、杯口、把手、棉花糖與陶瓷餅乾盤。
- **船上的小發現**：拆盒特效、搖樹掉鈴鐺、失重、抽屜、唱片機、床鋪，以及從艙門手輪前往的頂樓溫室；走近舷窗，也能欣賞艙外的飛船與星空。

原始 ZIP 沒有 `.glb` 或 `.spz` 模型檔；本版角色與星球仍由本機程式幾何建立，尚未導入 Tripo 或其他 AI 生成的 3D 模型。Spark 保留用於粒子與爆炸效果；音效由 Web Audio 合成。

## 操作

| 按鍵或動作 | 功能 |
| --- | --- |
| 拖動畫面 | 在船艙與星球上環顧四周 |
| WASD／方向鍵 | 行走；Shift 快走 |
| J／L、I／K | 用鍵盤左右轉頭、抬頭低頭 |
| E／點擊 | 走近物件或角色後互動；E 作用於游標提示的目標；鎖定滑鼠時使用中央準星 |
| C | 船艙內下蹲／站立 |
| F | 船艙內切換滑鼠鎖定的沉浸環顧；Esc 釋放滑鼠 |
| G／走近樹頂星星互動 | 開關船艙失重；關閉後鈴鐺掛回樹上 |
| 走近聖誕樹互動 | 搖樹，讓鈴鐺掉落 |
| 控制台中央星圖 | 走近後互動，啟程前往 B-612 |
| N／星間手記 | 在星球上翻開或收起手記，回顧探索線索 |
| 降落小徑旁的信標 | 走近後互動，呼喚飛船並返回 |
| 舷窗／艙門手輪 | 走近後互動，發現艙外星空或頂樓溫室 |
| 艙外拖曳／滾輪 | 環繞觀察／縮放；WASD 加 Q／Z 可飛行 |
| Esc | 收起手記、操作說明或對話；也可點對話中的「繼續探索」 |

近距離互動是旅程的一部分：看見喜歡的物件，就走過去看看。探索完成後，可以從手記選擇「再走一段新的旅程」重新體驗星球故事。

## 語言

遊戲與角色工作室都可隨時切換簡體中文、繁體中文；起始畫面與遊戲頂列都有清楚標示的語言按鈕。探索手記、提示字幕、聖誕卡與場景中的中文會同步切換，**不會重設遊戲進度**。

首次開啟預設為繁體，之後會記住語言偏好。網址加上 `#tw` 可指定繁體，加上 `#cn` 可指定簡體，並優先於已記住的選擇。切換時網址也會更新；若本機檔案的瀏覽器儲存空間受限，可以保留帶有 `#tw` 或 `#cn` 的網址，或下次開啟時再加上對應標記。

## 修改與建置

原始碼與已建置的遊玩成品放在同一層資料夾：

| 檔案或資料夾 | 說明 |
| --- | --- |
| `src/` | 場景、玩偶、星球、音效與互動原始碼 |
| `public/` | 地球貼圖與素材設定 |
| `開始遊玩.html` | 自包含單檔遊戲，直接雙擊開啟 |
| `角色工作室.html` | 自包含單檔角色工作室，直接雙擊開啟 |
| `dist/` | 可用靜態伺服器預覽／部署的建置成品 |
| `index.html` | 網頁介面 |
| `model-studio.html` | 角色工作室 |
| `tests/` | 步行、碰撞、探索流程與簡繁切換的自動化測試 |
| `package.json` | 套件與開發指令 |
| `package-lock.json` | 鎖定的套件版本 |
| `start_preview.py` | 本機預覽啟動程式 |
| `開始預覽.command` | macOS 啟動檔 |
| `開始預覽.bat` | Windows 啟動檔 |
| `開始預覽.sh` | Linux 啟動檔 |
| `先讀我.txt` | 給依依的簡短開啟說明 |
| `先读我.txt` | 給依依的簡體中文說明 |
| `README.zh-CN.md` | 簡體中文專案說明 |
| `scripts/build-docs.mjs` | 產生簡體說明，保留程式碼、網址與實際檔名 |

開發環境需要 Node.js 20.19 以上的 20.x，或 22.12 以上版本，以及 npm。在專案資料夾執行：

```bash
npm ci
npm run dev
```

依終端機顯示的網址開啟開發預覽。完成修改後執行：

```bash
npm run build
npm test
npm run check:release
```

`npm run build` 會更新 `dist/`，並在專案根目錄產生 `開始遊玩.html` 與 `角色工作室.html` 兩個自包含單檔。分享修改後的版本前，請重新建置，讓成品與原始碼一致。

`npm test` 使用 Node 內建測試工具檢查探索順序、跳關防護、物品狀態、重玩與簡繁切換；不等同於瀏覽器視覺測試。

文件以 `README.md` 與 `先讀我.txt` 為來源；`node scripts/build-docs.mjs` 會使用與遊戲相同的轉換器產生 `README.zh-CN.md` 與 `先读我.txt`。程式碼、連結網址及實際檔名會保持原樣，避免說明中的開啟路徑失效。

主要原始碼：`src/plush.js` 製作玩偶，`src/story-characters.js` 製作小王子與狐狸，`src/roseplanet.js` 製作星球，`src/quest.js` 管理探索狀態，`src/main.js` 管理旅程與互動。技術使用 Vite、Three.js、Spark 與 Web Audio。

詳細實測範圍與限制見 [發佈驗證紀錄](VALIDATION.md)。GitHub Actions 會對 Windows、macOS、Linux 執行相同建置與靜態檢查。

## 模型工作流

[雪鴞建模參考圖](docs/model-references/snowy-owl-reference.png) 已由內建 imagegen 依使用者照片製作，**不是已匯入遊戲的 3D 模型**。曾將參考圖上傳至騰訊官方 Hunyuan3D Space 嘗試免費生成，但任務所需 GPU 時間超過免費方案上限，服務要求 Hugging Face PRO，因此未取得 GLB。目前 `public/assets.json` 的 `models` 為空，出貨的遊戲與工作室仍使用本機程序精修模型；之後可用自製或有權使用的 GLB 替換指定玩偶。

先準備自包含、未使用 Draco／Meshopt／KTX2 外部解碼器的 GLB，並確認輸出資料夾存在，再執行：

```bash
npm run prepare:model -- input.glb public/models/owl.glb 40000
```

工具會整理網格、嘗試減面，將法線貼圖保留為無損 PNG，其他貼圖轉成最長邊不超過 1024 的 WebP，輸出不依賴外部解碼器的自包含 GLB。工具禁止覆寫來源或既有輸出。**40,000 三角形與約 2–3 MB 是目標，不是保證**；處理後仍須目視對照原模型，檢查眼睛、嘴巴、輪廓與材質，再到工作室和船艙確認效果。

在 `public/assets.json` 宣告需要替換的禮盒索引，例如：

```json
{
  "splat": null,
  "models": {
    "3": { "url": "models/owl.glb", "height": 0.5, "yaw": 0 }
  }
}
```

索引 `0` 或 `3` 是雪鴞、`1` 是輕鬆熊、`2` 是米菲兔；`4`、`5` 分別是另一隻輕鬆熊與米菲兔。`height` 設定模型高度，`yaw` 是以**弧度**表示的水平轉角。只填入實際存在的檔案，網址相對於 `public/`；工作室會共用這些模型。

```bash
npm run check:models
npm run build
npm run check:release
```

檢查通過並建置後，每個宣告的 GLB 都會嵌入兩個離線 HTML，不需在遊玩時另行下載模型。這些檢查確認資源格式與打包完整性，無法代替造型與遊玩畫面的目視驗收。

## 進階備用：用 Python 預覽 dist

一般遊玩不需要這一步。若要檢查靜態網站版本，電腦已安裝 Python 3 時，可在專案資料夾執行：

```bash
python3 start_preview.py
```

Windows 可使用 `py -3 start_preview.py`。它會在本機啟動伺服器並開啟瀏覽器；遊玩時保留終端機視窗，結束後按 **Ctrl+C** 關閉。

若想指定連接埠，也可執行：

```bash
python3 -m http.server --bind 127.0.0.1 --directory dist 8080
```

再開啟 [本機遊戲](http://127.0.0.1:8080) 或 [本機角色工作室](http://127.0.0.1:8080/model-studio.html)。`dist/index.html` 和根目錄的開發用 `index.html` 需要伺服器；可直接雙擊的入口是 **`開始遊玩.html`**。

## 參考與素材

- 基礎專案：使用者提供的「給依依的聖誕禮物.zip」，以及粉絲群分享的深空聖誕飛船提示詞與[工作流程儲存庫](https://github.com/gcz123123/douyin-3d-web-production)。
- 模型製作與處理參考：[騰訊官方 Hunyuan3D-2.1 Space](https://huggingface.co/spaces/tencent/Hunyuan3D-2.1)、[glTF Transform 官方文件](https://gltf-transform.dev/)。前者可供後續建模流程參考，本版未導入其生成模型；後者用於本專案 GLB 整理工具。
- 星球與探索構想：[Sac 的實際教學文章](https://x.com/i/article/2110601994578866176)、[原作展示](https://x.com/Saccc_c/status/2109962425512734739)；參考其構想，重新製作本禮物的場景與流程。
- 米菲兔造型：[Bon Ton Toys 經典橘色洋裝米菲兔](https://www.bontontoys.com/products/miffy-dutch-orange-dress-24-cm-9-5-orange)。
- 輕鬆熊造型：[San-X 官方商品資料 PDF](https://www.san-x.co.jp/release/25.08-01_RK_NUIGURIMIzakka.pdf)。雪鴞依使用者提供的白色貓頭鷹照片製作；角色原始設計屬其原作者。
- 小王子布偶細節：[Le Petit Prince 官方 Barrado 布偶介紹](https://www.lepetitprince.com/en/new-products-from-our-licensees/an-adorable-new-little-prince-plush-from-barrado/)、[Enesco 官方授權布偶](https://shop.enesco.fr/products/peluche-le-petit-prince-le-petit-prince)；以程序化幾何重新製作本專案角色。
- 地球貼圖：沿用原專案 `public/textures/earth/` 內素材；原專案註記為 NASA Blue Marble／Black Marble 衍生貼圖，取自 Three.js 範例。

### 本次造型參考

雪鴞參考 [Aurora 雪鴞玩偶](https://auroragift.com/products/31134) 的白色毛絨輪廓、面盤、短翅和眼睛比例；小王子參考 [官方介紹的 Barrado 玩偶](https://www.lepetitprince.com/en/new-products-from-our-licensees/an-adorable-new-little-prince-plush-from-barrado/) 的柔和五官與服裝形象。僅作造型研究，專案未收錄這些網站的照片或模型。
