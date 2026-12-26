import {useNavigate, useSearchParams} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {getCategoryStats, getMonthlyStats, getTagStats} from "../../api/statsApi.js";
import {getDailySums} from "../../api/transactionApi.js";
import {getScheduled} from "../../api/recurringApi.js";
import {getAssets, getAssetUsage} from "../../api/assetApi.js";
import {formatMonthLabel, getCurrentMonth, monthRange, shiftMonth} from "../../utils/month.js";
import {useMediaQuery} from "../../utils/useMediaQuery.js";
import MonthSwitcher from "../../components/common/MonthSwitcher.jsx";
import {ChartCard, ChartModeToggle, DonutChart, RankBarChart} from "./charts.jsx";
import {
  MOBILE_QUERY, axisTick, colorOf, compactWon, percent, shortWon, signedWon, tooltipStyle, useChartMode, won,
} from "./chartUtils.js";
import {TYPE_LABEL} from "../asset/assetLabels.js";
import StatsTabs from "./StatsTabs.jsx";

const DONUT_TOP_N = 6;
const TREND_MONTHS = 6; // 추이에 보여줄 개월 수 (선택 월 포함)
const TAG_TOP_N = 8; // 태그 막대 차트 상위 개수

// 전월 대비 증감 표시. 지출은 늘면 나쁨(빨강), 수입·저축은 늘면 좋음
function Delta({value, goodWhenUp = true}) {
  if (!value) return <span className="delta">전월과 같음</span>;
  const good = goodWhenUp ? value > 0 : value < 0;
  return (
    <span className={`delta ${good ? 'is-good' : 'is-bad'}`}>
      전월 대비 {value > 0 ? '+' : '-'}{shortWon(Math.abs(value))}원
    </span>
  );
}

