// GOLF MATE 2.0 — 게임 엔진 공용 타입
// 원칙: GOLD는 게임 내부 가상 점수. 현금·원화와 교환 비율 없음. 실제 비용 원장(expenses)과 완전히 분리.

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  /** 게임용 핸디캡(타). 공식 WHS 핸디캡 인덱스와 구분 */
  handicap: number;
  gender?: 'M' | 'F' | null;
  recentScores?: number[];
  officialIndex?: number | null;
  style?: string;
  /** 재미 기능용(선택): MBTI 4글자, 생년월일 YYYY-MM-DD(양력), 태어난 시각 HH:MM */
  mbti?: string;
  birth?: string;
  birthTime?: string;
}

export interface HoleInfo {
  number: number; // 1..18
  par: number; // 3,4,5 (6 허용)
  /** 홀 핸디캡(스트로크 인덱스). 실제 코스 데이터가 없으면 null */
  si: number | null;
  /** 화이트 티 기준 거리(m) — 사용자 입력값. 엔진 계산에는 쓰지 않음 */
  white?: number | null;
  /** 좌·우 OB 구역 여부 — 사용자 입력값(표시용) */
  obL?: boolean;
  obR?: boolean;
}

/** 사용자가 직접 기록하는 이벤트(스코어만으로 알 수 없는 것). 엔진은 절대 추측하지 않음 */
export type ManualEvent =
  | 'OB' | 'BUNKER' | 'HAZARD' | 'TREE' | 'CARTPATH'
  | 'PRACTICE_SWING' | 'ENGLISH' | 'WHIFF' | 'MULLIGAN' | 'LOST_BALL' | 'UNPLAYABLE'
  | 'BUNKER_FAIL' | 'BUNKER_TWICE' | 'FAT' | 'TOP' | 'GREEN_OVER' | 'MISSION_FAIL' | 'SLOW_PLAY'
  | 'NEAREST' | 'LONGEST' | 'STRAIGHT' | 'CHIP_IN' | 'SAND_SAVE' | 'GIR' | 'FIR'
  | 'BINGO' | 'BANGO' | 'BONGO' | 'MISSION_OK' | 'CUSTOM'
  /** 규정 개수를 넘겨 GOLD를 내고 쓰는 특별 멀리건(가상 점수, 현금 아님) */
  | 'SPECIAL_MULLIGAN';

/** 스코어(타수·퍼트)에서 자동 도출되는 이벤트 */
export type DerivedEvent =
  | 'HOLE_IN_ONE' | 'ALBATROSS' | 'EAGLE' | 'BIRDIE' | 'PAR' | 'BOGEY' | 'DOUBLE_BOGEY'
  | 'TRIPLE_PLUS' | 'DOUBLE_PAR' | 'THREE_PUTT' | 'FOUR_PUTT' | 'ONE_PUTT' | 'NO_PUTT'
  | 'PAR_STREAK3' | 'PAR_STREAK4' | 'PAR_STREAK5' | 'BIRDIE_STREAK2' | 'FIRST_BIRDIE' | 'LAST_HOLE_BIRDIE' | 'BOUNCE_BACK';

export type EventCode = ManualEvent | DerivedEvent;

export interface HoleScore {
  strokes: number | null;
  putts?: number | null;
  /** 수동 이벤트 발생 횟수 */
  events?: Partial<Record<ManualEvent, number>>;
}

export interface HoleInput {
  scores: Record<PlayerId, HoleScore>;
  /** 수동 팀 편성(좌탄우탄·롱기짤·직접 선택 등) */
  manualTeams?: [PlayerId[], PlayerId[]];
  /** 울프: 울프가 고른 파트너. 'LONE' = 론 울프 */
  wolfChoice?: PlayerId | 'LONE';
}

export interface RoundData {
  players: Player[];
  holes: HoleInfo[];
  inputs: Record<number, HoleInput>;
  /** 어니스트 존 예상 스코어 (시작 후 수정 불가: UI에서 잠금) */
  predictions?: Record<PlayerId, number>;
  /** 기권: 플레이어 → 해당 홀부터 기권 */
  withdrawals?: Record<PlayerId, number>;
  /** 무작위 편성 시드(기록 보존용) */
  seed: string;
}

// ───────────── 팀 편성 ─────────────
export type TeamScheme =
  | 'fixed' | 'frontBack' | 'rotate' | 'random' | 'draw'
  | 'prevHole14' | 'prevHole12' | 'cumulative14' | 'manual';

