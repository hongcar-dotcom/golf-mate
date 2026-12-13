// 오늘의 골프 룰 계약서. 공식 규칙(R&A/USGA)과 모임 친목 특례를 반드시 구분한다.
// 공식 규칙 설명은 2023 골프 규칙 기준 요약이며, 대회·판정에는 원문(randa.org / KGA)을 확인해야 한다.

/** hidden: 예전 기록 표시용(새 선택지에는 안 보임) */
export interface RuleOption { id: string; label: string; official?: boolean; penalty?: string; hidden?: boolean }
export interface RuleItem {
  id: string;
  title: string;
  group: '플레이 진행' | '구제·벌타' | '그린' | '코스 상태' | '스코어';
  official: string; // 공식 규칙 요약
  example?: string;
  exception?: string;
  options: RuleOption[];
}

export const RULE_ITEMS: RuleItem[] = [
  { id: 'mulligan', title: '멀리건', group: '플레이 진행', official: '공식 규칙에 멀리건은 없음(다시 친 공은 스트로크로 계산).',
    options: [{ id: 'none', label: '없음', official: true }, { id: 'one', label: '라운드 1회' }, { id: 'half', label: '전반·후반 각 1회' }, { id: 'n', label: '총 N회(모임 합의)' }, { id: 'perPlayer', label: '참가자별·전후반별 개수' }],
    exception: '친목 특례 사용 시 해당 라운드는 "친목 특례 기록"으로 별도 저장' },
  { id: 'mulliganWhen', title: '멀리건 사용 가능 상황', group: '플레이 진행', official: '해당 없음(공식 규칙 아님).',
    options: [{ id: 'na', label: '해당 없음(멀리건 없음)', official: true }, { id: 'teeOnly', label: '티샷만' }, { id: 'firstTee', label: '1번 홀 티샷만' }, { id: 'any', label: '모든 샷' }] },
  { id: 'concede', title: '컨시드(OK) 거리', group: '그린', official: '매치플레이에서만 상대가 다음 스트로크를 컨시드할 수 있음(규칙 3.2b). 스트로크 플레이에는 컨시드가 없음.',
    options: [{ id: 'none', label: '없음(홀아웃)', official: true }, { id: 'mukgalchi', label: '먹갈치(퍼터 그립 길이)' }, { id: 'eungalchi', label: '은갈치(퍼터 길이)' },
      { id: 'footstep', label: '발자국(홀컵~공이 신발 한 발 이내)' }, { id: 'ttaenggrang', label: '땡그랑(OK 없음, 끝까지 넣어야 홀아웃)' },
      { id: 'grip', label: '퍼터 그립 거리', hidden: true }, { id: '30', label: '30cm', hidden: true }, { id: '50', label: '50cm', hidden: true }, { id: '100', label: '1m', hidden: true }, { id: 'custom', label: '사용자 설정', hidden: true }],
    example: 'OK 거리 안 → 1타 추가로 홀아웃 처리' },
  { id: 'concedeStyle', title: 'OK 라인에 걸친 공', group: '그린', official: '해당 없음(공식 규칙 아님).',
    options: [{ id: 'na', label: '정하지 않음', official: true }, { id: 'soccer', label: '축구룰(위에서 봐서 공이 라인에 겹치면 OK)' }, { id: 'volley', label: '배구룰(공이 그린에 닿은 점이 라인에 닿아야 OK)' }],
    example: '그린에 OK 라인(컨시드 원)이 그려진 경우에 적용' },
  { id: 'concedeBy', title: 'OK 주는 사람', group: '그린', official: '매치플레이에서는 상대(편)가 컨시드.',
    options: [{ id: 'na', label: '정하지 않음', official: true }, { id: 'otherTeam', label: '다른 편 전원 동의' }, { id: 'others3', label: '나 빼고 3명 모두 동의' }] },
  { id: 'ob', title: 'OB 처리', group: '구제·벌타', official: '스트로크와 거리의 벌: 1벌타 후 직전 위치에서 다시 플레이(규칙 18.2). 위원회가 로컬룰 E-5를 채택하면 2벌타 후 분실·OB 지점 인근 페어웨이 쪽에서 플레이 가능.',
    options: [{ id: 'sd', label: '1벌타 + 원위치(공식)', official: true }, { id: 'e5', label: '로컬룰 E-5: 2벌타 + 인근 페어웨이(공식 로컬룰)', official: true }, { id: 'obTee', label: '특설티(OB티) 이용' }, { id: 'asHazard', label: '모두 해저드 처리(1벌타, 나간 지점 근처)' }],
    exception: 'E-5는 위원회 채택 시에만 공식. 공식 대회·핸디캡 경기에서는 사용 제한될 수 있음' },
  { id: 'lost', title: '분실구 및 잠정구', group: '구제·벌타', official: '찾기 시작 후 3분 내 못 찾으면 분실구(규칙 18.2a). OB·분실 가능성이 있으면 잠정구를 선언하고 칠 수 있음(18.3).',
    options: [{ id: 'official', label: '공식대로', official: true }, { id: 'e5', label: 'E-5 방식' }, { id: 'quick', label: '빠른 진행: 찾는 시간 1분(친목)' }] },
  { id: 'penaltyArea', title: '페널티 구역(빨강·노랑)', group: '구제·벌타', official: '노란색: 1벌타 후 직전 위치 또는 후방선 구제. 빨간색: 추가로 2클럽 이내 측면 구제(규칙 17.1). 구역 안에서 그대로 칠 수도 있음.',
    options: [{ id: 'official', label: '공식대로', official: true }, { id: 'hazardTee', label: '특설티(해저드티)' },
      { id: 'worstDrive', label: '드라이버 제일 못 친 공 옆' }, { id: 'bestDrive', label: '제일 잘 친 공 옆' }, { id: 'secondDrive', label: '두 번째 공 옆' },
      { id: 'exitLine', label: '나간 선상' }, { id: 'anyLine', label: '옆 모든 선상' }] },
  { id: 'drop', title: '드롭 위치(인드롭·아웃드롭)', group: '구제·벌타', official: '구제 구역 안에 무릎 높이에서 드롭(규칙 14.3).',
    options: [{ id: 'official', label: '공식대로', official: true }, { id: 'in', label: '인드롭(볼이 들어간 지점 근처) 친목 특례' }, { id: 'out', label: '아웃드롭(볼이 나간 지점 근처) 친목 특례' }] },
  { id: 'cartPath', title: '카트도로', group: '구제·벌타', official: '움직일 수 없는 장해물 → 무벌타 구제(규칙 16.1). 단, 로컬룰로 장해물 지정이 다를 수 있음.',
    options: [{ id: 'official', label: '무벌타 구제(공식)', official: true }, { id: 'in1', label: '인드롭 한 클럽' }, { id: 'in2', label: '인드롭 두 클럽' },
      { id: 'anyLine', label: '모든 선상' }, { id: 'asLies', label: '있는 그대로(구제 없음)' }] },
  { id: 'divot', title: '디봇 구제', group: '코스 상태', official: '디봇 자국은 구제 대상 아님 — 있는 그대로 플레이. (일부 위원회 로컬룰 제외)',
    options: [{ id: 'none', label: '구제 없음(공식)', official: true }, { id: 'fairway', label: '페어웨이 디봇만 리플레이스(친목)' }, { id: 'all', label: '일반 구역 디봇 리플레이스(친목)' }],
    exception: '동반자에게 사전 고지 후 사용' },
  { id: 'preferredLies', title: '볼 닦기·리플레이스(프리퍼드 라이)', group: '코스 상태', official: '평소엔 불가. 위원회가 로컬룰 E-3(프리퍼드 라이)을 채택하면 지정 구역에서 집어 닦고 1클럽(또는 지정 거리) 내 플레이스 가능.',
    options: [{ id: 'none', label: '없음(공식)', official: true }, { id: 'e3fw', label: '페어웨이 프리퍼드 라이' }, { id: 'e3all', label: '일반 구역 전체(친목)' }] },
  { id: 'bunker', title: '벙커 특례', group: '코스 상태', official: '벙커 안에서 연습스윙·백스윙 중 모래 접촉 금지 등(규칙 12.2b). 발자국 정리 후 플레이·볼 이동은 공식 규칙 아님.',
    options: [{ id: 'official', label: '공식대로', official: true }, { id: 'rake', label: '발자국 정리 후 플레이(친목)' }, { id: 'move', label: '벙커 내 볼 이동(친목)' }, { id: 'out', label: '1벌타 벙커 밖 드롭(친목)' }] },
  { id: 'embedded', title: '박힌 볼', group: '구제·벌타', official: '일반 구역에서 자신의 피치 마크에 박힌 볼은 무벌타 구제(규칙 16.3).',
    options: [{ id: 'official', label: '무벌타 구제(공식)', official: true }] },
  { id: 'tree', title: '나무 뒤·나무뿌리 볼', group: '구제·벌타', official: '나무·뿌리는 코스의 일부 → 구제 없음. 언플레이어블(1벌타, 규칙 19)로 처리 가능.',
    options: [{ id: 'official', label: '언플레이어블 1벌타(공식)', official: true }, { id: 'free', label: '안전을 위한 1클럽 무벌타 이동(친목)' }],
    exception: '부상 위험이 있는 스윙은 하지 말 것' },
  { id: 'stones', title: '돌이 많은 지역', group: '코스 상태', official: '루스 임페디먼트(돌·낙엽 등)는 어디서든 제거 가능(규칙 15.1). 볼이 움직이면 1벌타.',
    options: [{ id: 'official', label: '공식대로', official: true }, { id: 'free', label: '돌밭은 무벌타 구제(친목/안전)' }] },
  { id: 'gur', title: '수리지', group: '코스 상태', official: '수리지는 비정상적인 코스 상태 → 무벌타 구제(규칙 16.1).',
    options: [{ id: 'official', label: '무벌타 구제(공식)', official: true }] },
  { id: 'temp', title: '임시 장애물·고인 물', group: '코스 상태', official: '일시적으로 고인 물은 무벌타 구제(규칙 16.1).',
    options: [{ id: 'official', label: '공식대로', official: true }] },
  { id: 'rain', title: '우천 시 특별 규칙', group: '코스 상태', official: '위원회 로컬룰(E-3 등)에 따름.', options: [{ id: 'none', label: '없음', official: true }, { id: 'lift', label: '페어웨이 집어 닦기 허용(친목)' }] },
  { id: 'winter', title: '겨울철 특별 규칙', group: '코스 상태', official: '위원회 로컬룰에 따름(언 그린·임시 그린 등).', options: [{ id: 'none', label: '없음', official: true }, { id: 'tee', label: '페어웨이 티 사용(친목)' }] },
  { id: 'maxScore', title: '더블파·홀 최대 타수', group: '스코어', official: '스트로크 플레이는 홀아웃 타수 그대로. 맥시멈 스코어 방식(규칙 21.2)·WHS 핸디캡 기록용 네트 더블보기 상한은 별도.',
    options: [{ id: 'none', label: '상한 없음(공식)', official: true }, { id: 'doublePar', label: '더블파 상한(국내 일반)' }, { id: 'triple', label: '트리플보기 상한' }] },
  { id: 'giveUp', title: '홀 포기 시 점수', group: '스코어', official: '스트로크 플레이는 홀아웃해야 함(포기 시 스코어 기록 불가).',
    options: [{ id: 'official', label: '홀아웃 원칙(공식)', official: true }, { id: 'last', label: '그 홀 꼴찌 점수' }, { id: 'lastPlus1', label: '꼴찌 점수 +1' }, { id: 'doublePar', label: '양파(더블파)' }] },
  { id: 'puttOrder', title: '퍼팅 순서', group: '그린', official: '홀에서 먼 사람부터(규칙 6.4). 스트로크 플레이는 준비된 사람 먼저 허용.',
    options: [{ id: 'far', label: '먼 사람부터', official: true }, { id: 'ready', label: '준비된 골프(빠른 진행)' }] },
  { id: 'ready', title: '준비된 골프', group: '플레이 진행', official: '스트로크 플레이에서 안전하고 책임 있는 방식으로 준비된 골프 권장(규칙 5.6b 취지).',
    options: [{ id: 'yes', label: '권장', official: true }, { id: 'order', label: '순서 엄수' }] },
  { id: 'stop', title: '경기 중단·기권', group: '플레이 진행', official: '낙뢰 등 위험 시 즉시 중단(규칙 5.7).',
    options: [{ id: 'rules', label: '중단 시 해당 홀까지 기록, 기권자는 이후 게임 제외', official: true }] },
];

