// The story advances only through these four object interactions. Camera moves,
// revisiting the planet, and gift resets deliberately are not quest actions.
export const QUEST_STAGES = ['meet-fox', 'find-can', 'fill-can', 'water-rose', 'complete'];
const TARGETS = ['fox', 'can', 'spring', 'rose'];
const ITEMS = ['none', 'none', 'empty-can', 'water-can', 'none'];
const identity = (text) => text;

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

// Keep story state independent of the UI language. Localise fresh copies when
// rendering so a language change never resets progress or freezes old wording.
export function questPage(current, translate = identity) {
  const page = PAGES[current.stage] || PAGES['meet-fox'];
  return {
    ...page,
    title: translate(page.title), objective: translate(page.objective),
    clue: translate(page.clue), focus: translate(page.focus),
    marker: translate(page.marker), item: translate(page.item),
  };
}

export function questTargetLabel(current, target, translate = identity) {
  const page = questPage(current);
  if (page.target === target && !current.complete) return translate(page.marker);
  if (target === 'fox') return translate('狐狸 · 再聽聽牠的話');
  if (target === 'can') return translate('小屋旁的水壺');
  if (target === 'spring') return translate('池邊的清泉');
  if (target === 'rose') return translate(current.complete ? '玫瑰 · 靜靜陪她一會' : '玻璃罩裡的玫瑰');
  return '';
}

export function questFeedback(current, target, translate = identity) {
  if (target === 'fox' && current.stage !== 'meet-fox') return translate(questPage(current).clue);
  if (target === 'rose' && !current.complete) return translate('玫瑰安靜地垂著花瓣。' + questPage(current).objective + '。');
  if (target === 'spring' && current.item === 'none') return translate('清泉很涼。也許待會能用得上。');
  if (target === 'can' && current.stage === 'meet-fox') return translate('一只舊水壺放在小屋旁。先和這裡的新朋友打個招呼吧。');
  return translate(questPage(current).clue);
}
