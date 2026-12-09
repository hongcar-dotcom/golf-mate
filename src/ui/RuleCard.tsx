import { useState } from 'react';
import type { SavedRound } from './store';
import { ruleSummary, isOfficialRecord, RULE_PRESETS } from '../lib/rules';
import { copyText, useApp } from './common';

export function ruleCardText(r: SavedRound): string {
  const rs = ruleSummary(r.rules.choices);
  const preset = RULE_PRESETS.find((p) => p.id === r.rules.presetId)?.name ?? '사용자 맞춤';
  return [
    `⛳ GOLF MATE 오늘의 룰 (v${r.rules.version})`,
    `${r.courseName || '골프장 미입력'} · ${r.data.players.map((p) => p.name).join(', ')}`,
    `게임: ${r.config.name} · 시작 ${r.config.startGold}G (게임 내 가상 점수, 현금 교환 불가)`,
    `룰: ${preset} · ${isOfficialRecord(r.rules.choices) ? '공식 규칙 기반' : '친목 특례 포함'}`,
    ...rs.filter((x) => !x.official).map((x) => `· ${x.title}: ${x.label}`),
    '1번 홀부터 19번 홀까지, 골프의 모든 즐거움.',
  ].join('\n');
}

/** 카카오톡 등에 붙여 넣을 이미지 생성(canvas → PNG). 미리보기 환경에서는 길게 눌러 저장 */
function drawCard(r: SavedRound): string {
  const lines = ruleCardText(r).split('\n');
  const W = 1080, pad = 64, lh = 46;
  const H = pad * 2 + 120 + lines.length * lh;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0f3d2e'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c9a96e'; g.lineWidth = 6; g.strokeRect(24, 24, W - 48, H - 48);
  g.fillStyle = '#c9a96e'; g.font = '700 56px Outfit, "Noto Sans KR", sans-serif'; g.fillText('GOLF MATE', pad, pad + 56);
  g.fillStyle = '#f7f2e6'; g.font = '600 34px "Noto Sans KR", sans-serif';
  lines.slice(1).forEach((l, i) => {
    let t = l;
    while (g.measureText(t).width > W - pad * 2 && t.length > 4) t = t.slice(0, -2);
    g.fillText(t === l ? l : t + '…', pad, pad + 130 + i * lh);
  });
  return c.toDataURL('image/png');
}

export function RuleCard({ r }: { r: SavedRound }) {
  const { toast } = useApp();
  const [img, setImg] = useState<string | null>(null);
  const rs = ruleSummary(r.rules.choices);
  const fr = rs.filter((x) => !x.official);
  return (
    <div className="rulecard">
      <h3>오늘의 룰 카드 · v{r.rules.version}</h3>
      <p style={{ margin: '0 0 6px' }}>{r.config.name} · 시작 {r.config.startGold}G</p>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {fr.length ? fr.map((x) => <li key={x.title}>{x.title}: {x.label}</li>) : <li>모든 항목 공식 규칙</li>}
      </ul>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm gold" onClick={async () => toast((await copyText(ruleCardText(r))) ? '룰 카드 문구를 복사했습니다 — 카카오톡에 붙여 넣으세요' : '복사가 차단되었습니다. 아래 이미지를 길게 눌러 저장하세요')}>카톡용 문구 복사</button>
        <button className="btn sm" onClick={() => setImg(drawCard(r))}>이미지 만들기</button>
      </div>
      {img && <img src={img} alt="오늘의 룰 카드 이미지" style={{ width: '100%', marginTop: 10, borderRadius: 10 }} />}
      {img && <p className="small" style={{ margin: '6px 0 0', color: '#e6dcc4' }}>이미지를 길게 눌러 저장·공유하세요.</p>}
    </div>
  );
}
