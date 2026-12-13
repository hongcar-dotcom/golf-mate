import { useState } from 'react';
import { Modal } from './common';
import {
  sajuChart, yearFortune, tenGod, branchGod, stemName, branchName, STEM_HANJA, BRANCH_HANJA, STEM_EL, BRANCH_EL, EL_COLOR, DAY_MASTER,
  type SajuChart, type Pillar,
} from '../lib/saju';
import { EL_HANJA, type Element } from '../lib/fun';

const COLS = (c: SajuChart): [string, Pillar | null][] => [['시', c.hour], ['일', c.day], ['월', c.month], ['년', c.year]];
const EL_ORDER: Element[] = ['목', '화', '토', '금', '수'];

function Cell({ ch, el, sub, me }: { ch: string; el: Element; sub?: string; me?: boolean }) {
  return <span className={`sj-cell ${me ? 'me' : ''}`} style={{ ['--ec' as string]: EL_COLOR[el] }}><b>{ch}</b>{sub && <small>{sub}</small>}</span>;
}

/** 참가자 칸 안의 작은 사주팔자(누르면 자세히) */
export function SajuMini({ name, birth, time }: { name: string; birth?: string; time?: string }) {
  const [open, setOpen] = useState(false);
  const c = birth ? sajuChart(birth, time) : null;
  if (!c) return null;
  return (
    <>
      <button className="sj-mini" onClick={() => setOpen(true)} aria-label={`${name} 사주팔자 자세히 보기`}>
        <span className="sj-grid">
          {COLS(c).map(([l, p]) => <span key={l} className="sj-col">
            {p ? <><Cell ch={STEM_HANJA[p.stem]} el={STEM_EL[p.stem]} me={l === '일'} /><Cell ch={BRANCH_HANJA[p.branch]} el={BRANCH_EL[p.branch]} /></> : <span className="sj-none">?</span>}
          </span>)}
        </span>
        <span className="small">{stemName(c.me)} · {c.zodiac}띠 ›</span>
      </button>
      <SajuSheet open={open} onClose={() => setOpen(false)} name={name} c={c} hasTime={!!time} />
    </>
  );
}

export function SajuSheet({ open, onClose, name, c, hasTime }: { open: boolean; onClose: () => void; name: string; c: SajuChart; hasTime: boolean }) {
  const f = yearFortune(c, 2027);
  const dm = DAY_MASTER[c.me];
  const total = Object.values(c.counts).reduce((a, b) => a + b, 0);
  return (
    <Modal open={open} onClose={onClose} title={`🔮 ${name}님의 사주팔자`}>
      <SajuTable c={c} />
      {!hasTime && <p className="small mute">태어난 시간을 넣으면 시주(時柱)까지 8글자가 모두 나와요.</p>}
      {c.boundary && <p className="small" style={{ color: 'var(--warn)' }}>⚠️ {c.boundary}</p>}
      <div className="sj-dm"><b>나(일간): {dm.title}</b><br />{dm.nature}<br /><span className="small">⛳ {dm.golf}</span></div>
      <h3 className="sj-h">오행 분포</h3>
      <div className="sj-bars">{EL_ORDER.map((e) => <div key={e} className="sj-bar">
        <span>{e}({EL_HANJA[e]})</span><i><b style={{ width: `${(c.counts[e] / total) * 100}%`, background: EL_COLOR[e] }} /></i><span className="num">{c.counts[e]}</span>
      </div>)}</div>
      <h3 className="sj-h">🐑 2027년 정미년(丁未年) 운세</h3>
      <ul className="funlines">{f.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <div className="sj-lucky">🍀 행운의 기운 <b>{f.lucky.element}({EL_HANJA[f.lucky.element]})</b> · 색 <b>{f.lucky.color}</b> · 숫자 <b>{f.lucky.number}</b> · 아이템 <b>{f.lucky.item}</b></div>
      <p className="small mute">재미로 보는 운세예요(과학적 근거 없음). 양력 생일 기준, 서울 태양시·절기 시각으로 계산했어요. 음력 생일은 양력으로 바꿔 넣어 주세요.</p>
    </Modal>
  );
}

/** 4기둥 표: 천간/지지 한자 + 한글(오행) + 십신 */
export function SajuTable({ c }: { c: SajuChart }) {
  return (
    <div className="sj-table" role="table" aria-label="사주팔자">
      {COLS(c).map(([l, p]) => (
        <div key={l} className="sj-tcol" role="column">
          <span className="sj-lab">{l}주</span>
          {p ? <>
            <span className="small mute">{l === '일' ? '나' : tenGod(c.me, p.stem)}</span>
            <Cell ch={STEM_HANJA[p.stem]} el={STEM_EL[p.stem]} sub={stemName(p.stem)} me={l === '일'} />
            <Cell ch={BRANCH_HANJA[p.branch]} el={BRANCH_EL[p.branch]} sub={branchName(p.branch)} />
            <span className="small mute">{branchGod(c.me, p.branch)}</span>
          </> : <span className="sj-none big">시간<br />미입력</span>}
        </div>
      ))}
    </div>
  );
}
