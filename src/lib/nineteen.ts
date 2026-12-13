// 19번 홀 — 라운딩의 완성. 실제 식당 데이터·예약 API가 연결되어 있지 않으므로
// 지도 서비스 검색 링크를 만들어 넘겨주고, 예약·호출이 완료된 것처럼 표시하지 않는다.

export const ANY = '상관없음';
export const FOOD_GROUPS: { title: string; items: string[] }[] = [
  { title: '고기', items: ['한우', '소고기', '돼지고기', '삼겹살', '갈비', '오리', '닭요리', '백숙', '곱창', '보쌈·족발'] },
  { title: '한식', items: ['한정식', '쌈밥', '두부요리', '순두부', '국밥', '해장국', '추어탕', '전골', '막국수', '냉면', '칼국수', '한식뷔페', '분식'] },
  { title: '해산물', items: ['횟집', '장어', '매운탕', '아귀찜', '해물찜', '조개구이', '대게'] },
  { title: '세계 음식', items: ['중식', '일식', '오마카세', '이자카야', '양식', '스테이크', '파스타', '피자', '베트남', '태국', '인도'] },
  { title: '가볍게', items: ['치킨', '카페', '브런치', '베이커리', '디저트'] },
];
export const FOOD_FILTERS = FOOD_GROUPS.flatMap((g) => g.items);
/** 분위기·편의: 화면 라벨 → 지도 검색어(빈 문자열이면 검색어에 넣지 않고 참고만) */
export const VENUE_KEYWORD: Record<string, string> = {
  '편안한': '', '험블한(소박한)': '', '가성비': '가성비', '분위기 좋은': '분위기 좋은', '고급스러운': '고급', '노포·오래된 맛집': '노포',
  '조용한': '', '시끌벅적': '', '프라이빗 룸': '프라이빗 룸', '단체석': '단체', '접대': '접대', '부부동반': '', '가족·아이 OK': '', '뷰 맛집': '뷰',
  '야외·테라스': '테라스', '주차': '', '늦게까지 영업': '', '대리 잘 잡히는 곳': '', '반려동물 동반': '애견동반', [ANY]: '',
};
export const VENUE_FILTERS = Object.keys(VENUE_KEYWORD);

/** 메뉴 고르기 결과를 검색어용으로 정리: 상관없음·전체면 '맛집' */
export function foodTerms(foods: string[]): string[] {
  if (!foods.length || foods.includes(ANY) || foods.length >= FOOD_FILTERS.length) return [];
  return foods;
}
export function randomFood(rnd = Math.random, exclude?: string): string {
  const pool = FOOD_FILTERS.filter((f) => f !== exclude);
  return pool[Math.floor(rnd() * pool.length)];
}

export type Area = 'near5' | 'near10' | 'near20min' | 'wayHome' | 'midpoint' | 'everyone' | 'seoulArea' | 'regular';
export const AREA_LABEL: Record<Area, string> = {
  near5: '골프장 5km 이내', near10: '골프장 10km 이내', near20min: '골프장 20분 이내', wayHome: '서울 가는 길',
  midpoint: '골프장~서울 중간 지점', everyone: '모두의 귀가 동선 최적 지점', seoulArea: '서울 지정 지역', regular: '우리 모임 단골',
};

export interface NineteenQuery { area: Area; courseName: string; region?: string; seoulArea?: string; waypoint?: string; foods: string[]; venue: string[]; budget?: number }

