import { useState } from 'react';
import type { Player } from '../engine/types';
import { mbtiTeams, sajuRecommend, bestTeams, isMbti, EL_EMOJI, EL_HANJA, type BestTeams } from '../lib/fun';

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

      {tab === 'saju' && !sj && <p className="small mute">생년월일(양력)을 2명 이상 넣으면 보여 드려요 ({nBirth}/{players.length}).</p>}
      {sj && <>
        <ul className="funlines">{sj.people.map((p) => <li key={p.id}>
          <b>{p.name}</b> {EL_EMOJI[p.element]} {p.pillar}일주 · {p.yang ? '양' : '음'}{p.element}({EL_HANJA[p.element]}) — {p.trait}<br />
          <span className="small">오늘의 행운 클럽 <b>{p.luckyClub}</b> · 행운의 홀 <b>{p.luckyHole}번</b> · {p.tip}</span>
        </li>)}</ul>
        {sj.teams && <><div className="funtheme">☯️ 오행 궁합 추천 팀</div><Teams teams={sj.teams} name={name} />
          <ul className="funlines">{sj.teamWhy.map((l, i) => <li key={i}>{l}</li>)}</ul></>}
        {!sj.teams && players.length === 4 && <p className="small mute">4명 모두 생년월일을 넣으면 오행 궁합으로 팀도 추천해 드려요.</p>}
        <ul className="funlines">{sj.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </>}

      {(mb || sj) && <div className="row" style={{ gap: 8, marginTop: 6 }}>
        <button className="btn" onClick={reroll}>🔄 다시 섞기</button>
        {teams && <button className="btn primary" onClick={() => onApply([...teams[0], ...teams[1]])}>이 팀으로 정하기</button>}
      </div>}
      <p className="small mute" style={{ margin: '6px 0 0' }}>MBTI·사주는 재미로 보는 기능이에요(과학적 근거 없음, 사주는 태어난 날의 일간만 봄). 팀 배정은 참가자 순서를 바꿔 고정팀 게임의 A팀(앞 2명)·B팀(뒤 2명)이 되게 해요.</p>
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
