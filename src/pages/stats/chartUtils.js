import {useState} from "react";

// 대시보드·통계 화면 공용 차트 값·함수 (컴포넌트는 charts.jsx)

export const MOBILE_QUERY = '(max-width: 640px)';
export const won = (v) => `${Number(v).toLocaleString()}원`;
export const signedWon = (v) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${won(Math.abs(v))}`;
export const percent = (part, total) => (total > 0 ? `${Math.round((part / total) * 1000) / 10}%` : '-');

// 축 눈금용 축약 표기 (12만, 1.2억)
export const compactWon = (v) => {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000000) return `${sign}${(abs / 100000000).toFixed(1)}억`;
  if (abs >= 10000) return `${sign}${Math.round(abs / 10000)}만`;
  return v.toLocaleString();
};

// 표·요약용 축약 표기 (3.5만, 1.2억). 축 눈금보다 한 자리 더 정밀
export const shortWon = (v) => {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const trim = (n) => String(Math.round(n * 10) / 10);
  if (abs >= 100000000) return `${sign}${trim(abs / 100000000)}억`;
  if (abs >= 10000) return `${sign}${trim(abs / 10000)}만`;
  return v.toLocaleString();
};

export const axisTick = {fill : 'var(--color-text-muted)', fontSize : 12};
export const tooltipStyle = {
  background : 'var(--color-surface)',
  border : '1px solid var(--color-border)',
  borderRadius : 8,
  fontSize : 13,
  color : 'var(--color-text)',
};

// 색이 없는 항목(사용자 카테고리 등)에 차례로 쓰는 색. "기타" 묶음은 --series-muted
const FALLBACK_COLORS = ['#1baf7a', '#eda100', '#e87ba4', '#6250d6', '#008300', '#e34948', '#2a78d6', '#eb6834'];
export const OTHER_COLOR = 'var(--series-muted)';
export const colorOf = (item, index) => item.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length];

// 막대/원형 표시 방식. 화면을 다시 열어도 유지되도록 localStorage에 저장
const CHART_MODE_KEY = 'chartMode';
export function useChartMode() {
  const [mode, setModeState] = useState(() => {
    try {
      return localStorage.getItem(CHART_MODE_KEY) === 'bar' ? 'bar' : 'donut';
    } catch {
      return 'donut';
    }
  });
  const setMode = (value) => {
    setModeState(value);
    try {
      localStorage.setItem(CHART_MODE_KEY, value);
    } catch {
      // 저장소를 못 쓰면 이번 화면에서만 유지
    }
  };
  return [mode, setMode];
}

// 상위 topN개 + 나머지를 "기타"로 묶음 (기타는 key가 null이라 클릭해도 이동하지 않음)
export const groupTop = (items, topN) => {
  const colored = items.map((item, i) => ({...item, color : colorOf(item, i)}));
  if (!topN || colored.length <= topN + 1) return colored;
  const rest = colored.slice(topN);
  return [
    ...colored.slice(0, topN),
    {
      key : null,
      name : `기타 ${rest.length}개`,
      totalAmount : rest.reduce((sum, i) => sum + i.totalAmount, 0),
      color : OTHER_COLOR,
    },
  ];
};

// 자산별 사용: 그 달 type 금액이 있는 자산 [{key, asset, amount}] (큰 순).
// 체크카드 사용은 체크카드 행에 표시하고, 연결 계좌에서는 중복 합산을 뺀 계좌 자체 사용만
export const assetRowsOf = (usage, assets, type) => {
  const key = type === 'EXPENSE' ? 'expense' : 'income';
  const assetMap = new Map((assets ?? []).map((a) => [a.id, a]));
  const viaCard = new Map();
  for (const u of usage ?? []) {
    const a = assetMap.get(u.assetId);
    if (a?.type === 'CHECK_CARD' && a.linkedAssetId != null) {
      viaCard.set(a.linkedAssetId, (viaCard.get(a.linkedAssetId) ?? 0) + u[key]);
    }
  }
  return (usage ?? [])
    .map((u) => ({key : u.assetId, asset : assetMap.get(u.assetId), amount : u[key] - (viaCard.get(u.assetId) ?? 0)}))
    .filter((r) => r.asset && r.amount > 0)
    .sort((a, b) => b.amount - a.amount);
};
