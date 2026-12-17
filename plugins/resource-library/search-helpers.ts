export interface ColorFilterOption {
  id: string;
  label: string;
  hex: string;
  pexels: string;
  pixabay: string;
  unsplash: string;
}

export const COLOR_FILTERS: readonly ColorFilterOption[] = [
  { id: "", label: "全部", hex: "transparent", pexels: "", pixabay: "", unsplash: "" },
  { id: "red", label: "红", hex: "#e5484d", pexels: "red", pixabay: "red", unsplash: "red" },
  { id: "orange", label: "橙", hex: "#f76b15", pexels: "orange", pixabay: "orange", unsplash: "orange" },
  { id: "yellow", label: "黄", hex: "#f5d90a", pexels: "yellow", pixabay: "yellow", unsplash: "yellow" },
  { id: "green", label: "绿", hex: "#30a46c", pexels: "green", pixabay: "green", unsplash: "green" },
  { id: "teal", label: "青", hex: "#12a594", pexels: "turquoise", pixabay: "turquoise", unsplash: "teal" },
  { id: "blue", label: "蓝", hex: "#0090ff", pexels: "blue", pixabay: "blue", unsplash: "blue" },
  { id: "purple", label: "紫", hex: "#8e4ec6", pexels: "violet", pixabay: "lilac", unsplash: "purple" },
  { id: "black", label: "黑", hex: "#1c2024", pexels: "black", pixabay: "black", unsplash: "black" },
  { id: "white", label: "白", hex: "#f9f9fb", pexels: "white", pixabay: "white", unsplash: "white" },
];

export type ProviderColorTarget = "pexels" | "pixabay" | "unsplash";

export function mapColorForProvider(colorId: string, provider: ProviderColorTarget): string | undefined {
  const normalized = colorId.trim().toLowerCase();
  if (!normalized) return undefined;
  const matched = COLOR_FILTERS.find((item) => item.id === normalized);
  if (!matched) return undefined;
  const mapped = matched[provider];
  return mapped || undefined;
}

const CN_TO_EN_DICT: readonly (readonly [string, string])[] = [
  // 场景与城市
  ["赛博朋克", "cyberpunk neon city"],
  ["城市夜景", "city night skyline"],
  ["都市夜景", "urban night lights"],
  ["航拍城市", "aerial city drone"],
  ["无人机航拍", "drone aerial"],
  ["航拍", "aerial drone"],
  ["延时摄影", "timelapse"],
  ["慢动作", "slow motion"],
  ["街头", "street urban"],
  ["咖啡馆", "coffee shop cafe"],
  ["办公室", "modern office workspace"],
  ["会议室", "business meeting room"],
  ["霓虹灯", "neon lights"],
  ["日落", "sunset golden hour"],
  ["日出", "sunrise morning"],
  ["海浪", "ocean waves"],
  ["大海", "ocean sea"],
  ["沙滩", "beach coastline"],
  ["森林", "forest woods"],
  ["雪山", "snow mountain peak"],
  ["星空", "starry night sky"],
  ["云海", "clouds aerial"],
  ["下雨", "rainy weather"],
  ["雨夜", "rainy night street"],
  ["下雪", "snowfall winter"],
  ["烟花", "fireworks night"],
  ["火焰", "fire flames"],
  // 人物与电商
  ["人物特写", "portrait close up"],
  ["微笑", "smiling portrait"],
  ["口播", "talking person camera"],
  ["访谈", "interview conversation"],
  ["打字", "typing keyboard"],
  ["开箱", "unboxing product"],
  ["护肤", "skincare beauty"],
  ["美妆", "makeup cosmetics"],
  ["健身", "fitness workout"],
  ["跑步", "running runner"],
  ["美食", "delicious food cooking"],
  ["咖啡", "coffee pouring"],
  ["宠物", "cute pet dog cat"],
  // 科技与商业
  ["人工智能", "artificial intelligence technology"],
  ["大数据", "data visualization screen"],
  ["代码", "coding programming screen"],
  ["科技感", "futuristic technology abstract"],
  ["未来感", "futuristic sci-fi"],
  ["商务", "business corporate"],
  ["团队协作", "teamwork collaboration"],
  ["握手", "business handshake"],
  // 转场/光效/背景
  ["光斑", "bokeh light leak"],
  ["漏光", "light leak film burn"],
  ["胶片", "vintage film grain"],
  ["抽象背景", "abstract motion background"],
  ["渐变背景", "gradient abstract background"],
  ["粒子", "glowing particles"],
  ["故障风", "glitch digital distortion"],
  ["绿幕", "green screen"],
  // 音乐与音效
  ["氛围感", "ambient atmospheric"],
  ["电影感", "cinematic epic"],
  ["史诗", "epic orchestral trailer"],
  ["欢快", "upbeat happy cheerful"],
  ["轻快", "lighthearted acoustic upbeat"],
  ["紧张", "tense suspense thriller"],
  ["悬疑", "mystery dark suspense"],
  ["悲伤", "sad emotional piano"],
  ["治愈", "warm healing calm piano"],
  ["电子", "electronic synthwave"],
  ["嘻哈", "hip hop beat"],
  ["爵士", "jazz lounge"],
  ["摇滚", "rock guitar energetic"],
  ["鼓点", "drums percussion rhythm"],
  ["转场音效", "whoosh transition swoosh"],
  ["重低音", "bass drop impact boom"],
  ["提示音", "notification chime ui ding"],
  ["点击声", "click ui button"],
  ["键盘声", "keyboard typing sound"],
  ["掌声", "applause crowd clapping"],
  ["笑声", "laughter laughing"],
  ["风声", "wind blowing ambient"],
  ["雨声", "rain ambient storm"],
  ["海浪声", "ocean waves sound"],
  ["打字机", "typewriter mechanical"],
  ["倒计时", "countdown timer tick"],
  ["成功音效", "success win achievement chime"],
  ["报错音效", "error alert buzzer"],
  ["心跳", "heartbeat pulse"],
  // 图标/贴纸
  ["箭头", "arrow"],
  ["点赞", "thumbs up like"],
  ["收藏", "star bookmark favorite"],
  ["搜索", "search magnifying glass"],
  ["订阅", "bell notification subscribe"],
  ["购物车", "shopping cart"],
  ["太阳", "sun"],
  ["月亮", "moon"],
  ["闪电", "lightning bolt"],
  ["爱心", "heart"],
];

