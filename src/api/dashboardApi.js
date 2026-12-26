import {db} from '../db/db.js';
import {effectsOf, transferKindOf} from '../db/transactionRules.js';
import {monthRange, shiftMonth} from '../utils/month.js';
import {todayLocal} from '../utils/parseTransactionText.js';

// PC 대시보드 한 화면에 필요한 집계를 한 번에 계산한다.

const TREND_MONTHS = 12;
const TREND_MIN = 6; // 데이터가 적어도 그래프에 이만큼은 보임
const AVERAGE_MONTHS = 3;

const sum = (list, type) => list.reduce((acc, t) => (t.type === type ? acc + t.amount : acc), 0);

const savingOf = (list, assetMap) => list.reduce((acc, t) => {
  if (t.type !== 'TRANSFER') return acc;
  const kind = transferKindOf(assetMap.get(t.assetId)?.type, assetMap.get(t.toAssetId)?.type);
  return acc + (kind === 'SAVING' ? t.amount : kind === 'WITHDRAWAL' ? -t.amount : 0);
}, 0);

const totalsOf = (list, assetMap) => ({
  income : sum(list, 'INCOME'), expense : sum(list, 'EXPENSE'), netSaving : savingOf(list, assetMap),
});

// 거래 하나가 잔액 있는 자산 전체 합계에 준 변화 (자산끼리 옮긴 이체는 0)
const balanceChange = (t, assetMap) => effectsOf(assetMap, t)
  .filter((e) => assetMap.get(e.assetId)?.balance != null && e.types.includes(assetMap.get(e.assetId).type))
  .reduce((acc, e) => acc + e.delta, 0);

// month 'YYYY-MM', today 'YYYY-MM-DD'
//   months     : 추이 [{month, income, expense, netSaving, assets(월말 자산 합계), hasData}]
//   current    : 그 달 합계, previous : 비교 대상 합계. 이번 달이면 지난달의 같은 날까지만 (comparedToDay)
//   categories : 그 달 지출 카테고리 [{categoryId, name, color, icon, totalAmount, count, average}]
//   averageMonths : 평균에 쓴 지난 달 수 (데이터가 있는 달만, 최대 3)
//   cumulative : 날짜별 누적 지출 [{day, current, previous}]. 아직 안 온 날은 null
//   largest    : 금액이 큰 지출 5건
export const getDashboard = async (month, today = todayLocal()) => {
  const [transactions, assets, categories] = await Promise.all([
    db.transactions.toArray(), db.assets.toArray(), db.categories.toArray(),
  ]);
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const byMonth = new Map();
  for (const t of transactions) {
    const key = t.transactionDate.slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(t);
  }
  const of = (m) => byMonth.get(m) ?? [];
  const firstMonth = [...byMonth.keys()].sort()[0] ?? month;

  // 월말 자산 합계: 지금 잔액에서 그 뒤 거래의 변화를 거꾸로 뺌
  const balanceNow = assets.reduce((acc, a) => acc + (a.balance ?? 0), 0);
  const changes = transactions.map((t) => [t.transactionDate.slice(0, 7), balanceChange(t, assetMap)]);
  const assetsAt = (m) => changes.reduce((acc, [key, delta]) => (key > m ? acc - delta : acc), balanceNow);

  const months = Array.from({length : TREND_MONTHS}, (_, i) => shiftMonth(month, i - TREND_MONTHS + 1))
    .filter((m, i) => m >= firstMonth || i >= TREND_MONTHS - TREND_MIN)
    .map((m) => ({
      month : m, ...totalsOf(of(m), assetMap), assets : m >= firstMonth ? assetsAt(m) : null, hasData : m >= firstMonth,
    }));

  const prevMonth = shiftMonth(month, -1);
  const isCurrent = month === today.slice(0, 7);
  const todayDay = Number(today.slice(8));
  const dayOf = (t) => Number(t.transactionDate.slice(8));
  const prevList = of(prevMonth).filter((t) => !isCurrent || dayOf(t) <= todayDay);

  // 카테고리별 지출과 지난 달들의 평균
  const averageOf = Array.from({length : AVERAGE_MONTHS}, (_, i) => shiftMonth(month, -1 - i)).filter((m) => m >= firstMonth);
  const spentIn = (m) => {
    const sums = new Map();
    for (const t of of(m)) {
      if (t.type !== 'EXPENSE') continue;
      const s = sums.get(t.categoryId) ?? {amount : 0, count : 0};
      sums.set(t.categoryId, {amount : s.amount + t.amount, count : s.count + 1});
    }
    return sums;
  };
  const past = averageOf.map(spentIn);
  const categoryRows = [...spentIn(month)].map(([id, {amount, count}]) => ({
    categoryId : id,
    name : categoryMap.get(id)?.name ?? '-',
    color : categoryMap.get(id)?.color ?? null,
    icon : categoryMap.get(id)?.icon ?? null,
    totalAmount : amount,
    count,
    average : past.length ? Math.round(past.reduce((acc, m) => acc + (m.get(id)?.amount ?? 0), 0) / past.length) : null,
  })).sort((a, b) => b.totalAmount - a.totalAmount);

  // 날짜별 누적 지출
  const daysIn = (m) => Number(monthRange(m).to.slice(8));
  const cumulate = (m) => {
    const daily = Array(daysIn(m)).fill(0);
    for (const t of of(m)) if (t.type === 'EXPENSE') daily[dayOf(t) - 1] += t.amount;
    let running = 0;
    return daily.map((v) => (running += v));
  };
  const [curDays, prevDays] = [cumulate(month), prevMonth >= firstMonth ? cumulate(prevMonth) : []];
  const lastDay = isCurrent ? todayDay : month > today.slice(0, 7) ? 0 : curDays.length;
  const cumulative = Array.from({length : Math.max(curDays.length, prevDays.length)}, (_, i) => ({
    day : i + 1,
    current : i < Math.min(lastDay, curDays.length) ? curDays[i] : null,
    previous : prevDays[i] ?? null,
  }));

  return {
    month,
    months,
    current : {...totalsOf(of(month), assetMap), assets : assetsAt(month)},
    previous : prevMonth >= firstMonth ? {...totalsOf(prevList, assetMap), assets : assetsAt(prevMonth)} : null,
    comparedToDay : isCurrent && todayDay < daysIn(month) ? todayDay : null,
    averageMonths : past.length,
    categories : categoryRows,
    cumulative,
    largest : of(month).filter((t) => t.type === 'EXPENSE').sort((a, b) => b.amount - a.amount).slice(0, 5)
      .map((t) => ({...t, category : categoryMap.get(t.categoryId) ?? null})),
  };
};
