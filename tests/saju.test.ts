import { describe, it, expect } from 'vitest';
import { sajuChart, solarTermTime, pillarText, pillarHanja, koreaOffsetMin, tenGod, yearFortune, sajuMatch, sajuTeams, stemName, branchName } from '../src/lib/saju';

const kst = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
describe('사주: 절기 시각(한국천문연구원·일본 국립천문대 발표값과 비교, ±1.5분)', () => {
  const near = (iso: string) => Date.parse(iso + ':00Z') - 9 * 3600000;
  const close = (target: number, iso: string) => {
    const t = solarTermTime(target, near(iso));
    expect(Math.abs(t - near(iso)) / 60000, `${target}° ${kst(t)} vs ${iso}`).toBeLessThan(1.5);
  };
  it('2024 입춘 02-04 17:27 · 경칩 03-05 11:23 · 2027 입춘 02-04 10:46', () => {
    close(315, '2024-02-04T17:27'); close(345, '2024-03-05T11:23'); close(315, '2027-02-04T10:46');
  });
});

describe('사주: 사주팔자', () => {
  it('일주: 2024-01-01 = 갑자일, 2000-01-01 = 무오일', () => {
    expect(pillarText(sajuChart('2024-01-01')!.day)).toBe('갑자');
    expect(pillarText(sajuChart('2000-01-01')!.day)).toBe('무오');
  });
  it('입춘 전후로 년주·월주가 바뀐다(2024 입춘 17:27)', () => {
    const before = sajuChart('2024-02-04', '17:00')!, after = sajuChart('2024-02-04', '18:00')!;
    expect(pillarText(before.year)).toBe('계묘'); expect(pillarText(before.month)).toBe('을축');
    expect(pillarText(after.year)).toBe('갑진'); expect(pillarText(after.month)).toBe('병인'); // 갑년 → 병인월
    expect(pillarHanja(after.year)).toBe('甲辰');
  });
  it('1월생은 전년도 띠(입춘 전)', () => {
    const c = sajuChart('1990-01-15')!;
    expect(pillarText(c.year)).toBe('기사'); expect(c.zodiac).toBe('뱀'); expect(pillarText(c.month)).toBe('정축');
  });
  it('시주: 갑기일 → 갑자시, 서울 평균태양시(약 32분 늦음) 기준', () => {
    const c = sajuChart('2024-01-01', '00:20')!; // 갑자일 0시 20분 → 태양시 전날 23:48 → 자시, 날은 이미 갑자일
    expect(pillarText(c.day)).toBe('갑자'); expect(pillarText(c.hour!)).toBe('갑자');
    const n = sajuChart('2024-01-01', '12:00')!; // 태양시 11:28 → 오시: 갑일 → 경오시
    expect(pillarText(n.hour!)).toBe('경오');
    const late = sajuChart('2023-12-31', '23:40')!; // 태양시 23:08 → 다음 날(갑자일) 자시
    expect(pillarText(late.day)).toBe('갑자'); expect(pillarText(late.hour!)).toBe('갑자');
  });
  it('시간을 모르면 시주 없이 6글자, 오행 개수 합 = 글자 수', () => {
    const a = sajuChart('1981-03-15')!, b = sajuChart('1981-03-15', '09:30')!;
    expect(a.hour).toBeNull(); expect(Object.values(a.counts).reduce((x, y) => x + y)).toBe(6);
    expect(Object.values(b.counts).reduce((x, y) => x + y)).toBe(8);
  });
  it('한국 표준시 변경·서머타임 반영', () => {
    expect(koreaOffsetMin('1958-06-01')).toBe(510 + 60);
    expect(koreaOffsetMin('1987-07-01')).toBe(600);
    expect(koreaOffsetMin('2000-07-01')).toBe(540);
  });
  it('이름 표기: 경금·병화·오화', () => {
    expect(stemName(6)).toBe('경금'); expect(stemName(2)).toBe('병화'); expect(branchName(6)).toBe('오화');
  });
});

describe('사주: 십신·연운·궁합', () => {
  it('십신: 경금 일간 기준', () => {
    expect(tenGod(6, 6)).toBe('비견'); expect(tenGod(6, 7)).toBe('겁재');
    expect(tenGod(6, 8)).toBe('식신'); expect(tenGod(6, 0)).toBe('편재'); expect(tenGod(6, 3)).toBe('정관'); expect(tenGod(6, 5)).toBe('정인');
  });
  it('2027 정미년 운세: 상반기 천간(정화)·하반기 지지(미토)', () => {
    const f = yearFortune(sajuChart('1980-05-10', '08:00')!, 2027);
    expect(pillarText(f.pillar)).toBe('정미');
    expect(f.lines.length).toBeGreaterThanOrEqual(3);
    expect(f.lines[0]).toContain('정화');
  });
  it('궁합: 상극·충은 감점, 천간합·상생은 가점', () => {
    const a = sajuChart('2024-01-01')!; // 갑자일(갑목)
    const b = sajuChart('2024-01-06')!; // 기사일(기토) → 갑기합
    const c = sajuChart('2024-01-07')!; // 경오일(경금) → 금극목 상극 + 자오충
    expect(sajuMatch(a, b).score).toBeGreaterThan(0);
    const ac = sajuMatch(a, c); expect(ac.clash).toBe(true); expect(ac.score).toBeLessThan(0);
  });
  it('4명 팀: 같은 팀 안의 상극을 피한다', () => {
    const ps = [['a', '2024-01-01'], ['b', '2024-01-07'], ['c', '2024-01-06'], ['d', '2024-01-10']].map(([id, d]) => ({ id, name: id, handicap: 10, chart: sajuChart(d)! }));
    const t = sajuTeams(ps)!;
    expect(t.teams[0].includes('a') && t.teams[0].includes('b')).toBe(false);
    expect(t.why).toHaveLength(2);
  });
});