export interface RulePreset { id: string; name: string; desc: string; choices: Record<string, string> }

const OFFICIAL = Object.fromEntries(RULE_ITEMS.map((r) => [r.id, r.options.find((o) => o.official)?.id ?? r.options[0].id]));

// 8가지 프리셋은 항목마다 기본값이 서로 다르다. 멀리건 개수는 프리셋과 무관하게 전원 전·후반 0개로 시작(멀리건 칸에서 직접 조정).
const P = (o: Record<string, string>) => ({ ...OFFICIAL, mulligan: 'none', ...o });
export const RULE_PRESETS: RulePreset[] = [
  { id: 'official', name: 'R&A/USGA 공식 룰', desc: '공식 규칙 그대로. 공식 기록으로 분류', choices: P({}) },
  { id: 'strict', name: 'PGA 스타일 엄격 모드', desc: '공식 규칙 + 끝까지 홀아웃·순서 엄수·먼 사람부터 퍼팅(별도 공식 규칙이 아니라 엄격한 진행 방식)',
    choices: P({ concede: 'ttaenggrang', ready: 'order', puttOrder: 'far' }) },
  { id: 'tight', name: '빡빡한 룰', desc: 'OB·분실은 E-5 로컬룰, OK는 먹갈치·배구룰, 포기하면 꼴찌+1',
    choices: P({ mulliganWhen: 'firstTee', concede: 'mukgalchi', concedeStyle: 'volley', concedeBy: 'otherTeam', ob: 'e5', lost: 'e5', giveUp: 'lastPlus1' }) },
  { id: 'amateur', name: '일반 아마추어 룰', desc: '국내 일반 관행: OB티·해저드티, 먹갈치 OK, 페어웨이 디봇·프리퍼드 라이, 벙커 정리, 더블파 상한',
    choices: P({ mulliganWhen: 'teeOnly', concede: 'mukgalchi', concedeStyle: 'soccer', concedeBy: 'others3', ob: 'obTee', lost: 'quick', penaltyArea: 'hazardTee', drop: 'in',
      cartPath: 'in1', divot: 'fairway', preferredLies: 'e3fw', bunker: 'rake', stones: 'free', rain: 'lift', maxScore: 'doublePar', giveUp: 'doublePar', puttOrder: 'ready' }) },
  { id: 'fun', name: '명랑골프 룰', desc: '빠르고 관대하게: 은갈치 OK, 해저드는 제일 잘 친 공 옆, 디봇·라이 모두 리플레이스',
    choices: P({ mulliganWhen: 'any', concede: 'eungalchi', concedeStyle: 'soccer', concedeBy: 'otherTeam', ob: 'obTee', lost: 'quick', penaltyArea: 'bestDrive', drop: 'out',
      cartPath: 'anyLine', divot: 'all', preferredLies: 'e3all', bunker: 'rake', tree: 'free', stones: 'free', rain: 'lift', winter: 'tee', maxScore: 'doublePar', giveUp: 'doublePar', puttOrder: 'ready' }) },
  { id: 'business', name: '접대골프 룰', desc: '분위기 우선: OB도 해저드 처리, 벙커 볼 이동 허용, 카트도로 두 클럽',
    choices: P({ mulliganWhen: 'teeOnly', concede: 'eungalchi', concedeStyle: 'soccer', concedeBy: 'otherTeam', ob: 'asHazard', lost: 'quick', penaltyArea: 'secondDrive', drop: 'out',
      cartPath: 'in2', divot: 'all', preferredLies: 'e3all', bunker: 'move', tree: 'free', stones: 'free', rain: 'lift', winter: 'tee', maxScore: 'doublePar', giveUp: 'doublePar', puttOrder: 'ready' }) },
  { id: 'beginner', name: '초보골프 룰', desc: '안전·진행 우선: 벙커 1벌타 밖 드롭, 트리플보기 상한, 나무·돌밭 무벌타',
    choices: P({ mulliganWhen: 'any', concede: 'eungalchi', concedeStyle: 'soccer', concedeBy: 'others3', ob: 'obTee', lost: 'quick', penaltyArea: 'hazardTee', drop: 'out',
      cartPath: 'in2', divot: 'all', preferredLies: 'e3all', bunker: 'out', tree: 'free', stones: 'free', rain: 'lift', winter: 'tee', maxScore: 'triple', giveUp: 'last', puttOrder: 'ready' }) },
  { id: 'couple', name: '부부골프 룰', desc: '다정하게: 발자국 OK, 해저드는 나간 선상, 페어웨이 디봇만 리플레이스',
    choices: P({ mulliganWhen: 'firstTee', concede: 'footstep', concedeStyle: 'soccer', concedeBy: 'otherTeam', ob: 'obTee', lost: 'quick', penaltyArea: 'exitLine', drop: 'in',
      cartPath: 'in1', divot: 'fairway', preferredLies: 'e3fw', bunker: 'rake', tree: 'free', rain: 'lift', winter: 'tee', maxScore: 'doublePar', giveUp: 'doublePar', puttOrder: 'ready' }) },
];

export function isOfficialRecord(choices: Record<string, string>): boolean {
  return RULE_ITEMS.every((r) => r.options.find((o) => o.id === choices[r.id])?.official ?? false);
}

export function ruleSummary(choices: Record<string, string>): { title: string; label: string; official: boolean }[] {
  return RULE_ITEMS.map((r) => {
    const o = r.options.find((x) => x.id === choices[r.id]) ?? r.options[0];
    return { title: r.title, label: o.label, official: !!o.official };
  });
}

export function maxStrokesFromRules(choices: Record<string, string>): 'none' | 'doublePar' | 'tripleBogey' {
  return choices.maxScore === 'doublePar' ? 'doublePar' : choices.maxScore === 'triple' ? 'tripleBogey' : 'none';
}

/** 홀 포기 점수: 같은 홀 다른 참가자 타수로 계산(포기한 사람 제외). 해당 없으면 null */
export function giveUpStrokes(rule: string, par: number, others: number[]): number | null {
  if (rule === 'doublePar') return par * 2;
  const worst = others.length ? Math.max(...others) : par * 2;
  if (rule === 'last') return worst;
  if (rule === 'lastPlus1') return worst + 1;
  return null;
}
