// The story advances only through these four object interactions. Camera moves,
// revisiting the planet, and gift resets deliberately are not quest actions.
export const QUEST_STAGES = ['meet-fox', 'find-can', 'fill-can', 'water-rose', 'complete'];
const TARGETS = ['fox', 'can', 'spring', 'rose'];
const ITEMS = ['none', 'none', 'empty-can', 'water-can', 'none'];

export function createQuestState() {
  return { stage: 'meet-fox', item: 'none', complete: false };
}

export function reduceQuest(current, action) {
  if (action?.type === 'reset') return createQuestState();
  const step = QUEST_STAGES.indexOf(current.stage);
  if (action?.type !== 'interact' || step < 0 || step >= TARGETS.length || action.target !== TARGETS[step]) return current;
  const next = step + 1;
  return { stage: QUEST_STAGES[next], item: ITEMS[next], complete: next === TARGETS.length };
}

const PAGES = {
  'meet-fox': {
    title: '一位新朋友', objective: '和玫瑰旁的狐狸打個招呼',
    clue: '牠抬起了頭，像是有話想告訴妳。',
    target: 'fox', focus: '靠近狐狸', marker: '狐狸 · 點擊交談', item: '隨身物品：空空的雙手',
  },
  'find-can': {
    title: '狐狸的小請託', objective: '到小屋旁，找找那只水壺',
    clue: '「玫瑰今天還沒喝水。小屋旁，應該有一只水壺。」',
    target: 'can', focus: '看看小屋', marker: '水壺 · 點擊拿起', item: '隨身物品：空空的雙手',
  },
  'fill-can': {
    title: '帶上一點清晨', objective: '帶著水壺，到池邊的泉眼裝水',
    clue: '水壺輕輕的。池邊傳來細細的流水聲。',
    target: 'spring', focus: '看看泉邊', marker: '泉眼 · 點擊裝水', item: '隨身物品：一只空水壺',
  },
  'water-rose': {
    title: '回到她的身旁', objective: '把清泉，輕輕澆在玫瑰根旁',
    clue: '水已經盛好了。那朵玫瑰，還在原來的地方等妳。',
    target: 'rose', focus: '回到玫瑰', marker: '玫瑰 · 點擊澆水', item: '隨身物品：裝滿清泉的水壺',
  },
  complete: {
    title: '妳讓這顆星亮了起來', objective: '謝謝妳，照顧了這朵玫瑰',
    clue: '有些心意，藏在願意為彼此停留的時間裡。',
    target: 'rose', focus: '陪玫瑰待一會', marker: '', item: '旅途紀念：一段一起照顧玫瑰的時光',
  },
};

export function questPage(current) { return PAGES[current.stage] || PAGES['meet-fox']; }

export function questTargetLabel(current, target) {
  const page = questPage(current);
  if (page.target === target && !current.complete) return page.marker;
  if (target === 'fox') return '狐狸 · 再聽聽牠的話';
  if (target === 'can') return '小屋旁的水壺';
  if (target === 'spring') return '池邊的清泉';
  if (target === 'rose') return current.complete ? '玫瑰 · 靜靜陪她一會' : '玻璃罩裡的玫瑰';
  return '';
}

export function questFeedback(current, target) {
  if (target === 'fox' && current.stage !== 'meet-fox') return questPage(current).clue;
  if (target === 'rose' && !current.complete) return '玫瑰安靜地垂著花瓣。' + questPage(current).objective + '。';
  if (target === 'spring' && current.item === 'none') return '清泉很涼。也許待會能用得上。';
  if (target === 'can' && current.stage === 'meet-fox') return '一只舊水壺放在小屋旁。先和這裡的新朋友打個招呼吧。';
  return questPage(current).clue;
}