// 월별 통계 (통계 탭 첫 화면, 예전 홈 화면 내용 포함)
//   KPI(전월 대비) | 수입 배분·카테고리 | 일별 | 카테고리 전월 비교·태그 | 최근 6개월 추이·자산별 사용
// 월·종류는 URL 쿼리 (?month=2026-11&type=EXPENSE)
function MonthStatsPage() {
  const navigate = useNavigate();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [chartMode, setChartMode] = useChartMode();
  const [params, setParams] = useSearchParams();
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month') : getCurrentMonth();
  const type = params.get('type') === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const typeLabel = type === 'EXPENSE' ? '지출' : '수입';
  const prevMonth = shiftMonth(month, -1);

  const update = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(changes).forEach(([k, v]) => next.set(k, String(v)));
    return next;
  }, {replace : true});

  const monthly = useQuery({
    queryKey : ['stats', 'monthly', month],
    queryFn : () => getMonthlyStats(shiftMonth(month, -(TREND_MONTHS - 1)), month),
  });
  const tags = useQuery({
    queryKey : ['stats', 'tags', month, type],
    queryFn : () => getTagStats(month, type),
  });
  const categories = useQuery({
    queryKey : ['stats', 'categories', month, type],
    queryFn : () => getCategoryStats(month, type),
  });
  const prevCategories = useQuery({
    queryKey : ['stats', 'categories', prevMonth, type],
    queryFn : () => getCategoryStats(prevMonth, type),
  });
  const daily = useQuery({
    queryKey : ['transactions', 'daily', monthRange(month)],
    queryFn : () => getDailySums(monthRange(month)),
  });
  const assets = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});
  const usage = useQuery({queryKey : ['assets', 'usage', month], queryFn : () => getAssetUsage(month)});

  // 아직 거래일이 안 된 자동 거래의 지출 (통계 합계에는 들어가지 않음)
  const scheduled = useQuery({queryKey : ['transactions', 'scheduled', month], queryFn : () => getScheduled(month)});
  const scheduledExpense = (scheduled.data ?? []).filter((t) => t.type === 'EXPENSE').reduce((sum, t) => sum + t.amount, 0);

  const monthlyItems = monthly.data?.items ?? [];
  const cur = monthlyItems.at(-1) ?? {income : 0, expense : 0, netSaving : 0};
  const before = monthlyItems.at(-2) ?? {income : 0, expense : 0, netSaving : 0};
  const trendData = monthlyItems.map((m) => ({...m, label : `${Number(m.month.slice(5))}월`}));

  // 수입 배분: 지출 / 저축·투자 / 남은 돈 (해지·인출이 더 많은 달은 저축 0으로 그림)
  const savingShare = Math.max(cur.netSaving, 0);
  const remaining = Math.max(cur.income - cur.expense - savingShare, 0);
  const overspent = cur.expense + savingShare - cur.income;
  const allocationItems = [
    {key : 'EXPENSE', name : '지출', totalAmount : cur.expense, color : 'var(--series-2)'},
    {key : 'SAVING', name : '저축·투자', totalAmount : savingShare, color : 'var(--series-3)'},
    {key : null, name : '남은 돈', totalAmount : remaining, color : 'var(--series-muted)'},
  ];

  // 태그: 원형은 전체(상위 + 기타), 막대는 상위 8개
  const allTagItems = [...(tags.data?.tags ?? [])]
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .map((t) => ({key : t.tagId, categoryId : t.categoryId, name : `#${t.tagName}`, totalAmount : t.totalAmount, color : t.tagColor}));

  // 일별: 그 달의 모든 날을 0으로 채운 뒤 합계를 얹음
  const days = Number(monthRange(month).to.slice(8));
  const sumByDate = new Map((daily.data ?? []).map((d) => [d.date, d]));
  const dailyItems = Array.from({length : days}, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const d = sumByDate.get(date);
    return {date, label : String(i + 1), amount : d ? (type === 'EXPENSE' ? d.expense : d.income) : 0};
  });
  const typeTotal = type === 'EXPENSE' ? cur.expense : cur.income;
  const activeDays = dailyItems.filter((d) => d.amount > 0).length;
  const dailyAvg = Math.round(typeTotal / days);

  // 카테고리 전월 비교: 두 달 중 한 번이라도 나온 카테고리 전부
  const categoryItems = (categories.data?.items ?? []).map((c, i) => ({
    key : c.categoryId, name : c.categoryName, totalAmount : c.totalAmount, color : colorOf(c, i),
    count : c.transactionCount,
  }));
  const prevMap = new Map((prevCategories.data?.items ?? []).map((c) => [c.categoryId, c]));
  const compareRows = [
    ...categoryItems.map((c) => ({...c, prevAmount : prevMap.get(c.key)?.totalAmount ?? 0})),
    ...(prevCategories.data?.items ?? [])
      .filter((p) => !categoryItems.some((c) => c.key === p.categoryId))
      .map((p) => ({key : p.categoryId, name : p.categoryName, totalAmount : 0, prevAmount : p.totalAmount, color : p.color})),
  ];

  // 자산별: 그 달 수입·지출이 있는 자산 (체크카드 사용은 체크카드 행에 표시, 연결 계좌 중복 합산은 빼고 계좌 자체 사용만)
  const assetMap = new Map((assets.data ?? []).map((a) => [a.id, a]));
  const linkedUsage = new Map();
  for (const u of usage.data ?? []) {
    const a = assetMap.get(u.assetId);
    if (a?.type === 'CHECK_CARD' && a.linkedAssetId != null) {
      const prevSum = linkedUsage.get(a.linkedAssetId) ?? {income : 0, expense : 0};
      linkedUsage.set(a.linkedAssetId, {income : prevSum.income + u.income, expense : prevSum.expense + u.expense});
    }
  }
  const assetRows = (usage.data ?? [])
    .map((u) => {
      const linked = linkedUsage.get(u.assetId) ?? {income : 0, expense : 0};
      const amount = type === 'EXPENSE' ? u.expense - linked.expense : u.income - linked.income;
      return {key : u.assetId, asset : assetMap.get(u.assetId), amount};
    })
    .filter((r) => r.asset && r.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const openTransactions = (filter) => navigate(`/transactions?${new URLSearchParams({month, type, ...filter})}`);
  const modeToggle = <ChartModeToggle mode={chartMode} onChange={setChartMode}/>;

  return (
    <div className="page page--wide">
      <StatsTabs type={type} onTypeChange={(value) => update({type : value})}>
        <MonthSwitcher value={month} onChange={(value) => update({month : value})}/>
      </StatsTabs>

      <div className="kpi-row kpi-row--4">
        <div className="card kpi">
          <span className="kpi-label">수입</span>
          <span className="kpi-value">{won(cur.income)}</span>
          <Delta value={cur.income - before.income}/>
        </div>
        <div className="card kpi">
          <span className="kpi-label">지출</span>
          <span className="kpi-value">{won(cur.expense)}</span>
          <Delta value={cur.expense - before.expense} goodWhenUp={false}/>
          {scheduledExpense > 0 && <span className="kpi-sub">예정 {won(scheduledExpense)} 별도</span>}
        </div>
        <div className="card kpi">
          <span className="kpi-label">저축·투자</span>
          <span className="kpi-value">{signedWon(cur.netSaving)}</span>
          <Delta value={cur.netSaving - before.netSaving}/>
        </div>
        <div className="card kpi">
          <span className="kpi-label">수지</span>
          <span className="kpi-value">{signedWon(cur.income - cur.expense)}</span>
          <span className="kpi-sub">저축률 {percent(cur.netSaving, cur.income)}</span>
        </div>
      </div>

      <div className="chart-grid">
        <ChartCard title="수입 배분" isLoading={monthly.isLoading} error={monthly.error}>
          {cur.income === 0 ? (
            <div className="empty-state">{formatMonthLabel(month)} 수입 내역이 없습니다.</div>
          ) : (
            <>
              <DonutChart items={allocationItems} total={Math.max(cur.income, cur.expense + savingShare)}
                          center={{label : '수입', value : won(cur.income)}}
                          onSelect={(item) => (item.key === 'EXPENSE'
                            ? navigate(`/transactions?${new URLSearchParams({month, type : 'EXPENSE'})}`)
                            : navigate(`/transactions?${new URLSearchParams({month, assetType : 'INVESTMENT'})}`))}/>
              {overspent > 0 && <p className="chart-note">수입보다 지출·저축이 {won(overspent)} 많습니다.</p>}
            </>
          )}
        </ChartCard>

        <ChartCard title={`카테고리별 ${typeLabel}`} isLoading={categories.isLoading} error={categories.error}
                   action={modeToggle}>
          {categoryItems.length === 0
            ? <div className="empty-state">{formatMonthLabel(month)} {typeLabel} 내역이 없습니다.</div>
            : chartMode === 'donut'
              ? <DonutChart items={categoryItems} topN={DONUT_TOP_N} center={{label : typeLabel, value : won(typeTotal)}}
                            onSelect={(item) => openTransactions({categoryId : item.key})}/>
              : <RankBarChart items={categoryItems} onSelect={(item) => openTransactions({categoryId : item.key})}/>}
        </ChartCard>
      </div>

      <ChartCard title={`일별 ${typeLabel}`} isLoading={daily.isLoading} error={daily.error}>
        <ResponsiveContainer width="100%" height={isMobile ? 200 : 230}>
          <BarChart data={dailyItems} margin={{top : 8, right : 8, left : 0, bottom : 0}}
                    style={{cursor : 'pointer'}}
                    onClick={(state) => {
                      const d = dailyItems[Number(state?.activeTooltipIndex)];
                      if (d?.amount) openTransactions({day : d.date});
                    }}>
            <CartesianGrid stroke="var(--color-border)" vertical={false}/>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} interval={isMobile ? 4 : 1}/>
            <YAxis tickFormatter={compactWon} tickLine={false} axisLine={false} tick={axisTick} width={isMobile ? 40 : 48}/>
            <Tooltip cursor={{fill : 'var(--color-primary-bg)'}} contentStyle={tooltipStyle}
                     labelFormatter={(label) => `${Number(month.slice(5))}월 ${label}일`}
                     formatter={(v) => [won(v), typeLabel]}/>
            {dailyAvg > 0 && (
              <ReferenceLine y={dailyAvg} stroke="var(--color-text-muted)" strokeDasharray="4 4"/>
            )}
            <Bar dataKey="amount" name={typeLabel} fill={type === 'EXPENSE' ? 'var(--series-2)' : 'var(--series-1)'}
                 radius={[3, 3, 0, 0]} maxBarSize={14}/>
          </BarChart>
        </ResponsiveContainer>
        <p className="chart-hint">
          점선은 하루 평균 {won(dailyAvg)} · {typeLabel}이 있었던 날 {activeDays}일 / {days}일
        </p>
      </ChartCard>

      <div className="chart-grid">
        <ChartCard title={`카테고리 전월 비교 (${Number(prevMonth.slice(5))}월 → ${Number(month.slice(5))}월)`}
                   isLoading={categories.isLoading || prevCategories.isLoading} error={categories.error ?? prevCategories.error}>
          {compareRows.length === 0 ? (
            <div className="empty-state">두 달 모두 {typeLabel} 내역이 없습니다.</div>
          ) : (
            <div className="table-scroll">
              <table className="matrix-table compare-table">
                <thead>
                <tr><th>카테고리</th><th>지난 달</th><th>이번 달</th><th>증감</th><th>비중</th></tr>
                </thead>
                <tbody>
                {compareRows.map((r, i) => {
                  const diff = r.totalAmount - r.prevAmount;
                  const worse = type === 'EXPENSE' ? diff > 0 : diff < 0;
                  return (
                    <tr key={r.key} className={r.totalAmount ? 'is-clickable' : ''}
                        onClick={() => r.totalAmount && openTransactions({categoryId : r.key})}>
                      <td><span className="donut-swatch" style={{background : colorOf(r, i)}}/>{r.name}</td>
                      <td>{won(r.prevAmount)}</td>
                      <td className="is-strong">{won(r.totalAmount)}</td>
                      <td className={diff ? (worse ? 'is-bad' : 'is-good') : ''}>{diff ? signedWon(diff) : '-'}</td>
                      <td>{percent(r.totalAmount, typeTotal)}</td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          )}
        </ChartCard>

        <ChartCard title={`태그별 ${typeLabel}${chartMode === 'bar' ? ` (상위 ${TAG_TOP_N}개)` : ''}`} action={modeToggle}
                   isLoading={tags.isLoading} error={tags.error}>
          {allTagItems.length === 0
            ? <div className="empty-state">태그가 붙은 {typeLabel} 내역이 없습니다.</div>
            : chartMode === 'donut'
              ? <DonutChart items={allTagItems} topN={DONUT_TOP_N}
                            center={{label : '태그 합계', value : won(tags.data?.totalAmount ?? 0)}}
                            onSelect={(item) => openTransactions({categoryId : item.categoryId, tagId : item.key})}/>
              : <RankBarChart items={allTagItems.slice(0, TAG_TOP_N)}
                              onSelect={(item) => openTransactions({categoryId : item.categoryId, tagId : item.key})}/>}
        </ChartCard>
      </div>

      <div className="chart-grid">
        <ChartCard title={`최근 ${TREND_MONTHS}개월 추이`} isLoading={monthly.isLoading} error={monthly.error}>
          <ResponsiveContainer width="100%" height={isMobile ? 210 : 240}>
            <BarChart data={trendData} margin={{top : 8, right : 8, left : 0, bottom : 0}} barGap={2}
                      style={{cursor : 'pointer'}}
                      onClick={(state) => {
                        const m = trendData[Number(state?.activeTooltipIndex)];
                        if (m) update({month : m.month});
                      }}>
              <CartesianGrid stroke="var(--color-border)" vertical={false}/>
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick}/>
              <YAxis tickFormatter={compactWon} tickLine={false} axisLine={false} tick={axisTick} width={isMobile ? 40 : 48}/>
              <Tooltip cursor={{fill : 'var(--color-primary-bg)'}} contentStyle={tooltipStyle} formatter={(v, name) => [won(v), name]}/>
              <Legend itemSorter={null} iconType="square"
                      formatter={(value) => <span style={{color : 'var(--color-text-muted)', fontSize : 13}}>{value}</span>}/>
              <Bar dataKey="income" name="수입" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={20}/>
              <Bar dataKey="expense" name="지출" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={20}/>
              <Bar dataKey="netSaving" name="저축·투자" fill="var(--series-3)" radius={[4, 4, 0, 0]} maxBarSize={20}/>
            </BarChart>
          </ResponsiveContainer>
          <p className="chart-hint">막대를 누르면 그 달로 이동합니다.</p>
        </ChartCard>
        <ChartCard title={`자산별 ${typeLabel}`} isLoading={usage.isLoading || assets.isLoading} error={usage.error ?? assets.error}>
          {assetRows.length === 0 ? (
            <div className="empty-state">자산을 지정한 {typeLabel} 내역이 없습니다.</div>
          ) : (
            <ul className="list">
              {assetRows.map((r) => (
                <li key={r.key} className="list-item list-item--clickable" onClick={() => openTransactions({assetId : r.key})}>
                  <div className="list-item-main">
                    <span className="list-item-title">{r.asset.name}</span>
                    <span className="list-item-meta">{TYPE_LABEL[r.asset.type]} · {percent(r.amount, typeTotal)}</span>
                  </div>
                  <span className="amount">{won(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

export default MonthStatsPage;