export interface TeamSpec {
  scheme: TeamScheme;
  /** fixed/frontBack 첫 팀 (A팀 2명) */
  fixedA?: PlayerId[];
  /** frontBack 후반 A팀 */
  backA?: PlayerId[];
  /** rotate/random: N홀마다 변경 */
  every?: number;
  /** 공개 시점(표시용) */
  reveal?: 'start' | 'segment' | 'beforeTee' | 'afterTee' | 'afterHole';
}

export type TeamCompare = 'sum' | 'best' | 'worst' | 'bestWorst' | 'vegas';
export type ScoreBasis = 'gross' | 'net';
export type TieRule = 'carry' | 'split' | 'void' | 'toEventPool';
export type Destination = 'pool' | 'eventPool' | 'penaltyPool' | 'burn';

// ───────────── 게임 구성요소 (GAME COMPOSER 모듈) ─────────────
export interface SkinsComp {
  kind: 'skins';
  mode: 'pool' | 'perOpponent';
  holeValue: number;
  /** 파3/4/5 차등 시상(pool 모드) */
  valueByPar?: Partial<Record<number, number>>;
  /** 후반 홀 값(전반·후반 차등) */
  backNineValue?: number;
  tie: TieRule;
  /** 최대 이월 횟수(초과 시 tieAfterMax 처리) */
  maxCarry?: number;
  /** 지정 홀까지만 이월 */
  carryUntilHole?: number;
  /** 마지막 홀 이후 남은 이월분 처리 */
  lastHole: 'split' | 'burn' | 'toEventPool' | 'returnPool';
  basis: ScoreBasis;
  team?: TeamSpec & { compare: TeamCompare; split: 'equal' | 'contribution'; contributionShare?: number };
}

export interface SegmentRankComp {
  kind: 'segmentRank';
  segments: number[][]; // 홀 번호 묶음
  metric: 'strokes' | 'net' | 'stableford' | 'modStableford' | 'putts' | 'pars' | 'birdies'
    | 'peoria' | 'newPeoria' | 'chicago' | 'targetHit' | 'noBogey';
  /** 순위별 시상 (예: [30,20,10]) — 구간마다 동일 */
  payout: number[];
  /** 구간별 시상 덮어쓰기 */
  payoutBySegment?: number[][];
  tie: 'split' | 'void' | 'carry';
  source: 'pool' | 'issue';
  basis?: ScoreBasis;
  /** 페리오 숨김홀 */
  hiddenHoles?: number[];
  peoriaCap?: number;
  /** targetHit: 목표 스코어(플레이어별) */
  targets?: Record<PlayerId, number>;
}

export interface StrokeDiffComp {
  kind: 'strokeDiff';
  unit: number;
  scope: 'hole' | 'round';
  perHoleCap?: number;
  basis: ScoreBasis;
}

export interface MatchPlayComp {
  kind: 'matchPlay';
  /** 각 쌍마다 홀 승리 시 value 이동 */
  value: number;
  nassau?: { front: number; back: number; total: number };
  basis: ScoreBasis;
}

export interface TeamMatchComp {
  kind: 'teamMatch';
  team: TeamSpec;
  compare: TeamCompare;
  value: number;
  /** bestWorst: 베스트·워스트 각각 value */
  mode: 'transfer' | 'pool';
  tie: 'carry' | 'void';
  maxCarry?: number;
  vegasBirdieFlip?: boolean;
  perHoleCap?: number;
  basis: ScoreBasis;
  split?: 'equal' | 'contribution';
}

export interface LoneComp {
  kind: 'lone';
  /** vsEach: 고독한 1인이 나머지 각자와 1:1 비교 / vsBest: 연합군 최고 스코어와 비교 */
  compare: 'vsEach' | 'vsBest';
  value: number;
  loneMultiplier: number;
  /** wolf: 홀 입력의 wolfChoice 사용 */
  wolf?: boolean;
  basis: ScoreBasis;
}

export interface HonestJohnComp {
  kind: 'honestJohn';
  payout: number[];
  source: 'pool' | 'issue';
  /** 예상보다 잘 친 경우(실제<예상) 오차 가중치 */
  betterWeight: number;
  /** 예상보다 못 친 경우 오차 가중치 */
  worseWeight: number;
  exactBonus?: number;
}

export interface PenaltyItem { code: EventCode; value: number; label?: string }
export interface OecdCondition {
  type: 'all' | 'aboveStart' | 'gainedAtLeast' | 'leader' | 'top2';
  threshold?: number;
  fromHole?: number;
  toHole?: number;
}
export interface PenaltyComp {
  kind: 'penalty';
  preset: string;
  items: PenaltyItem[];
  perHoleFirstOnly: boolean;
  /** 같은 종류 이벤트가 한 홀에 여러 번 → 횟수만큼 */
  countRepeats: boolean;
  mostSevereOnly: boolean;
  perHoleCap?: number;
  roundCap?: number;
  destination: Destination;
  target: OecdCondition;
}

