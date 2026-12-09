import { useState } from 'react';
import type { Component, ComponentSlot, EventCode, GameConfig, Player, PenaltyComp, TeamScheme } from '../engine/types';
import { eventLabel } from '../engine/engine';
import { GAMES, GAMES_BY_ID, PENALTY_PRESETS } from '../engine/catalog';
import { validateConfig, penaltyRange } from '../engine/composer';
import type { HoleInfo } from '../engine/types';

function Num({ label, value, onChange, min = 0, step = 1, allowEmpty }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; min?: number; step?: number; allowEmpty?: boolean }) {
  return (
    <label className="f">{label}
      <input type="number" inputMode="numeric" min={min} step={step} value={value ?? ''} placeholder={allowEmpty ? '없음' : ''}
        onChange={(e) => { const v = e.target.value; onChange(v === '' ? (allowEmpty ? undefined : 0) : Number(v)); }} />
    </label>
  );
}
function Sel<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <label className="f">{label}<select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
}
function Tog({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
}

const SCHEMES: [TeamScheme, string][] = [['fixed', '18홀 고정'], ['frontBack', '전반·후반 변경'], ['rotate', 'N홀마다 교체'], ['random', 'N홀마다 무작위'], ['draw', '매 홀 뽑기'],
  ['prevHole14', '직전 홀 1·4위 vs 2·3위'], ['prevHole12', '직전 홀 1·2위 vs 3·4위'], ['cumulative14', '누적 1·4위 vs 2·3위'], ['manual', '홀마다 직접 선택(좌탄우탄·롱기짤)']];
const CARD_POOL: EventCode[] = ['OB', 'BUNKER', 'THREE_PUTT', 'TRIPLE_PLUS', 'HAZARD', 'TREE', 'CARTPATH', 'DOUBLE_PAR', 'LOST_BALL', 'WHIFF'];
const BONUS_POOL: EventCode[] = ['HOLE_IN_ONE', 'ALBATROSS', 'EAGLE', 'BIRDIE', 'PAR', 'PAR_STREAK3', 'BIRDIE_STREAK2', 'FIRST_BIRDIE', 'LAST_HOLE_BIRDIE', 'BOUNCE_BACK',
  'NEAREST', 'LONGEST', 'STRAIGHT', 'CHIP_IN', 'SAND_SAVE', 'GIR', 'FIR', 'ONE_PUTT', 'NO_PUTT', 'MISSION_OK', 'BINGO', 'BANGO', 'BONGO'];

export function SlotEditor({ slot, players, onChange, onRemove }: { slot: ComponentSlot; players: Player[]; onChange: (c: Component) => void; onRemove?: () => void }) {
  const c = slot.comp;
  const set = (p: Partial<Component>) => onChange({ ...c, ...p } as Component);
  const def = GAMES_BY_ID[slot.gameId];
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row between"><b>{slot.label}</b><span className="row">{slot.role === 'main' ? <span className="badge">메인</span> : <span className="badge">서브</span>}{onRemove && <button className="btn sm ghost" onClick={onRemove}>삭제</button>}</span></div>
      {def?.holeFormula && <p className="small mute" style={{ margin: '4px 0 8px' }}>{def.holeFormula}</p>}
      <div className="grid2">
        {c.kind === 'skins' && <>
          <Num label="홀당 GOLD" value={c.holeValue} onChange={(v) => set({ holeValue: v ?? 0 })} />
          <Sel label="방식" value={c.mode} options={[['pool', '공동 풀 시상'], ['perOpponent', '패자 각자 → 승자']]} onChange={(v) => set({ mode: v })} />
          <Sel label="동점" value={c.tie} options={[['carry', '다음 홀 이월'], ['split', '공동 시상'], ['void', '무승부(미배분)'], ['toEventPool', '이벤트 풀로']]} onChange={(v) => set({ tie: v })} />
          <Num label="최대 이월 횟수" value={c.maxCarry} allowEmpty onChange={(v) => set({ maxCarry: v })} />
          <Sel label="마지막 홀 잔여" value={c.lastHole} options={[['split', '동점자 공동 시상'], ['burn', '소멸'], ['toEventPool', '이벤트 풀'], ['returnPool', '공동 풀 잔류']]} onChange={(v) => set({ lastHole: v })} />
          <Sel label="스코어" value={c.basis} options={[['gross', '그로스'], ['net', '핸디캡(네트)']]} onChange={(v) => set({ basis: v })} />
          <Num label="후반 홀당(차등, 비우면 동일)" value={c.backNineValue} allowEmpty onChange={(v) => set({ backNineValue: v })} />
          <Num label="파3 홀 GOLD(차등)" value={c.valueByPar?.[3]} allowEmpty onChange={(v) => set({ valueByPar: { ...c.valueByPar, 3: v } })} />
        </>}
        {c.kind === 'segmentRank' && <>
          <label className="f">순위별 시상(쉼표)<input type="text" value={c.payout.join(',')} onChange={(e) => set({ payout: e.target.value.split(',').map((x) => Number(x.trim()) || 0) })} /></label>
          <Sel label="동점" value={c.tie} options={[['split', '공동 시상(분할)'], ['void', '미배분'], ['carry', '다음 구간 이월']]} onChange={(v) => set({ tie: v })} />
          <Sel label="지급원" value={c.source} options={[['pool', '공동 풀'], ['issue', '시스템 발행']]} onChange={(v) => set({ source: v })} />
          <p className="small mute" style={{ gridColumn: '1/-1', margin: 0 }}>구간 {c.segments.length}개 · {c.segments.map((s) => `${s[0]}~${s[s.length - 1]}`).join(', ')}{c.hiddenHoles ? ` · 숨김홀 ${c.hiddenHoles.join(',')}` : ''}</p>
        </>}
        {c.kind === 'strokeDiff' && <>
          <Num label="타당 GOLD" value={c.unit} onChange={(v) => set({ unit: v ?? 1 })} />
          <Sel label="범위" value={c.scope} options={[['round', '18홀 총타'], ['hole', '홀마다']]} onChange={(v) => set({ scope: v })} />
          <Num label="홀당 최대 타수 차" value={c.perHoleCap} allowEmpty onChange={(v) => set({ perHoleCap: v })} />
        </>}
        {c.kind === 'matchPlay' && <>
          <Num label="홀 승리당 GOLD" value={c.value} onChange={(v) => set({ value: v ?? 0 })} />
          {c.nassau && <Num label="나소 전반/후반/전체 각" value={c.nassau.front} onChange={(v) => set({ nassau: { front: v ?? 0, back: v ?? 0, total: v ?? 0 } })} />}
        </>}
        {c.kind === 'teamMatch' && <>
          <Num label="점당 GOLD" value={c.value} onChange={(v) => set({ value: v ?? 0 })} />
          <Sel label="스코어 비교" value={c.compare} options={[['sum', '합산'], ['best', '베스트볼'], ['worst', '워스트볼'], ['bestWorst', '베스트+워스트'], ['vegas', '라스베이거스 숫자']]} onChange={(v) => set({ compare: v })} />
          <Sel label="팀 편성" value={c.team.scheme} options={SCHEMES} onChange={(v) => set({ team: { ...c.team, scheme: v } })} />
          {(c.team.scheme === 'rotate' || c.team.scheme === 'random') && <Num label="N홀마다" value={c.team.every ?? 3} min={1} onChange={(v) => set({ team: { ...c.team, every: v ?? 3 } })} />}
          {players.length === 4 && ['fixed', 'frontBack', 'rotate', 'prevHole14', 'prevHole12'].includes(c.team.scheme) &&
            <Sel label={`${players[0].name}의 (첫) 파트너`} value={(c.team.fixedA?.[1] ?? players[1].id)} options={players.slice(1).map((p) => [p.id, p.name])} onChange={(v) => set({ team: { ...c.team, fixedA: [players[0].id, v] } })} />}
          <Sel label="무승부" value={c.tie} options={[['carry', '다음 홀 이월'], ['void', '무승부']]} onChange={(v) => set({ tie: v })} />
          <Sel label="스코어" value={c.basis} options={[['gross', '그로스'], ['net', '네트']]} onChange={(v) => set({ basis: v })} />
          {c.compare === 'vegas' && <Tog label="버디 시 상대 숫자 뒤집기" value={!!c.vegasBirdieFlip} onChange={(v) => set({ vegasBirdieFlip: v })} />}
        </>}
        {c.kind === 'lone' && <>
          <Num label="건당 GOLD" value={c.value} onChange={(v) => set({ value: v ?? 0 })} />
          <Num label="독립군 배수" value={c.loneMultiplier} min={1} onChange={(v) => set({ loneMultiplier: v ?? 1 })} />
          {!c.wolf && <Sel label="비교" value={c.compare} options={[['vsEach', '1:1 각각'], ['vsBest', '연합군 최고 스코어']]} onChange={(v) => set({ compare: v })} />}
        </>}
        {c.kind === 'honestJohn' && <>
          <label className="f">순위별 시상(쉼표)<input type="text" value={c.payout.join(',')} onChange={(e) => set({ payout: e.target.value.split(',').map((x) => Number(x.trim()) || 0) })} /></label>
          <Num label="정확 일치 보너스" value={c.exactBonus} allowEmpty onChange={(v) => set({ exactBonus: v })} />
          <Num label="잘 친 경우 오차 가중" value={c.betterWeight} step={0.5} onChange={(v) => set({ betterWeight: v ?? 1 })} />
          <Num label="못 친 경우 오차 가중" value={c.worseWeight} step={0.5} onChange={(v) => set({ worseWeight: v ?? 1 })} />
        </>}
        {c.kind === 'penalty' && <PenaltyEditor c={c} set={set} />}
        {c.kind === 'bonus' && <>
          <Sel label="지급원" value={c.source} options={[['issue', '시스템 발행'], ['eventPool', '이벤트 풀'], ['pool', '공동 풀'], ['fromEach', '다른 참가자 각자에게서']]} onChange={(v) => set({ source: v })} />
          <div style={{ gridColumn: '1/-1' }} className="events">
            {BONUS_POOL.map((code) => {
              const it = c.items.find((i) => i.code === code);
              return <button key={code} className={`chip bon ${it ? 'on' : ''}`} onClick={() => set({ items: it ? c.items.filter((i) => i.code !== code) : [...c.items, { code, value: 5 }] })}>{eventLabel(code)}{it ? ` ${it.value}G` : ''}</button>;
            })}
          </div>
          {c.items.map((it, i) => <Num key={it.code} label={`${eventLabel(it.code)} GOLD`} value={it.value} onChange={(v) => set({ items: c.items.map((x, j) => (j === i ? { ...x, value: v ?? 0 } : x)) })} />)}
        </>}
        {c.kind === 'cards' && <>
          <Sel label="카드 수" value={String(c.cards.length) as '3'} options={[['3', '3장'], ['5', '5장'], ['7', '7장'], ['10', '10장']]} onChange={(v) => set({ cards: CARD_POOL.slice(0, Number(v)) })} />
          <Num label="카드당 차감" value={c.valueEach} onChange={(v) => set({ valueEach: v ?? 0 })} />
          <Tog label="버디 시 카드 1장 반납" value={c.birdieRemoves} onChange={(v) => set({ birdieRemoves: v })} />
          <Tog label="미션 성공 시 반납" value={c.missionRemoves} onChange={(v) => set({ missionRemoves: v })} />
          <Tog label="전반·후반 카드 초기화" value={c.resetAtTurn} onChange={(v) => set({ resetAtTurn: v })} />
          <Sel label="차감 GOLD 행선" value={c.destination} options={[['pool', '공동 풀'], ['penaltyPool', '페널티 풀(최하위 위로)'], ['burn', '소멸']]} onChange={(v) => set({ destination: v })} />
          <p className="small mute" style={{ gridColumn: '1/-1', margin: 0 }}>카드: {c.cards.map(eventLabel).join(' · ')}</p>
        </>}
        {c.kind === 'snake' && <>
          <Num label="기본 차감" value={c.base} onChange={(v) => set({ base: v ?? 0 })} />
          <Num label="3퍼트마다 증가" value={c.increment} onChange={(v) => set({ increment: v ?? 0 })} />
        </>}
        {c.kind === 'rabbit' && <Num label="9·18홀 보유 시 각자에게서" value={c.value} onChange={(v) => set({ value: v ?? 0 })} />}
      </div>
    </div>
  );
}

