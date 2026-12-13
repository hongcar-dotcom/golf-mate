import { describe, it, expect } from 'vitest';
import { newRoomCode, normalizeCode, roomId, roomKey, seal, open, newer, holeCheck, liveKey, parseKey, editText, CODE_CHARS } from '../src/lib/live';
import { reducer, emptyState, type SavedRound } from '../src/ui/store';

describe('함께하기: 방 코드·암호화', () => {
  it('방 코드는 헷갈리는 글자 없는 6자리, 입력 정리', () => {
    for (let i = 0; i < 50; i++) { const c = newRoomCode(); expect(c).toMatch(/^[A-Z2-9]{6}$/); for (const ch of c) expect(CODE_CHARS).toContain(ch); }
    expect(normalizeCode(' k7m-2qx ')).toBe('K7M2QX');
    expect(normalizeCode('K7M2Q')).toBeNull();
    expect(normalizeCode('K7M2Q0')).toBeNull(); // 0은 코드에 없음
  });
  it('같은 코드 = 같은 방 ID, 서버 경로에 코드가 드러나지 않음', async () => {
    const a = await roomId('K7M2QX'), b = await roomId('K7M2QX'), c = await roomId('K7M2QY');
    expect(a).toBe(b); expect(a).not.toBe(c); expect(a).toHaveLength(24); expect(a).not.toContain('K7M2QX');
  });
  it('암호화 왕복, 다른 코드로는 열 수 없음', async () => {
    const k = await roomKey('K7M2QX');
    const s = await seal(k, { value: { strokes: 4 }, name: '홍' });
    expect(s).not.toContain('홍');
    expect(await open(k, s)).toEqual({ value: { strokes: 4 }, name: '홍' });
    expect(await open(await roomKey('K7M2QY'), s)).toBeNull();
  });
});

describe('함께하기: 병합·더블체크', () => {
  it('최종 수정 우선, 같은 시각이면 기기 ID 순(결정론)', () => {
    expect(newer({ at: 2, by: 'a' }, { at: 1, by: 'z' })).toBe(true);
    expect(newer({ at: 1, by: 'a' }, { at: 2, by: 'a' })).toBe(false);
    expect(newer({ at: 5, by: 'b' }, { at: 5, by: 'a' })).toBe(true);
    expect(newer({ at: 5, by: 'a' }, { at: 5, by: 'b' })).toBe(false);
    expect(newer({ at: 1, by: 'a' }, undefined)).toBe(true);
    expect(parseKey(liveKey(12, 'p_x1'))).toEqual({ hole: 12, pid: 'p_x1' });
  });
  it('확인 뒤 수정되면 그 확인은 재확인 필요로 바뀐다', () => {
    const members = ['d1', 'd2'].map((device) => ({ device, name: device, at: Date.now() }));
    const stamps = { [liveKey(3, 'a')]: { at: 100, by: 'd1' }, [liveKey(3, 'b')]: { at: 110, by: 'd1' } };
    expect(holeCheck(3, ['a', 'b'], stamps, { d1: 120, d2: 130 }, members).all).toBe(true);
    const after = { ...stamps, [liveKey(3, 'b')]: { at: 125, by: 'd2' } };
    const c = holeCheck(3, ['a', 'b'], after, { d1: 120, d2: 130 }, members);
    expect(c.all).toBe(false); expect(c.ok).toEqual(['d2']); expect(c.stale).toEqual(['d1']);
    expect(editText(3, { id: 'b', name: '김', handicap: 10 }, { strokes: 5 }, { strokes: 4 })).toBe('3번 홀 김 5→4타로 수정');
  });
  it('원격 점수 반영: 칸·수정 기록·스탬프, 설정은 내 홀 위치를 바꾸지 않음', () => {
    const r = { id: 'r1', data: { players: [{ id: 'a', name: '홍', handicap: 10 }], holes: [], inputs: { 1: { scores: { a: { strokes: 4 } } } }, seed: 's' },
      audit: [], currentHole: 5, status: 'playing', live: { code: 'K7M2QX', stamps: {}, metaAt: 0 } } as unknown as SavedRound;
    let s = { ...emptyState(), rounds: [r] };
    s = reducer(s, { t: 'liveCells', id: 'r1', cells: [{ hole: 1, pid: 'a', key: '1_a', value: { strokes: 3 }, stamp: { at: 9, by: 'd2' }, who: '김' }] });
    expect(s.rounds[0].data.inputs[1].scores.a.strokes).toBe(3);
    expect(s.rounds[0].live!.stamps['1_a']).toEqual({ at: 9, by: 'd2' });
    expect(s.rounds[0].audit[s.rounds[0].audit.length - 1]).toMatchObject({ by: '김', detail: '1홀 a: 4→3' });
    const meta = { ...s.rounds[0], courseName: '새 골프장', currentHole: 1, data: { ...s.rounds[0].data, inputs: {} }, holeExtras: { 2: { wolfChoice: 'LONE' } } } as unknown as SavedRound;
    s = reducer(s, { t: 'liveMeta', id: 'r1', meta, at: 50 });
    expect(s.rounds[0].courseName).toBe('새 골프장');
    expect(s.rounds[0].currentHole).toBe(5);
    expect(s.rounds[0].data.inputs[1].scores.a.strokes).toBe(3);
    expect(s.rounds[0].data.inputs[2].wolfChoice).toBe('LONE');
    // 오래된 설정은 무시
    s = reducer(s, { t: 'liveMeta', id: 'r1', meta: { ...meta, courseName: '옛날' } as SavedRound, at: 40 });
    expect(s.rounds[0].courseName).toBe('새 골프장');
  });
});
