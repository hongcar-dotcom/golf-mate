import { useState } from 'react';
import type { Player } from '../engine/types';
import { mbtiTeams, sajuRecommend, bestTeams, isMbti, EL_EMOJI, EL_HANJA, type BestTeams } from '../lib/fun';
import { sajuChart, sajuTeams, sajuMatch, yearFortune, stemName, STEM_HANJA, STEM_EL } from '../lib/saju';
import { SajuMini } from './Saju';

/** 참가자 단계의 "재미로 팀 짜기" 카드: MBTI 편성 / 생년월일 사주(일간) 음양오행 추천 */
export function FunCard({ players, onApply }: { players: Player[]; onApply: (order: string[]) => void }) {
  const [tab, setTab] = useState<'mbti' | 'saju'>('mbti');
  const [seed, setSeed] = useState(() => String(Date.now()));
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? '';
  const nMbti = players.filter((p) => isMbti(p.mbti)).length;
  const nBirth = players.filter((p) => p.birth).length;
  const mb = tab === 'mbti' ? mbtiTeams(players, seed) : null;
  const sj = tab === 'saju' ? sajuRecommend(players, seed) : null;
  const teams = mb?.teams ?? sj?.teams ?? null;
  const reroll = () => setSeed(String(Date.now()) + Math.random());
  const [best, setBest] = useState<BestTeams | null>(null);
  const runBest = () => {
    const b = bestTeams(players);
    if (!b) return;
    setBest(b);
    onApply([...b.teams[0], ...b.teams[1]]);
  };

  return (
    <div className="funcard">
      <button className="btn primary chalddeok" disabled={players.length !== 4} onClick={runBest}>💞 찰떡궁합 팀 배정</button>
      <p className="small mute" style={{ margin: '4px 0 0' }}>{players.length !== 4 ? '4명일 때 2:2 팀을 배정해요.' : '핸디·성별·MBTI·음양오행 중 입력된 것만 보고 가장 잘 맞는 2:2 팀을 골라 바로 배정해요. 아무것도 안 넣어도 핸디로 균형을 맞춰요.'}</p>
      {best && <div className="funbest">
        <div className="funtheme" style={{ marginTop: 0 }}>💞 찰떡궁합 배정 완료 <span className="small mute">({best.used.join('·')} 반영)</span></div>
        <Teams teams={best.teams} name={name} />
        <ul className="funlines">{best.reasons.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </div>}
      <hr style={{ border: 0, borderTop: '1px dashed var(--line)', margin: '10px 0 6px' }} />
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <b>🎲 재미로 보기</b>
        <div className="row" style={{ gap: 6 }}>
          <button className={'chip' + (tab === 'mbti' ? ' on' : '')} onClick={() => setTab('mbti')}>MBTI</button>
          <button className={'chip' + (tab === 'saju' ? ' on' : '')} onClick={() => setTab('saju')}>사주 오행</button>
        </div>
      </div>

      {tab === 'mbti' && !mb && <p className="small mute">{players.length !== 4 ? '4명일 때 2:2 팀을 짜 드려요.' : `4명 모두 MBTI를 고르면 보여 드려요 (${nMbti}/4).`}</p>}
      {mb && <>
        <div className="funtheme">{mb.theme}</div>
        <Teams teams={mb.teams} name={name} />
        <ul className="funlines">{mb.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </>}

      {tab === 'saju' && !sj && <p className="small mute">생년월일(양력)을 2명 이상 넣으면 보여 드려요 ({nBirth}/{players.length}). 태어난 시간까지 넣으면 사주팔자 8글자가 모두 나와요.</p>}
      {sj && <SajuPanel players={players} onApply={onApply} name={name} />}
      {sj && <>
        <ul className="funlines">{sj.people.map((p) => <li key={p.id}>
          <b>{p.name}</b> {EL_EMOJI[p.element]} {p.pillar}일주 · {p.yang ? '양' : '음'}{p.element}({EL_HANJA[p.element]}) — {p.trait}<br />
          <span className="small">오늘의 행운 클럽 <b>{p.luckyClub}</b> · 행운의 홀 <b>{p.luckyHole}번</b> · {p.tip}</span>
        </li>)}</ul>
        <ul className="funlines">{sj.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </>}

      {(mb || sj) && <div className="row" style={{ gap: 8, marginTop: 6 }}>
        <button className="btn" onClick={reroll}>🔄 다시 섞기</button>
        {tab === 'mbti' && teams && <button className="btn primary" onClick={() => onApply([...teams[0], ...teams[1]])}>이 팀으로 정하기</button>}
      </div>}
      <p className="small mute" style={{ margin: '6px 0 0' }}>MBTI·사주는 재미로 보는 기능이에요(과학적 근거 없음). 사주는 양력 생일·태어난 시간으로 년·월·일·시주를 계산해요. 팀 배정은 참가자 순서를 바꿔 고정팀 게임의 A팀(앞 2명)·B팀(뒤 2명)이 되게 해요.</p>
    </div>
  );
}

function Teams({ teams, name }: { teams: [string[], string[]]; name: (id: string) => string }) {
  return (
    <div className="funteams">
      <div><span className="small mute">A팀</span><b>{teams[0].map(name).join(' · ')}</b></div>
      <span className="vs">VS</span>
      <div><span className="small mute">B팀</span><b>{teams[1].map(name).join(' · ')}</b></div>
    </div>
  );
}

/** 사주팔자 + 2027 운세 요약 + 상극 피하는 궁합 팀 */
function SajuPanel({ players, onApply, name }: { players: Player[]; onApply: (order: string[]) => void; name: (id: string) => string }) {
  const [done, setDone] = useState<ReturnType<typeof sajuTeams>>(null);
  const charts = players.map((p) => ({ p, c: sajuChart(p.birth ?? '', p.birthTime) })).filter((x) => x.c) as { p: Player; c: NonNullable<ReturnType<typeof sajuChart>> }[];
  const all4 = players.length === 4 && charts.length === 4;
  const pairs: { a: string; b: string; m: ReturnType<typeof sajuMatch> }[] = [];
  for (let i = 0; i < charts.length; i++) for (let j = i + 1; j < charts.length; j++) pairs.push({ a: charts[i].p.name, b: charts[j].p.name, m: sajuMatch(charts[i].c, charts[j].c) });
  pairs.sort((x, y) => y.m.score - x.m.score);
  return (
    <div className="sj-panel">
      {charts.map(({ p, c }) => {
        const f = yearFortune(c, 2027);
        return <div key={p.id} className="sj-person">
          <div className="row between"><b>{p.name}</b><span className="small">{stemName(c.me)}({STEM_HANJA[c.me]}{EL_HANJA[STEM_EL[c.me]]})</span></div>
          <SajuMini name={p.name} birth={p.birth} time={p.birthTime} />
          <span className="small">🐑 2027: 상반기 <b>{f.first.group}</b>({f.first.god}) · 하반기 <b>{f.second.group}</b>({f.second.god}) · 행운색 {f.lucky.color}</span>
        </div>;
      })}
      {all4 && <button className="btn primary" style={{ width: '100%' }} onClick={() => {
        const t = sajuTeams(charts.map(({ p, c }) => ({ id: p.id, name: p.name, handicap: p.handicap, chart: c })));
        if (!t) return; setDone(t); onApply([...t.teams[0], ...t.teams[1]]);
      }}>☯️ 사주 궁합 팀 배정(상극 피하기)</button>}
      {!all4 && players.length === 4 && <p className="small mute">4명 모두 생년월일을 넣으면 상극을 피한 사주 궁합 팀을 배정해 드려요.</p>}
      {done && <div className="funbest">
        <div className="funtheme" style={{ marginTop: 0 }}>☯️ 사주 궁합 팀 {done.clashFree ? '— 같은 팀 상극 없음 ✓' : '— 상극을 최소화했어요'}</div>
        <div className="funteams">
          <div><span className="small mute">A팀</span><b>{done.teams[0].map(name).join(' · ')}</b></div><span className="vs">VS</span>
          <div><span className="small mute">B팀</span><b>{done.teams[1].map(name).join(' · ')}</b></div>
        </div>
        <ul className="funlines">{done.why.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </div>}
      {pairs.length > 0 && <div className="sj-pairs">
        <b className="small">💞 궁합 순위</b>
        {pairs.map((x, i) => <div key={i} className={`sj-pair ${x.m.clash ? 'bad' : x.m.score >= 3 ? 'good' : ''}`}>
          <span>{x.m.clash ? '⚡' : x.m.score >= 3 ? '💚' : '🤝'} {x.a}·{x.b}</span><span className="small">{x.m.why.join(', ')}</span>
        </div>)}
      </div>}
    </div>
  );
}