function PenaltyEditor({ c, set }: { c: PenaltyComp; set: (p: Partial<PenaltyComp>) => void }) {
  const all = [...new Map([...Object.values(PENALTY_PRESETS).flatMap((p) => p.items), ...c.items].map((i) => [i.code, i])).values()];
  return <>
    <Sel label="프리셋" value={c.preset} options={Object.entries(PENALTY_PRESETS).map(([k, v]) => [k, v.name])} onChange={(v) => set({ preset: v, items: PENALTY_PRESETS[v].items.map((i) => ({ ...i })) })} />
    <Sel label="적용 대상(OECD)" value={c.target.type} options={[['all', '전원'], ['aboveStart', '본전 초과자만'], ['gainedAtLeast', '+N G 이상 획득자'], ['leader', '현재 1위만'], ['top2', '현재 상위 2명']]} onChange={(v) => set({ target: { ...c.target, type: v } })} />
    {c.target.type === 'gainedAtLeast' && <Num label="N(G)" value={c.target.threshold} onChange={(v) => set({ target: { ...c.target, threshold: v } })} />}
    <Num label="적용 시작 홀" value={c.target.fromHole} allowEmpty min={1} onChange={(v) => set({ target: { ...c.target, fromHole: v } })} />
    <Num label="적용 종료 홀" value={c.target.toHole} allowEmpty min={1} onChange={(v) => set({ target: { ...c.target, toHole: v } })} />
    <Num label="홀당 차감 상한" value={c.perHoleCap} allowEmpty onChange={(v) => set({ perHoleCap: v })} />
    <Num label="라운드 차감 상한" value={c.roundCap} allowEmpty onChange={(v) => set({ roundCap: v })} />
    <Sel label="차감 GOLD 행선" value={c.destination} options={[['pool', '공동 풀 회수'], ['eventPool', '이벤트 풀 적립'], ['penaltyPool', '페널티 풀 → 최하위 위로'], ['burn', '소멸']]} onChange={(v) => set({ destination: v })} />
    <Sel label="여러 페널티 동시" value={c.perHoleFirstOnly ? 'first' : c.mostSevereOnly ? 'max' : 'sum'} options={[['sum', '합산'], ['max', '가장 큰 것만'], ['first', '홀당 최초 1회만']]} onChange={(v) => set({ perHoleFirstOnly: v === 'first', mostSevereOnly: v === 'max' })} />
    <Tog label="같은 이벤트 반복 시 횟수만큼" value={c.countRepeats} onChange={(v) => set({ countRepeats: v })} />
    <div style={{ gridColumn: '1/-1' }} className="events">
      {all.map((it) => {
        const on = c.items.find((i) => i.code === it.code);
        return <button key={it.code} className={`chip pen ${on ? 'on' : ''}`} onClick={() => set({ items: on ? c.items.filter((i) => i.code !== it.code) : [...c.items, { ...it }] })}>{it.label ?? eventLabel(it.code)}{on ? ` −${on.value}` : ''}</button>;
      })}
    </div>
    {c.items.map((it, i) => <Num key={it.code} label={`${it.label ?? eventLabel(it.code)} 차감`} value={it.value} onChange={(v) => set({ items: c.items.map((x, j) => (j === i ? { ...x, value: v ?? 0 } : x)) })} />)}
    {PENALTY_PRESETS[c.preset]?.note && <p className="small warnc" style={{ gridColumn: '1/-1', margin: 0 }}>{PENALTY_PRESETS[c.preset].note}</p>}
  </>;
}