/** 검색어 생성. 위치 정보가 부족하면 이유를 반환 */
export function buildQuery(q: NineteenQuery): { query: string; note?: string; error?: string } {
  const ft = foodTerms(q.foods);
  const food = ft.length ? ft.slice(0, 3).join(' ') : '맛집';
  const venue = q.venue.map((v) => VENUE_KEYWORD[v] ?? v).filter(Boolean).join(' ');
  const tail = [food, venue].filter(Boolean).join(' ');
  switch (q.area) {
    case 'near5': case 'near10': case 'near20min':
      if (!q.courseName.trim()) return { query: '', error: '골프장 이름을 입력하거나 현재 위치 검색을 사용하세요.' };
      return { query: `${q.courseName} 근처 ${tail}`, note: `${AREA_LABEL[q.area]} — 거리 필터는 지도 앱에서 확인하세요(앱 내 거리 계산은 식당 좌표 데이터 연결 후 제공).` };
    case 'wayHome': case 'midpoint': case 'everyone':
      if (!q.waypoint?.trim()) return { query: '', error: '경유 지역(예: 하남, 판교, 분당)을 입력하세요. 경로 기반 자동 추천은 지도 API 연동 후 제공됩니다.' };
      return { query: `${q.waypoint} ${tail}` };
    case 'seoulArea':
      if (!q.seoulArea?.trim()) return { query: '', error: '서울 지역(예: 강남역, 여의도)을 입력하세요.' };
      return { query: `${q.seoulArea} ${tail}` };
    case 'regular':
      return { query: '', error: '우리 모임 단골은 MY GOLF > 우리 모임에서 저장한 곳을 보여줍니다.' };
  }
}

export function mapLinks(query: string) {
  const e = encodeURIComponent(query);
  return [
    { name: '카카오맵에서 보기', url: `https://map.kakao.com/link/search/${e}` },
    { name: '네이버 지도에서 보기', url: `https://map.naver.com/p/search/${e}` },
  ];
}

export type Transport = 'own' | 'carpool' | 'taxi' | 'daeri' | 'transit';
export const TRANSPORT_LABEL: Record<Transport, string> = { own: '각자 차량', carpool: '카풀', taxi: '택시', daeri: '대리운전', transit: '대중교통' };

/** 음주 운전자에게 직접 운전을 권하지 않는다 */
export function transportAdvice(drinking: boolean, mode: Transport): { ok: boolean; text: string } {
  if (drinking && (mode === 'own' || mode === 'carpool'))
    return { ok: false, text: '음주 예정이라면 직접 운전하지 마세요. 대리운전·택시·대중교통 또는 술을 마시지 않는 동반자의 카풀을 이용하세요.' };
  const t: Record<Transport, string> = {
    own: '각자 차량으로 이동합니다. 식당 주차 가능 여부를 미리 확인하세요.',
    carpool: '술을 마시지 않는 운전자를 미리 정하세요.',
    taxi: '택시 앱에서 직접 호출하세요(이 앱은 호출하지 않음).',
    daeri: '대리운전 앱에서 직접 호출하세요(이 앱은 호출·예약하지 않음). 골프장에서 서울까지는 대기 시간이 길 수 있어 미리 요청을 권합니다.',
    transit: '지도 앱의 대중교통 길찾기를 이용하세요.',
  };
  return { ok: true, text: t[mode] };
}

/** GPS 요청(권한 거부·미지원·시간초과를 모두 처리) */
export function getLocation(timeoutMs = 8000): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return reject(new Error('이 기기에서는 위치 기능을 사용할 수 없습니다. 골프장을 직접 선택하세요.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === 1 ? '위치 권한이 거부되었습니다. 골프장을 직접 선택하세요.' : e.code === 3 ? '위치 확인 시간이 초과되었습니다. 직접 선택하세요.' : '위치를 확인할 수 없습니다. 직접 선택하세요.')),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}

/** 귀가 차량: 참가자별 운전·동승 */
export interface CarPlan { drive: boolean; car?: string; rideWith?: string }
export function carCount(plans: Record<string, CarPlan>): number {
  return Object.values(plans).filter((p) => p.drive).length;
}
/** 동승자를 정하지 않은 비운전자 목록 */
export function unassigned(ids: string[], plans: Record<string, CarPlan>): string[] {
  return ids.filter((id) => !plans[id]?.drive && !(plans[id]?.rideWith && plans[plans[id]!.rideWith!]?.drive));
}