export interface BonusComp {
  kind: 'bonus';
  items: PenaltyItem[];
  /** issue: 시스템 발행 / eventPool: 이벤트 풀에서 / fromEach: 다른 참가자 각자에게서 */
  source: 'issue' | 'eventPool' | 'pool' | 'fromEach';
}

export interface CardComp {
  kind: 'cards';
  cards: EventCode[];
  valueEach: number;
  birdieRemoves: boolean;
  missionRemoves: boolean;
  resetAtTurn: boolean;
  destination: Destination;
}

export interface SnakeComp { kind: 'snake'; base: number; increment: number; destination: Destination }
export interface RabbitComp { kind: 'rabbit'; value: number; basis: ScoreBasis }

export type Component =
  | SkinsComp | SegmentRankComp | StrokeDiffComp | MatchPlayComp | TeamMatchComp | LoneComp
  | HonestJohnComp | PenaltyComp | BonusComp | CardComp | SnakeComp | RabbitComp;

export interface ComponentSlot {
  uid: string;
  role: 'main' | 'sub';
  gameId: string;
  label: string;
  comp: Component;
}

export interface GameConfig {
  name: string;
  ruleVersion: string;
  startGold: number;
  startGoldBy?: Record<PlayerId, number>;
  /** 공동 GOLD 풀: 시작 GOLD를 풀에 적립 */
  poolFunding: 'contribute' | 'none';
  /** 공동 풀 중 이벤트 시상용 별도 확보량 */
  eventReserve: number;
  floor: 'zero' | 'none';
  perHoleLossCap?: number;
  roundLossCap?: number;
  /** 게임 계산용 홀 최대 타수 */
  maxStrokes: 'none' | 'doublePar' | 'tripleBogey';
  /** 라운드 종료 후 남은 풀 처리 */
  poolLeftover: 'splitEqual' | 'burn' | 'toLeader' | 'returnEqual';
  slots: ComponentSlot[];
  /** 한국식 배판: 조건이 생기면 다음 홀(파3는 그 홀) 홀 승부 GOLD를 배로. 홀 단위 승부(스킨스·타당·매치·팀매치·론)에만 적용 */
  bapan?: BapanRule;
}

export interface BapanRule {
  /** 직전 홀에 누구든 버디 이하 */
  birdie: boolean;
  /** 직전 홀에 누구든 트리플보기 이상(양파 포함) */
  triplePlus: boolean;
  /** 직전 홀 전원 동타(무승부) */
  allTie: boolean;
  /** 파3 홀은 그 홀 자체가 배판 */
  par3: boolean;
  /** 조건 여러 개면 곱해서 쌓기(2→4→8). 끄면 몇 개든 2배 */
  stack: boolean;
  /** 최대 배수 */
  maxMult: number;
}

// ───────────── 결과 ─────────────
export type Account = PlayerId | 'POOL' | 'EVENT_POOL' | 'PENALTY_POOL' | 'SYSTEM' | 'SINK';

export interface LedgerEntry {
  seq: number;
  hole: number; // 0 = 시작, 19 = 종료 정산
  slot: string; // 구성요소 uid 또는 'setup'
  type: 'contribute' | 'award' | 'transfer' | 'bonus' | 'penalty' | 'card' | 'settle' | 'issue' | 'burn';
  from: Account;
  to: Account;
  amount: number;
  requested: number; // 상한/보호 적용 전 요청액
  note: string;
}

export interface HoleReport {
  hole: number;
  teams?: [PlayerId[], PlayerId[]];
  lines: { slot: string; text: string }[];
  carry: Record<string, number>;
  deltas: Record<PlayerId, number>;
}

export interface CardState { code: EventCode; holder: PlayerId | null; history: { hole: number; from: PlayerId | null; to: PlayerId | null; reason: string }[] }

export interface EngineResult {
  computedThrough: number; // 계산 완료된 마지막 홀
  incompleteHole: number | null;
  ledger: LedgerEntry[];
  balances: Record<string, number>;
  history: { hole: number; balances: Record<PlayerId, number> }[];
  reports: HoleReport[];
  cards: CardState[];
  teamsByHole: Record<number, [PlayerId[], PlayerId[]]>;
  rngLog: { hole: number; seedKey: string; result: string }[];
  totals: Record<PlayerId, { gross: number; net: number; holes: number; putts: number; events: Record<string, number> }>;
  issued: number;
  burned: number;
  warnings: string[];
  finished: boolean;
  /** 배판 적용 홀: 배수와 이유 */
  bapanByHole: Record<number, { mult: number; why: string[] }>;
}
