# 聯機角色模型接入

目前男孩／女孩使用使用者提供的 v2.1 模型，來源為 `christmas-gift-avatars-v2.1.zip` 與內容一致的 `coop-avatars-v2.1.patch`。本次保留兩份來源程式的造型與選角設計；後續替換模型時保持以下介面，聯機流程便不需要跟著改動。

## 座標與尺寸

- 單位為公尺，`+Y` 向上、`+Z` 為角色正面。
- 根節點原點位於角色站立時兩腳之間的地面，腳底 `y = 0`。
- 站姿視線高 `1.66 m`，頭髮頂部約 `1.84 m`；男、女角色採相同尺度。
- 聯機層控制根節點的 `position`、`quaternion`、`scale`。模型動畫只動內部節點，不修改根節點的世界位置、朝向或縮放。
- 現有坐姿沿用同一地面原點，椅面參考高約 `0.42 m`、坐姿視線約 `1.25 m`。接入不同骨架時須確認雙腳、座面和視線仍與場景接合。

## 模型 API

```js
import {
  createCoopAvatar,
  animateCoopAvatar,
  disposeCoopAvatar,
} from '../src/co-op-avatar.js';

const avatar = createCoopAvatar('girl'); // 'boy' 或 'girl'
scene.add(avatar);

// 外層先套用聯機位置／朝向，再更新內部姿態。
animateCoopAvatar(avatar, {
  time: performance.now() / 1000, // 秒
  speed: 1.5,                     // 公尺／秒；0 為站立
  seated: false,
  wave: false,
});

disposeCoopAvatar(avatar);
```

`createCoopAvatar(style)` 同步回傳 `THREE.Group`；未知 style 回退為 `boy`。如果正式模型改用非同步 GLB 載入，請先載入並快取，再由此工廠建立實例，或由外層保留暫用角色直到模型就緒。

`animateCoopAvatar` 包含走路擺臂、呼吸、坐姿、揮手。每幀傳入完整狀態；`wave` 可與 `seated` 同時使用。自製骨架可以使用自己的動畫，但要保留此呼叫介面及根節點契約。

## 骨架與所有權

目前 `root.userData.rig` 暴露 `hips`、`torso`、`head`，以及左右各一組 `Arm`、`Forearm`、`Leg`、`Shin`、`Foot`（例如 `leftArm`、`rightShin`）。另有 `style`、`eyeHeight`、`height`、`seatHeight`、`seatedEyeHeight`、`disposed`。沿用現有動畫器時需提供這些節點；若改用 GLB 的骨架／AnimationMixer，請在模型模組內完成對應，不讓聯機程式依賴 GLB 的骨骼名稱。

每個玩家使用獨立模型實例。`disposeCoopAvatar` 可重複呼叫，只釋放工廠擁有的幾何、材質與貼圖，並將角色移出場景；不能遍歷後任意釋放其他角色或外部掛載物共用的資源。替換成共用 GLB 資源時，應使用獨立材質或引用計數處理生命週期。

## 與聯機資料的邊界

聯機只傳角色款式和姿態資料，不傳 Three.js 物件、骨架或模型檔。現有款式識別固定為 `boy`／`girl`；自製模型可直接對應這兩個識別。新增識別需要同步更新選角介面和伺服器允許清單。

畫面中的角色模型不決定玩家碰撞、互動距離或物品所有權；這些仍由遊戲和房間狀態處理。更換外觀時不要把共用禮物狀態搬入模型模組。

## 替換後檢查

執行 `node --test tests/co-op-avatar.test.mjs`，再在實際遊戲確認正面、背面、行走、坐姿、揮手及兩名玩家同時出現。現有測試檢查有限幾何、地面／視線高度、動畫不移動根節點，以及釋放一個角色不損壞另一個角色；其中面數上限是暫用模型的預算，正式模型可在實測效能後調整。
