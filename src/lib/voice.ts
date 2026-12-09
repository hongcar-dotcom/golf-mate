// 음성 스코어 입력 파서(베타). 예: "철수 5 영희 4 민수 보기 지훈 파"
const NUM: Record<string, number> = {
  하나: 1, 한: 1, 일: 1, 둘: 2, 두: 2, 이: 2, 셋: 3, 세: 3, 삼: 3, 넷: 4, 네: 4, 사: 4, 다섯: 5, 오: 5, 여섯: 6, 육: 6,
  일곱: 7, 칠: 7, 여덟: 8, 팔: 8, 아홉: 9, 구: 9, 열: 10, 십: 10,
};
const REL: Record<string, number> = { 홀인원: -99, 알바트로스: -3, 이글: -2, 버디: -1, 파: 0, 보기: 1, 더블: 2, 더블보기: 2, 트리플: 3, 트리플보기: 3, 양파: 99 };

export function parseVoice(text: string, players: { id: string; name: string }[], par: number): Record<string, number> {
  const out: Record<string, number> = {};
  const clean = text.replace(/[,.]/g, ' ').replace(/타/g, ' ').replace(/\s+/g, ' ').trim();
  // 이름 위치 찾기
  const hits = players
    .map((p) => ({ p, i: clean.indexOf(p.name) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i);
  hits.forEach((h, k) => {
    const end = k + 1 < hits.length ? hits[k + 1].i : clean.length;
    const seg = clean.slice(h.i + h.p.name.length, end).trim().split(' ')[0] ?? '';
    let v: number | null = null;
    if (/^\d+$/.test(seg)) v = parseInt(seg, 10);
    else if (seg in REL) v = REL[seg] === -99 ? 1 : REL[seg] === 99 ? par * 2 : par + REL[seg];
    else if (seg in NUM) v = NUM[seg];
    if (v != null && v > 0 && v < 20) out[h.p.id] = v;
  });
  return out;
}
