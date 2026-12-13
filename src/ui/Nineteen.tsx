import { useState } from 'react';
import { useApp } from './common';
import { AREA_LABEL, FOOD_GROUPS, FOOD_FILTERS, VENUE_FILTERS, ANY, TRANSPORT_LABEL, buildQuery, mapLinks, transportAdvice, getLocation, randomFood, carCount, unassigned, type Area, type Transport, type CarPlan } from '../lib/nineteen';

export default function Nineteen() {
  const { state, dispatch } = useApp();
  const recent = state.rounds.find((r) => r.status !== 'setup');
  const group = state.groups.find((g) => g.id === recent?.groupId);
  const [area, setArea] = useState<Area>('near10');
  const [course, setCourse] = useState(recent?.courseName ?? '');
  const [waypoint, setWaypoint] = useState('');
  const [seoul, setSeoul] = useState('');
  const [foods, setFoods] = useState<string[]>([]);
  const [venue, setVenue] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const [drinking, setDrinking] = useState(false);
  const [mode, setMode] = useState<Transport>('own');
  const [gps, setGps] = useState<string | null>(null);
  const [newRegular, setNewRegular] = useState('');
  const q = buildQuery({ area, courseName: course, waypoint, seoulArea: seoul, foods, venue });
  const adv = transportAdvice(drinking, mode);
  // '상관없음'은 다른 선택과 함께 쓰지 않음
  const toggle = (arr: string[], v: string, set: (x: string[]) => void) => set(v === ANY ? (arr.includes(ANY) ? [] : [ANY]) : arr.includes(v) ? arr.filter((x) => x !== v) : [...arr.filter((x) => x !== ANY), v]);
  const [picked, setPicked] = useState<string | null>(null);
  const [spin, setSpin] = useState(0);
  const roll = () => { const f = randomFood(Math.random, picked ?? undefined); setPicked(f); setFoods([f]); setSpin((x) => x + 1); };
  const allOn = foods.length >= FOOD_FILTERS.length;
  // 귀가 차량
  const players = recent?.data.players ?? [];
  const cars: Record<string, CarPlan> = recent?.cars ?? {};
  const setCar = (pid: string, p: Partial<CarPlan>) => recent && dispatch({ t: 'patchRound', id: recent.id, patch: { cars: { ...cars, [pid]: { ...(cars[pid] ?? { drive: false }), ...p } } } });
  const auto = carCount(cars);
  const total = recent?.carTotal ?? auto;
  const setTotal = (n: number | null) => recent && dispatch({ t: 'patchRound', id: recent.id, patch: { carTotal: n } });
  const [localCars, setLocalCars] = useState(1);
  const left = unassigned(players.map((p) => p.id), cars);

  return (
    <>
      <header className="top"><h1>19번 홀</h1></header>
      <div className="wrap">
        <div className="card" style={{ background: 'var(--green)', color: '#f7f2e6', border: 0 }}>
          <h2 style={{ color: 'var(--gold)' }}>라운딩의 완성, 19번 홀</h2>
          <p className="small" style={{ margin: 0 }}>{recent ? `${recent.courseName || '오늘 라운딩'} · ${recent.data.players.map((p) => p.name).join(', ')}` : '라운딩 기록이 없어도 검색할 수 있습니다.'}</p>
          <p className="small" style={{ margin: '6px 0 0', color: '#e6dcc4' }}>식사 비용은 GOLD와 무관하며 참가자 합의로 나눕니다(SCORE › 결과 › 공동 비용).</p>
        </div>
        <div className="card">
          <h2>어디서 만날까요</h2>
          <div className="events">{(Object.keys(AREA_LABEL) as Area[]).map((a) => <button key={a} className={`chip ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>{AREA_LABEL[a]}</button>)}</div>
          {['near5', 'near10', 'near20min'].includes(area) && <label className="f" style={{ marginTop: 8 }}>골프장<input type="text" value={course} onChange={(e) => setCourse(e.target.value)} placeholder="골프장 이름" /></label>}
          {['wayHome', 'midpoint', 'everyone'].includes(area) && <label className="f" style={{ marginTop: 8 }}>경유·중간 지역<input type="text" value={waypoint} onChange={(e) => setWaypoint(e.target.value)} placeholder="예: 하남, 판교, 분당" /></label>}
          {area === 'seoulArea' && <label className="f" style={{ marginTop: 8 }}>서울 지역<input type="text" value={seoul} onChange={(e) => setSeoul(e.target.value)} placeholder="예: 강남역, 여의도" /></label>}
          {area === 'regular' && <div style={{ marginTop: 8 }}>
            {group ? <>
              <p className="small">{group.name}의 단골 19번 홀</p>
              <div className="list">{group.regular19.map((x) => <div key={x} className="li"><span>{x}</span><a className="btn sm" href={mapLinks(x)[0].url} target="_blank" rel="noreferrer">지도</a></div>)}</div>
              <div className="row" style={{ marginTop: 6 }}><input type="text" value={newRegular} onChange={(e) => setNewRegular(e.target.value)} placeholder="단골 식당 이름 추가" style={{ flex: 1 }} />
                <button className="btn sm" disabled={!newRegular.trim()} onClick={() => { dispatch({ t: 'upsertGroup', g: { ...group, regular19: [...group.regular19, newRegular.trim()] } }); setNewRegular(''); }}>추가</button></div>
            </> : <p className="small mute">최근 라운딩에 연결된 모임이 없습니다. MY GOLF › 우리 모임에서 모임을 만들고 라운딩 설정 시 모임을 불러오세요.</p>}
          </div>}
          <button className="btn sm" style={{ marginTop: 8 }} onClick={async () => { try { const l = await getLocation(); setGps(`현재 위치 확인(정확도 약 ${Math.round(l.accuracy)}m). 식당 좌표 데이터가 연결되지 않아 거리 계산은 지도 앱에서 확인하세요.`); } catch (e) { setGps((e as Error).message); } }}>현재 위치 사용</button>
          {gps && <p className="small mute">{gps}</p>}
        </div>
        <div className="card">
          <h2>무엇을 먹을까요</h2>
          <div className="row wrap" style={{ gap: 6, marginBottom: 8 }}>
            <button className="btn sm primary" onClick={roll}>🎲 랜덤으로 골라 줘</button>
            <button className={`chip ${allOn ? 'on' : ''}`} onClick={() => setFoods(allOn ? [] : [...FOOD_FILTERS])}>전체 다 좋아요</button>
            <button className={`chip ${foods.includes(ANY) ? 'on' : ''}`} onClick={() => toggle(foods, ANY, setFoods)}>상관없음</button>
          </div>
          {picked && <div key={spin} className="foodpick">오늘의 메뉴는… <b>{picked}</b>! <span className="small mute">(마음에 안 들면 한 번 더)</span></div>}
          {FOOD_GROUPS.map((g) => <div key={g.title} style={{ marginBottom: 6 }}>
            <div className="small mute" style={{ margin: '4px 0' }}>{g.title}</div>
            <div className="events">{g.items.map((f) => <button key={f} className={`chip ${foods.includes(f) || allOn ? 'on' : ''}`} onClick={() => toggle(allOn ? [] : foods, f, setFoods)}>{f}</button>)}</div>
          </div>)}
          {(allOn || foods.includes(ANY)) && <p className="small mute" style={{ margin: '4px 0' }}>메뉴 상관없이 "맛집"으로 찾아요.</p>}
          {!allOn && foods.length > 3 && <p className="small mute" style={{ margin: '4px 0' }}>검색어에는 앞의 3개만 넣어요({foods.slice(0, 3).join(', ')}).</p>}
          <h3>분위기·편의</h3>
          <div className="events">{VENUE_FILTERS.map((f) => <button key={f} className={`chip ${venue.includes(f) ? 'on' : ''}`} onClick={() => toggle(venue, f, setVenue)}>{f}</button>)}</div>
          <label className="f" style={{ marginTop: 8 }}>1인 예산(원, 참고용)<input type="number" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="예: 50000" /></label>
          <label className="check"><input type="checkbox" checked={drinking} onChange={(e) => setDrinking(e.target.checked)} /><span>술을 마시는 모임</span></label>
        </div>
        <div className="card">
          <h2>추천 검색</h2>
          {q.error ? <p className="small warnc">{q.error}</p> : <>
            <p><b>“{q.query}”</b></p>
            {q.note && <p className="small mute">{q.note}</p>}
            {budget && <p className="small mute">예산 {Number(budget).toLocaleString('ko-KR')}원 — 가격대는 지도 앱 정보로 확인하세요.</p>}
            <div className="row">{mapLinks(q.query).map((l) => <a key={l.name} className="btn primary" href={l.url} target="_blank" rel="noreferrer">{l.name}</a>)}</div>
          </>}
          <p className="small mute">식당 상호·영업시간·예약 가능 여부는 실제 확인된 데이터만 표시한다는 원칙에 따라, 식당 데이터 API 연동 전까지 지도 서비스 검색으로 연결합니다. 이 앱은 예약·호출을 대신하지 않습니다.</p>
        </div>
        <div className="card">
          <h2>귀가·이동</h2>
          <div className="events">{(Object.keys(TRANSPORT_LABEL) as Transport[]).map((t) => <button key={t} className={`chip ${mode === t ? 'on' : ''}`} onClick={() => setMode(t)}>{TRANSPORT_LABEL[t]}</button>)}</div>
          <p className={`small ${adv.ok ? '' : 'bad'}`} style={{ fontWeight: adv.ok ? 400 : 700 }}>{adv.text}</p>
          {drinking && <p className="small">음주 시 안전한 귀가: 대리운전 · 택시 · 대중교통 · 술을 마시지 않는 동반자 카풀</p>}
          <h3 style={{ marginTop: 12 }}>🚗 차량 · 차 대수</h3>
          {players.length > 0 ? <>
            <div className="carlist">
              {players.map((p) => { const c = cars[p.id] ?? { drive: false }; const drivers = players.filter((x) => x.id !== p.id && cars[x.id]?.drive);
                return <div key={p.id} className="carrow">
                  <b>{p.name}</b>
                  <div className="row" style={{ gap: 4 }}>
                    <button className={`chip ${c.drive ? 'on' : ''}`} onClick={() => setCar(p.id, { drive: true, rideWith: undefined })}>🚗 내 차</button>
                    <button className={`chip ${!c.drive ? 'on' : ''}`} onClick={() => setCar(p.id, { drive: false })}>동승·기타</button>
                  </div>
                  {c.drive ? <input type="text" placeholder="차종(선택) 예: 카니발" maxLength={20} value={c.car ?? ''} onChange={(e) => setCar(p.id, { car: e.target.value })} />
                    : <select value={c.rideWith ?? ''} onChange={(e) => setCar(p.id, { rideWith: e.target.value || undefined })}>
                      <option value="">누구 차? (미정·택시·대리)</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name} 차{cars[d.id]?.car ? ` (${cars[d.id]!.car})` : ''}</option>)}</select>}
                  {drinking && c.drive && <span className="small bad">음주 시 대리운전!</span>}
                </div>; })}
            </div>
            <div className="carsum">
              <span>오늘 차 <b className="num">{total}</b>대</span>
              <span className="mstep"><button aria-label="차 대수 빼기" onClick={() => setTotal(Math.max(0, total - 1))}>−</button><button aria-label="차 대수 더하기" onClick={() => setTotal(total + 1)}>+</button></span>
              {recent?.carTotal != null && recent.carTotal !== auto && <button className="btn sm ghost" onClick={() => setTotal(null)}>운전자 수({auto}대)로</button>}
            </div>
            {players.map((p) => cars[p.id]?.drive ? <p key={p.id} className="small" style={{ margin: '2px 0' }}>🚗 {p.name}{cars[p.id]!.car ? `(${cars[p.id]!.car})` : ''}: {[p.name, ...players.filter((x) => cars[x.id]?.rideWith === p.id && !cars[x.id]?.drive).map((x) => x.name)].join(', ')}</p> : null)}
            {left.length > 0 && <p className="small mute" style={{ margin: '2px 0' }}>이동 방법 미정: {left.map((id) => players.find((p) => p.id === id)?.name).join(', ')}</p>}
          </> : <div className="carsum"><span>차 대수 <b className="num">{localCars}</b>대</span>
            <span className="mstep"><button aria-label="차 대수 빼기" onClick={() => setLocalCars(Math.max(0, localCars - 1))}>−</button><button aria-label="차 대수 더하기" onClick={() => setLocalCars(localCars + 1)}>+</button></span>
            <span className="small mute">라운딩을 만들면 참가자별로 입력할 수 있어요</span></div>}
          <a className="btn sm" style={{ marginTop: 8 }} href={mapLinks(`${seoul || waypoint || course || ''} 대리운전`).slice(-1)[0].url} target="_blank" rel="noreferrer">지도에서 대리운전 찾기</a>
        </div>
      </div>
    </>
  );
}
