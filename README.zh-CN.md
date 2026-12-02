[繁體中文](README.md) · [简体中文](README.zh-CN.md)

# 给依依的圣诞礼物 · 星间漫步版

一艘可以漫步、拆礼物、抱玩偶与飞向 B-612 的圣诞飞船。雪鸮、轻松熊、米菲兔，以及星球上的小王子和狐狸，都以柔软可爱的布偶风格陪你探索；藏在旅程里的小惊喜，留给你亲手发现。

## 下载后直接游玩

1. 下载 ZIP，先**完整解压缩**；不要在压缩包的预览窗口里直接打开。
2. 在解压后的文件夹中，双击 **`開始遊玩.html`**，用桌面浏览器打开。
3. 点画面上的登舰按钮，开始探索。音效会在这次点击后激活。

`開始遊玩.html` 是已构建的自包含单文件，游玩时**不需要 Node.js、npm、Python、本地服务器或网络连接**。想单独欣赏角色，可双击 **`角色工作室.html`**，拖动旋转、滚轮缩放，也可以切换角度和合照。

也附有使用系统默认浏览器打开游戏的快捷方式：

- macOS：`開始預覽.command`。
- Windows：`開始預覽.bat`。
- Linux：在该文件夹运行 `sh 開始預覽.sh`。

如果系统不允许运行启动脚本，直接双击 HTML 即可；不需要修改安全设置。若 HTML 被文字编辑器打开，请用「打开方式」选择浏览器。

### 设备需求

请使用支持 **WebGL2**、已激活 **GPU／硬件加速**的现代桌面浏览器，并搭配键盘与鼠标或触摸板。这是实时 3D 场景；手机触摸尚未完整适配，也不保证所有旧电脑、旧浏览器或 GPU 都能顺畅运行。若画面无法显示，可先更新浏览器、确认硬件加速已打开，再重新打开游戏。

### 从私有 GitHub 仓库 下载与分享

