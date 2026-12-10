export type Tier = 'water' | 'tiger' | 'rooster';
/** Every winner-card design, in the order the admin previews them. */
export const TIERS: Tier[] = ['water', 'tiger', 'rooster'];
export const TIER_LABEL: Record<Tier, string> = { water: 'Thủy Dương', tiger: 'Hỏa Hổ', rooster: 'Ngọc Kê' };
export const isTier = (v: unknown): v is Tier => TIERS.includes(v as Tier);
export type FolkPrint = 'ruoc-rong';
export const isFolkPrint = (value: unknown): value is FolkPrint => value === 'ruoc-rong';
export type CardPlanEntry = Tier | FolkPrint | '';
export type EffectId = 'effect1-female' | 'effect1-male' | 'effect2-female' | 'effect2-male' | 'effect3-female' | 'effect3-male';
export const EFFECT_IDS: EffectId[] = ['effect1-female', 'effect1-male', 'effect2-female', 'effect2-male', 'effect3-female', 'effect3-male'];
export type EffectMode = EffectId | 'alternate' | 'random';

export interface Person {
  id: string;
  name: string;
  englishName: string;
  department: string;
}

export interface Winner {
  drawId: string;
  personId: string;
  name: string;
  englishName: string;
  department: string;
  prizeDescription?: string;
  effect: EffectId;
  time: number;
}

/** The server's result for one place on the group flag. */
export type Replacement = { winner: Winner | null; names: string[] };

// Each effect clip exists in two encodings; the admin picks which one the show plays (default 2K).
export type VideoQuality = '2k' | '1080p';
export const VIDEO_QUALITIES: VideoQuality[] = ['2k', '1080p'];
export const VIDEO_QUALITY_LABEL: Record<VideoQuality, string> = {
  '2k': '2K (2560×1440) – nét nhất',
  '1080p': '1080p (1920×1080) – nhẹ hơn, cho máy yếu',
};
export const isVideoQuality = (v: unknown): v is VideoQuality => VIDEO_QUALITIES.includes(v as VideoQuality);

/** How a timed stretch of a reveal is played through. */
export type TimingCurve = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
export const TIMING_CURVES: TimingCurve[] = ['linear', 'ease-in', 'ease-out', 'ease-in-out'];
export const TIMING_CURVE_LABEL: Record<TimingCurve, string> = {
  linear: 'Đều',
  'ease-in': 'Nhanh dần',
  'ease-out': 'Chậm dần',
  'ease-in-out': 'Nhanh ở giữa',
};
export const isTimingCurve = (v: unknown): v is TimingCurve => TIMING_CURVES.includes(v as TimingCurve);
/** The parts of the reveals whose timing the admin can set by hand. */
export const TIMING_KEYS = ['water.name', 'tiger.fire', 'rooster.peek', 'rooster.sun', 'flag.gap', 'flag.nameDelay', 'flag.replacementDelay'] as const;
export type TimingKey = (typeof TIMING_KEYS)[number];
/** seconds: null keeps the designed length (for the water card it depends on the name). */
export interface TimingEntry { seconds: number | null; curve: TimingCurve }
export type RevealTiming = Partial<Record<TimingKey, TimingEntry>>;
/** Seconds the admin may enter for any timing. */
export const TIMING_MIN = 0, TIMING_MAX = 30;

export interface Settings {
  videoQuality: VideoQuality;
  /** Hand-set timing of parts of the card reveals and the group flag. */
  revealTiming?: RevealTiming;
  /** Stamp the imperial seal on the group flag once every name is on it (default on). */
  groupSeal?: boolean;
  departmentWeights?: Record<string, number>;
  /** Texts of the two side LEDs of a three-LED wall (one line per line); an empty side shows no text. */
  ledLeft?: string;
  ledRight?: string;
  effect: EffectMode;
  /** Per-draw effect script: entry i applies to draw number i + 1. Empty string = use `effect`. */
  effectPlan?: EffectPlanEntry[];
  /** Per-draw winner count. Empty entries draw one winner. */
  winnerCountPlan?: (number | null)[];
  /** Per-draw artwork. Small rounds use cards and group rounds use a folk print. */
  cardPlan?: CardPlanEntry[];
  /** Uploaded background of the idle screen (a file name from /api/backgrounds); empty plays the built-in one. */
  idleBackground?: string;
  /** How dark the veil over the idle background is, 0 (none) to 1 (the full designed veil, default). */
  idleDim?: number;
  /** Show the small "CHẾ ĐỘ THỬ" badge on the projector while the test list is active (default on). */
  showModeBadge?: boolean;
  /**
   * The lotuses (Admin › Tỷ lệ, Ctrl+Y), in the order they were clicked: each draw of list `mode` that has a place
   * for it gives one prize to someone of the first department `key` (a departmentKey) of that list, then drops it.
   * Read it with lotusQueue (an older copy kept a single entry).
   */
  lotus?: LotusEntry[] | LotusEntry | null;
  /** The place the last lotus filled: a replacement for it (absent winner) stays in that department. Server only. */
  lotusDraw?: { drawId: string; key: string; mode: ListMode } | null;
  /**
   * The dragon (Admin › Danh sách người chơi, Ctrl+Y): person `personId` of list `mode` takes the next draw's first
   * place, ahead of the lotus. Cleared by that draw, or when the person is hidden.
   */
  dragon?: { personId: string; mode: ListMode } | null;
  /** One-off pick for the very next draw (set from the projector or admin); cleared once that draw happens. */
  nextEffect?: EffectId | 'random' | null;
}