export function ConfigEditor({ config, players, holes, seed, onChange }: { config: GameConfig; players: Player[]; holes: HoleInfo[]; seed: string; onChange: (c: GameConfig) => void }) {
  const [adding, setAdding] = useState('');
  const set = (p: Partial<GameConfig>) => onChange({ ...config, ...p });
  const checks = validateConfig(config, players);
  const pr = penaltyRange(config);
  const addable = GAMES.filter((g) => g.implementation === 'engine' && g.build);
  return (
    <div className="list">
      <ul className="check-list" aria-live="polite">
        {checks.map((c, i) => <li key={i} className={`lv-${c.level}`}>{c.level === 'error' ? '수정 필요: ' : c.level === 'warn' ? '주의: ' : ''}{c.text}{c.fix ? ` → ${c.fix}` : ''}</li>)}
        {!checks.some((c) => c.level !== 'info') && <li className="lv-info">호환성 검사 통과</li>}
      </ul>
      {config.slots.map((s, i) => (
        <SlotEditor key={s.uid} slot={s} players={players}
          onChange={(comp) => set({ slots: config.slots.map((x, j) => (j === i ? { ...x, comp } : x)) })}
          onRemove={config.slots.length > 1 ? () => set({ slots: config.slots.filter((_, j) => j !== i) }) : undefined} />
      ))}
      <div className="row">
        <select aria-label="서브 게임 추가" value={adding} onChange={(e) => setAdding(e.target.value)} style={{ flex: 1 }}>
          <option value="">+ 서브 게임·보너스·페널티 추가</option>
          {addable.map((g) => <option key={g.id} value={g.id}>[{g.category}] {g.nameKo}</option>)}
        </select>
        <button className="btn sm" disabled={!adding} onClick={() => {
          const built = GAMES_BY_ID[adding].build!({ players, holes, seed });
          set({ ...(built.patch?.poolFunding === 'contribute' && config.poolFunding !== 'contribute' ? { poolFunding: 'contribute', eventReserve: built.patch.eventReserve ?? 0 } : {}),
            slots: [...config.slots, ...built.slots.map((s) => ({ ...s, role: 'sub' as const }))] });
          setAdding('');
        }}>추가</button>
      </div>
      <details className="adv">
        <summary>공통 설정 (시작 GOLD·공동 풀·보호 모드)</summary>
        <div className="grid2" style={{ marginTop: 8 }}>
          <Num label="1인 시작 GOLD(무료)" value={config.startGold} onChange={(v) => set({ startGold: v ?? 100 })} />
          <Sel label="공동 GOLD 풀" value={config.poolFunding} options={[['none', '사용 안 함'], ['contribute', '시작 GOLD를 풀에 적립']]} onChange={(v) => set({ poolFunding: v })} />
          <Num label="이벤트 시상 확보량" value={config.eventReserve} onChange={(v) => set({ eventReserve: v ?? 0 })} />
          <Sel label="종료 시 남은 풀" value={config.poolLeftover} options={[['splitEqual', '균등 배분'], ['toLeader', '1위에게'], ['burn', '소멸']]} onChange={(v) => set({ poolLeftover: v })} />
          <Sel label="잔고 부족 시" value={config.floor} options={[['none', '음수 허용(순수 점수제)'], ['zero', '0G 이하로 내려가지 않음']]} onChange={(v) => set({ floor: v })} />
          <Num label="홀당 최대 차감" value={config.perHoleLossCap} allowEmpty onChange={(v) => set({ perHoleLossCap: v })} />
          <Num label="라운드 최대 차감" value={config.roundLossCap} allowEmpty onChange={(v) => set({ roundLossCap: v })} />
          <Sel label="게임 계산용 홀 최대 타수" value={config.maxStrokes} options={[['doublePar', '더블파'], ['tripleBogey', '트리플보기'], ['none', '상한 없음']]} onChange={(v) => set({ maxStrokes: v })} />
        </div>
        <p className="small mute">참가자별 다른 시작 GOLD는 MY GOLF &gt; 게임 제작소에서 설정할 수 있습니다. 현금 충전·증자·판돈 추가 기능은 없습니다.</p>
      </details>
      {pr.lines.length > 0 && <div className="card small" style={{ padding: 12 }}><b>페널티 예상 범위(1인)</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{pr.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
    </div>
  );
}