源代码与游玩成品存放于私有仓库：[Yu-0312/yiyi-christmas-gift](https://github.com/Yu-0312/yiyi-christmas-gift)。只有已获授权的 GitHub 帐号能打开与下载。登录后，选择 **Code → Download ZIP**，再依上面的步骤完整解压。

也可以将下载的 ZIP 直接分享给依依。收到 ZIP 的人不必拥有 GitHub 帐号，解压后即可在自己的电脑游玩；单独分享私有仓库网址则仍需要帐号授权。

## 给依依的小提示

登舰后先拖动画面看看四周，用 **WASD／方向键**走近礼物、玩偶或有微光的物品，再按 **E** 或点击互动。控制台中央藏着一张星图，走近它，就能开始前往 B-612 的旅程；舷窗与舱门手轮也各有一段风景等你发现。

降落后，你会用第一人称亲自走在小径与草地上。留意身边的地标，和狐狸聊聊；想回顾线索时，按 **N** 翻开「**星间手记**」。手记会随经历写下几句话，方向留给你慢慢体会。想回飞船时，沿路回到降落小径旁，走近发光的信标再互动即可。

## 这一版的内容

- **六个玩偶**：两只米菲兔、两只轻松熊与两只雪鸮。雪鸮依实物照片，将心形面盘改为连续白脸，补上灰色羽斑、短翅与深灰小脚；轻松熊保留圆脸、奶油色口鼻与软胖短身，搭配毛绒布面。走近后可拆盒、抱起玩偶，欣赏呼吸与歪头的小动作。
- **小王子精修**：圆润脸颊、贴合布面的雾面刺绣小眼、淡眉弧、微凸鼻头、柔和微笑与淡腮红；金发分成圆厚发束，围巾、袖口和钮扣补上细缝线。
- **B-612 漫步**：小王子与狐狸陪伴着分层玫瑰、玻璃罩、草地、岩层、火山、池塘、小屋和夕阳椅。从船内星图启程，降落后亲自步行，透过狐狸对话、地标和诗意手记逐步展开故事。
- **圣诞生活舱**：分层树枝、缎带、吊球、树裙，以及可点击的「给依依」圣诞卡。床枕与沙发补上饱满曲面、滚边和垂落织毯；抽屉有实际内腔、滑轨与圆弧拉手，热可可则细修杯壁、杯口、把手、棉花糖与陶瓷饼干盘。
- **船上的小发现**：拆盒特效、摇树掉铃铛、失重、抽屉、唱片机、床铺，以及从舱门手轮前往的顶楼温室；走近舷窗，也能欣赏舱外的飞船与星空。

原始 ZIP 没有 `.glb` 或 `.spz` 模型档；本版角色与星球仍由本地程序几何创建，尚未导入 Tripo 或其他 AI 生成的 3D 模型。Spark 保留用于粒子与爆炸效果；音效由 Web Audio 合成。

## 操作

| 按键或动作 | 功能 |
| --- | --- |
| 拖动画面 | 在船舱与星球上环顾四周 |
| WASD／方向键 | 行走；Shift 快走 |
| J／L、I／K | 用键盘左右转头、抬头低头 |
| E／点击 | 走近物品或角色后互动；E 作用于光标提示的目标；锁定鼠标时使用中央准星 |
| C | 船舱内下蹲／站立 |
| F | 船舱内切换鼠标锁定的沉浸环顾；Esc 释放鼠标 |
| G／走近树顶星星互动 | 开关船舱失重；关闭后铃铛挂回树上 |
| 走近圣诞树互动 | 摇树，让铃铛掉落 |
| 控制台中央星图 | 走近后互动，启程前往 B-612 |
| N／星间手记 | 在星球上翻开或收起手记，回顾探索线索 |
| 降落小径旁的信标 | 走近后互动，呼唤飞船并返回 |
| 舷窗／舱门手轮 | 走近后互动，发现舱外星空或顶楼温室 |
| 舱外拖动／滚轮 | 环绕观察／缩放；WASD 加 Q／Z 可飞行 |
| Esc | 收起手记、操作说明或对话；也可点对话中的「继续探索」 |

近距离互动是旅程的一部分：看见喜欢的物品，就走过去看看。探索完成后，可以从手记选择「再走一段新的旅程」重新体验星球故事。

## 语言

游戏与角色工作室都可随时切换简体中文、繁体中文；起始画面与游戏顶列都有清楚标示的语言按钮。探索手记、提示字幕、圣诞卡与场景中的中文会同步切换，**不会重设游戏进度**。

首次打开默认为繁体，之后会记住语言偏好。网址加上 `#tw` 可指定繁体，加上 `#cn` 可指定简体，并优先于已记住的选择。切换时网址也会更新；若本地文件的浏览器存储空间受限，可以保留带有 `#tw` 或 `#cn` 的网址，或下次打开时再加上对应标记。

## 修改与构建

源代码与已构建的游玩成品放在同一层文件夹：

| 文件或文件夹 | 说明 |
| --- | --- |
| `src/` | 场景、玩偶、星球、音效与互动源代码 |
| `public/` | 地球贴图与素材设置 |
| `開始遊玩.html` | 自包含单文件游戏，直接双击打开 |
| `角色工作室.html` | 自包含单文件角色工作室，直接双击打开 |
| `dist/` | 可用静态服务器预览／部署的构建成品 |
| `index.html` | 网页界面 |
| `model-studio.html` | 角色工作室 |
| `tests/` | 步行、碰撞、探索流程与简繁切换的自动化测试 |
| `package.json` | 套件与开发指令 |
| `package-lock.json` | 锁定的套件版本 |
| `start_preview.py` | 本地预览启动程序 |
| `開始預覽.command` | macOS 启动脚本 |
| `開始預覽.bat` | Windows 启动脚本 |
| `開始預覽.sh` | Linux 启动脚本 |
| `先讀我.txt` | 给依依的简短打开说明 |
| `先读我.txt` | 给依依的简体中文说明 |
| `README.zh-CN.md` | 简体中文项目说明 |
| `scripts/build-docs.mjs` | 产生简体说明，保留代码、网址与实际文件名 |

开发环境需要 Node.js 20.19 以上的 20.x，或 22.12 以上版本，以及 npm。在项目文件夹运行：

```bash
npm ci
npm run dev
```

依终端显示的网址打开开发预览。完成修改后运行：

```bash
npm run build
npm test
npm run check:release
```

`npm run build` 会更新 `dist/`，并在项目根目录产生 `開始遊玩.html` 与 `角色工作室.html` 两个自包含单文件。分享修改后的版本前，请重新构建，让成品与源代码一致。

`npm test` 使用 Node 内置测试工具检查探索顺序、跳关防护、物品状态、重玩与简繁切换；不等同于浏览器视觉测试。

文档以 `README.md` 与 `先讀我.txt` 为来源；`node scripts/build-docs.mjs` 会使用与游戏相同的转换器产生 `README.zh-CN.md` 与 `先读我.txt`。代码、链接网址及实际文件名会保持原样，避免说明中的打开路径失效。

主要源代码：`src/plush.js` 制作玩偶，`src/story-characters.js` 制作小王子与狐狸，`src/roseplanet.js` 制作星球，`src/quest.js` 管理探索状态，`src/main.js` 管理旅程与互动。技术使用 Vite、Three.js、Spark 与 Web Audio。

详细实测范围与限制见 [发布验证纪录](VALIDATION.md)。GitHub Actions 会对 Windows、macOS、Linux 运行相同构建与静态检查。

## 模型工作流

[雪鸮建模参考图](docs/model-references/snowy-owl-reference.png) 已由内置 imagegen 依用户照片制作，**不是已导入游戏的 3D 模型**。曾将参考图上传至腾讯官方 Hunyuan3D Space 尝试免费生成，但任务所需 GPU 时间超过免费方案上限，服务要求 Hugging Face PRO，因此未取得 GLB。目前 `public/assets.json` 的 `models` 为空，出货的游戏与工作室仍使用本地进程精修模型；之后可用自制或有权使用的 GLB 替换指定玩偶。

先准备自包含、未使用 Draco／Meshopt／KTX2 外部解码器的 GLB，并确认输出文件夹存在，再运行：

```bash
npm run prepare:model -- input.glb public/models/owl.glb 40000
```

工具会整理网格、尝试减面，将法线贴图保留为无损 PNG，其他贴图转成最长边不超过 1024 的 WebP，输出不依赖外部解码器的自包含 GLB。工具禁止覆写来源或既有输出。**40,000 三角形与约 2–3 MB 是目标，不是保证**；处理后仍须目视对照原模型，检查眼睛、嘴巴、轮廓与材质，再到工作室和船舱确认效果。

在 `public/assets.json` 声明需要替换的礼盒索引，例如：

```json
{
  "splat": null,
  "models": {
    "3": { "url": "models/owl.glb", "height": 0.5, "yaw": 0 }
  }
}
```

索引 `0` 或 `3` 是雪鸮、`1` 是轻松熊、`2` 是米菲兔；`4`、`5` 分别是另一只轻松熊与米菲兔。`height` 设置模型高度，`yaw` 是以**弧度**表示的水平转角。只填入实际存在的文件，网址相对于 `public/`；工作室会共用这些模型。

```bash
npm run check:models
npm run build
npm run check:release
```

检查通过并构建后，每个声明的 GLB 都会嵌入两个脱机 HTML，不需在游玩时另行下载模型。这些检查确认资源格式与打包完整性，无法代替造型与游玩画面的目视验收。

## 高级备用：用 Python 预览 dist

一般游玩不需要这一步。若要检查静态网站版本，电脑已安装 Python 3 时，可在项目文件夹运行：

```bash
python3 start_preview.py
```

Windows 可使用 `py -3 start_preview.py`。它会在本地启动服务器并打开浏览器；游玩时保留终端窗口，结束后按 **Ctrl+C** 关闭。

若想指定连接端口，也可运行：

```bash
python3 -m http.server --bind 127.0.0.1 --directory dist 8080
```

再打开 [本地游戏](http://127.0.0.1:8080) 或 [本地角色工作室](http://127.0.0.1:8080/model-studio.html)。`dist/index.html` 和根目录的开发用 `index.html` 需要服务器；可直接双击的入口是 **`開始遊玩.html`**。

## 参考与素材

- 基础项目：用户提供的「給依依的聖誕禮物.zip」，以及粉丝群分享的深空圣诞飞船提示词与[工作流程保存库](https://github.com/gcz123123/douyin-3d-web-production)。
- 模型制作与处理参考：[腾讯官方 Hunyuan3D-2.1 Space](https://huggingface.co/spaces/tencent/Hunyuan3D-2.1)、[glTF Transform 官方文档](https://gltf-transform.dev/)。前者可供后续建模流程参考，本版未导入其生成模型；后者用于本项目 GLB 整理工具。
- 星球与探索构想：[Sac 的实际教学文章](https://x.com/i/article/2110601994578866176)、[原作展示](https://x.com/Saccc_c/status/2109962425512734739)；参考其构想，重新制作本礼物的场景与流程。
- 米菲兔造型：[Bon Ton Toys 经典橘色连衣裙米菲兔](https://www.bontontoys.com/products/miffy-dutch-orange-dress-24-cm-9-5-orange)。
- 轻松熊造型：[San-X 官方商品数据 PDF](https://www.san-x.co.jp/release/25.08-01_RK_NUIGURIMIzakka.pdf)。雪鸮依用户提供的白色猫头鹰照片制作；角色原始设计属其原作者。
- 小王子布偶细节：[Le Petit Prince 官方 Barrado 布偶介绍](https://www.lepetitprince.com/en/new-products-from-our-licensees/an-adorable-new-little-prince-plush-from-barrado/)、[Enesco 官方授权布偶](https://shop.enesco.fr/products/peluche-le-petit-prince-le-petit-prince)；以进程化几何重新制作本项目角色。
- 地球贴图：沿用原项目 `public/textures/earth/` 内素材；原项目注记为 NASA Blue Marble／Black Marble 衍生贴图，取自 Three.js 范例。

### 本次造型参考

雪鸮参考 [Aurora 雪鸮玩偶](https://auroragift.com/products/31134) 的白色毛绒轮廓、面盘、短翅和眼睛比例；小王子参考 [官方介绍的 Barrado 玩偶](https://www.lepetitprince.com/en/new-products-from-our-licensees/an-adorable-new-little-prince-plush-from-barrado/) 的柔和五官与服装形象。仅作造型研究，项目未收录这些网站的照片或模型。