export type EffectPlanEntry = EffectId | 'random' | '';

/** An uploaded idle-screen background: named after its content (16 hex digits) plus its kind. */
export type BackgroundFile = { name: string; size: number; at: number };
export const isBackgroundName = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}\.(jpg|png|webp|mp4|webm)$/.test(v);
export const isVideoBackground = (name: string) => /\.(mp4|webm)$/.test(name);
export const backgroundUrl = (name: string) => `/backgrounds/${name}`;
export const BACKGROUND_MAX_BYTES = { image: 15 * 1048576, video: 80 * 1048576 };

export type CommandType = 'spin' | 'continue';

export interface Command {
  id: string;
  type: CommandType;
  at: number;
}

/** Two independent player lists: a rehearsal list and the uploaded real one. Settings are shared. */
export type ListMode = 'test' | 'real';
export const LIST_MODES: ListMode[] = ['test', 'real'];
export const LIST_LABEL: Record<ListMode, string> = { test: 'Danh sách thử', real: 'Danh sách thật' };
export const isListMode = (v: unknown): v is ListMode => v === 'test' || v === 'real';

/** Everything that belongs to one list; switching lists keeps each one's results apart. */
export interface Dataset {
  people: Person[];
  sourceFile: string;
  winners: Winner[];
  excluded: string[];
  /** People the admin took out of the draw (eye icon); they stay on the list. */
  hidden: string[];
  drawCount: number;
}

export interface ListSummary {
  people: number;
  winners: number;
  sourceFile: string;
}

/** The active list flattened together with the shared settings, plus a summary of both lists. */
export interface State extends Dataset {
  version: number;
  mode: ListMode;
  settings: Settings;
  command: Command | null;
  lists: Record<ListMode, ListSummary>;
  /** Local mode (LOTTERY_LOCAL=1): the test list is the only one; the real list does not exist here. */
  localOnly?: boolean;
}

/** Lightweight view for the projector page. */
export interface ShowState {
  flag?: { time: number; winners: Winner[]; excluded: string[]; passingNames: Record<string, string[]> };
  version: number;
  mode: ListMode;
  settings: Settings;
  eligible: number;
  command: Command | null;
  drawCount: number;
}

export interface DrawPlan {
  cardColor: Tier;
  folkPrint?: FolkPrint;
  drawId: string;
  winner: Person;
  winners: Winner[];
  candidates: Person[];
  effect: EffectId;
  poolSize: number;
}

export const EFFECT_LABEL: Record<EffectMode, string> = {
  'effect1-female': 'Lý Bạch vui xuân · Nữ',
  'effect1-male': 'Lý Bạch vui xuân · Nam',
  'effect2-female': 'Thiên Cung Hội Đăng · Nữ',
  'effect2-male': 'Thiên Cung Hội Đăng · Nam',
  'effect3-female': 'Pháo Hoa Đêm Xuân · Nữ',
  'effect3-male': 'Pháo Hoa Đêm Xuân · Nam',
  alternate: 'Luân phiên hiệu ứng',
  random: 'Ngẫu nhiên',
};

/** Choices that make sense for one single draw (no "alternate"). */
export const SINGLE_DRAW_CHOICES: (EffectId | 'random')[] = [...EFFECT_IDS, 'random'];

export function isSingleDrawChoice(v: unknown): v is EffectId | 'random' {
  return typeof v === 'string' && (SINGLE_DRAW_CHOICES as string[]).includes(v);
}

export type EffectSource = 'next' | 'plan' | 'default';

export function isWinnerCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

export function plannedWinnerCount(settings: Settings, drawCount: number): number {
  return settings.winnerCountPlan?.[drawCount] ?? 1;
}

/** A one-person round ends on a winner card; any round with more winners ends on a folk print. */
export const usesFolkPrint = (winnerCount: number) => winnerCount > 1;

/** Only Pháo Hoa Đêm Xuân has films that carry its clip into the Rước rồng print, so group rounds play only it. */
export const GROUP_DRAW_EFFECTS: EffectId[] = ['effect3-female', 'effect3-male'];