export const DEFAULT_BOARD_ID = "default";

export interface FavoriteBoard {
  id: string;
  name: string;
  createdAt: number;
}

export interface SuggestedEnglishResult {
  original: string;
  suggested: string;
  matchedTerms: string[];
}

export function containsCjk(input: string): boolean {
  return /[\u4e00-\u9fff]/.test(input);
}

export function suggestEnglishQuery(rawQuery: string): SuggestedEnglishResult | null {
  const trimmed = rawQuery.trim();
  if (!trimmed || !containsCjk(trimmed)) return null;

  const sortedEntries = [...CN_TO_EN_DICT].sort((a, b) => b[0].length - a[0].length);
  let remaining = trimmed;
  const englishChunks: string[] = [];
  const matchedTerms: string[] = [];

  for (const [cn, en] of sortedEntries) {
    if (remaining.includes(cn)) {
      matchedTerms.push(cn);
      englishChunks.push(en);
      remaining = remaining.split(cn).join(" ");
    }
  }

  // Keep any ASCII words the user mixed in
  const asciiParts = remaining
    .replace(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const combined = [...new Set([...englishChunks.join(" ").split(/\s+/), ...asciiParts])].filter(Boolean);
  if (combined.length === 0) return null;

  return {
    original: trimmed,
    suggested: combined.join(" "),
    matchedTerms,
  };
}

export function normalizeBoards(boards: readonly FavoriteBoard[] | undefined): FavoriteBoard[] {
  const base: FavoriteBoard = { id: DEFAULT_BOARD_ID, name: "默认收藏", createdAt: 0 };
  if (!Array.isArray(boards) || boards.length === 0) return [base];
  const map = new Map<string, FavoriteBoard>();
  map.set(DEFAULT_BOARD_ID, base);
  for (const b of boards) {
    if (!b || typeof b.id !== "string" || !b.id.trim()) continue;
    const id = b.id.trim();
    if (id === DEFAULT_BOARD_ID) {
      map.set(id, { id, name: b.name?.trim() || "默认收藏", createdAt: Number(b.createdAt) || 0 });
    } else {
      map.set(id, { id, name: b.name?.trim() || id, createdAt: Number(b.createdAt) || Date.now() });
    }
  }
  return [...map.values()];
}

export function resolveItemBoardIds(boardIds: readonly string[] | undefined): string[] {
  if (!Array.isArray(boardIds) || boardIds.length === 0) {
    return [DEFAULT_BOARD_ID];
  }
  const clean = [...new Set(boardIds.map((v) => v.trim()).filter(Boolean))];
  return clean.length > 0 ? clean : [DEFAULT_BOARD_ID];
}