/** The group-round version of a choice: same Nam/Nữ, Pháo Hoa Đêm Xuân; 'random' stays a roll between the two. */
export function groupDrawChoice(choice: EffectId | 'random'): EffectId | 'random' {
  if (choice === 'random') return 'random';
  return choice.endsWith('-male') ? 'effect3-male' : 'effect3-female';
}

/** One-person rounds end on a card: they skip Pháo Hoa Đêm Xuân, whose clip is kept for the group print. */
export const CARD_DRAW_EFFECTS: EffectId[] = EFFECT_IDS.filter((id) => !GROUP_DRAW_EFFECTS.includes(id));

/** The one-person version of a choice: Pháo Hoa Đêm Xuân becomes a roll between the card effects. */
export function cardDrawChoice(choice: EffectId | 'random'): EffectId | 'random' {
  return choice !== 'random' && GROUP_DRAW_EFFECTS.includes(choice) ? 'random' : choice;
}

/** Return the chosen card for a one-person reveal, or null for a random card. */
export function plannedCard(settings: Settings, drawCount: number): Tier | null {
  const card = settings.cardPlan?.[drawCount];
  return isTier(card) ? card : null;
}

/**
 * Which effect the draw with index `drawCount` (0-based) will use, and why.
 * `effect` is concrete when it is predictable, or 'random' when the server will roll it.
 */
export function plannedEffect(settings: Settings, drawCount: number): { effect: EffectId | 'random'; source: EffectSource } {
  // Group rounds on the Rước rồng print always play Pháo Hoa Đêm Xuân: its films carry the clip into the print.
  // A pick or script naming another effect keeps its Nam/Nữ and moves to Pháo Hoa Đêm Xuân.
  // One-person rounds never play Pháo Hoa Đêm Xuân: such a pick becomes a roll between the card effects.
  const group = usesFolkPrint(plannedWinnerCount(settings, drawCount));
  const fit = (choice: EffectId | 'random') => group ? groupDrawChoice(choice) : cardDrawChoice(choice);
  if (settings.nextEffect && isSingleDrawChoice(settings.nextEffect)) return { effect: fit(settings.nextEffect), source: 'next' };
  const scripted = settings.effectPlan?.[drawCount];
  const kept = Boolean(scripted && isSingleDrawChoice(scripted) && fit(scripted) !== 'random');
  return { effect: scriptedEffect(settings, drawCount), source: kept ? 'plan' : 'default' };
}

/**
 * The effect the round table shows for a round: its scripted effect, else the default cycle.
 * Always concrete: only a live pick on the projector can still ask for a random roll.
 */
export function scriptedEffect(settings: Settings, drawCount: number): EffectId {
  const group = usesFolkPrint(plannedWinnerCount(settings, drawCount));
  const scripted = settings.effectPlan?.[drawCount];
  if (scripted && isSingleDrawChoice(scripted)) {
    const fitted = group ? groupDrawChoice(scripted) : cardDrawChoice(scripted);
    if (fitted !== 'random') return fitted;
  }
  const mode = settings.effect;
  if (group) {
    const effect = mode === 'alternate' ? EFFECT_IDS[drawCount % EFFECT_IDS.length] : mode;
    const male = effect === 'random' ? drawCount % 2 === 1 : effect.endsWith('-male');
    return male ? 'effect3-male' : 'effect3-female';
  }
  const effect = mode === 'alternate' ? 'random' : cardDrawChoice(mode);
  return effect === 'random' ? CARD_DRAW_EFFECTS[drawCount % CARD_DRAW_EFFECTS.length] : effect;
}

/** One lotus of the queue (Settings.lotus). */
export type LotusEntry = { key: string; mode: ListMode };
/** The lotus queue in click order (all lists); accepts the single entry an older copy stored. */
export function lotusEntries(settings: Pick<Settings, 'lotus'>): LotusEntry[] {
  const raw = settings.lotus;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.filter((e): e is LotusEntry => !!e && typeof e.key === 'string' && (e.mode === 'test' || e.mode === 'real'));
}
/** The department keys queued for list `mode`, first = the next lotus to be used. */
export const lotusQueue = (settings: Pick<Settings, 'lotus'>, mode: ListMode) => lotusEntries(settings).filter((e) => e.mode === mode).map((e) => e.key);
/** The queue without the first lotus of list `mode` (that one was used). */
export function lotusShift(settings: Pick<Settings, 'lotus'>, mode: ListMode): LotusEntry[] {
  const all = lotusEntries(settings);
  const at = all.findIndex((e) => e.mode === mode);
  return at < 0 ? all : [...all.slice(0, at), ...all.slice(at + 1)];
}
