import {useNavigate, useSearchParams} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {getYearStats} from "../../api/statsApi.js";
import {getCurrentMonth} from "../../utils/month.js";
import {useMediaQuery} from "../../utils/useMediaQuery.js";
import Button from "../../components/common/Button.jsx";
import Icon from "../../components/common/Icon.jsx";
import {ChartCard, ChartModeToggle, DonutChart, RankBarChart} from "./charts.jsx";
import {
  MOBILE_QUERY, axisTick, colorOf, compactWon, percent, shortWon, signedWon, tooltipStyle, useChartMode, won,
} from "./chartUtils.js";
import StatsTabs from "./StatsTabs.jsx";

const DONUT_TOP_N = 6;

// 연간 통합: 연 합계 KPI | 12개월 추이 | 카테고리 연간 비중 | 카테고리 × 월 표
// 연도·종류는 URL 쿼리 (?year=2026&type=EXPENSE)
function YearStatsPage() {
  const navigate = useNavigate();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [chartMode, setChartMode] = useChartMode();
  const [params, setParams] = useSearchParams();
  const currentYear = Number(getCurrentMonth().slice(0, 4));
  const year = Number(params.get('year')) || currentYear;
  const type = params.get('type') === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const typeLabel = type === 'EXPENSE' ? '지출' : '수입';

  const update = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(changes).forEach(([k, v]) => next.set(k, String(v)));
    return next;
  }, {replace : true});

  const {data, isLoading, error} = useQuery({
    queryKey : ['stats', 'year', year, type],
    queryFn : () => getYearStats(year, type),
  });

  const months = (data?.months ?? []).map((m) => ({...m, label : `${Number(m.month.slice(5))}월`}));
  const totals = data?.totals ?? {income : 0, expense : 0, netSaving : 0};
  // 월평균은 거래가 있는 달 기준 (올해 남은 달·기록 전 달로 평균이 낮아지지 않도록)
  const activeMonths = months.filter((m) => m.income || m.expense || m.saving || m.withdrawal);
  const avgExpense = activeMonths.length ? Math.round(totals.expense / activeMonths.length) : 0;
  const peak = activeMonths.reduce((max, m) => (m.expense > (max?.expense ?? -1) ? m : max), null);
  const categoryRows = (data?.categories ?? []).map((c, i) => ({
    ...c, key : c.categoryId, name : c.categoryName, color : colorOf(c, i),
  }));
  const typeTotal = type === 'EXPENSE' ? totals.expense : totals.income;

  const openMonth = (month) => navigate(`/stats/month?month=${month}`);
  const openTransactions = (filter) => navigate(`/transactions?${new URLSearchParams({type, ...filter})}`);

  return (
    <div className="page page--wide">
      <div className="page-header">
        <div className="page-header-title">
          <h1>통계</h1>
          <div className="month-switcher">
            <button type="button" className="month-switcher-arrow" aria-label="이전 해"
                    onClick={() => update({year : year - 1})}><Icon name="back" size={16}/></button>
            <span className="month-switcher-label">{year}년</span>
            <button type="button" className="month-switcher-arrow" aria-label="다음 해"
                    onClick={() => update({year : year + 1})}><Icon name="forward" size={16}/></button>
          </div>
        </div>
        <div className="dashboard-toggle">
          <Button size="sm" variant={type === 'EXPENSE' ? 'primary' : 'ghost'} onClick={() => update({type : 'EXPENSE'})}>지출</Button>
          <Button size="sm" variant={type === 'INCOME' ? 'primary' : 'ghost'} onClick={() => update({type : 'INCOME'})}>수입</Button>
        </div>
      </div>
      <StatsTabs/>

      <div className="kpi-row kpi-row--4">
        <div className="card kpi">
          <span className="kpi-label">연 수입</span>
          <span className="kpi-value">{won(totals.income)}</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">연 지출</span>
          <span className="kpi-value">{won(totals.expense)}</span>
          <span className="kpi-sub">월평균 {won(avgExpense)}</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">연 저축·투자</span>
          <span className="kpi-value">{signedWon(totals.netSaving)}</span>
          <span className="kpi-sub">저축률 {percent(totals.netSaving, totals.income)}</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">연 수지</span>
          <span className="kpi-value">{signedWon(totals.income - totals.expense)}</span>
          {peak && <span className="kpi-sub">최대 지출 {peak.label}</span>}
        </div>
      </div>

      <div className="chart-grid">
        <ChartCard title={`${year}년 월별 추이`} isLoading={isLoading} error={error}>
          <ResponsiveContainer width="100%" height={isMobile ? 220 : 260}>
            <BarChart data={months} margin={{top : 8, right : 8, left : 0, bottom : 0}} barGap={2}
                      style={{cursor : 'pointer'}}
                      onClick={(state) => {
                        const m = months[Number(state?.activeTooltipIndex)];
                        if (m) openMonth(m.month);
                      }}>
              <CartesianGrid stroke="var(--color-border)" vertical={false}/>
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} interval={0}
                   tickFormatter={isMobile ? (v) => v.replace('월', '') : undefined}/>
              <YAxis tickFormatter={compactWon} tickLine={false} axisLine={false} tick={axisTick} width={isMobile ? 40 : 48}/>
              <Tooltip cursor={{fill : 'var(--color-primary-bg)'}} contentStyle={tooltipStyle} formatter={(v, name) => [won(v), name]}/>
              <Legend itemSorter={null} iconType="square"
                      formatter={(value) => <span style={{color : 'var(--color-text-muted)', fontSize : 13}}>{value}</span>}/>
              <Bar dataKey="income" name="수입" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={16}/>
              <Bar dataKey="expense" name="지출" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={16}/>
              <Bar dataKey="netSaving" name="저축·투자" fill="var(--series-3)" radius={[4, 4, 0, 0]} maxBarSize={16}/>
            </BarChart>
          </ResponsiveContainer>
          <p className="chart-hint">막대를 누르면 그 달의 월별 통계로 이동합니다.</p>
          <details className="chart-table">
            <summary>표로 보기</summary>
            <div className="table-scroll">
              <table>
                <thead>
                <tr><th>월</th><th>수입</th><th>지출</th><th>저축·투자</th><th>수지</th></tr>
                </thead>
                <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <td><button type="button" className="link-button" onClick={() => openMonth(m.month)}>{m.label}</button></td>
                    <td>{won(m.income)}</td><td>{won(m.expense)}</td><td>{signedWon(m.netSaving)}</td>
                    <td>{signedWon(m.income - m.expense)}</td>
                  </tr>
                ))}
                <tr className="is-total">
                  <td>합계</td><td>{won(totals.income)}</td><td>{won(totals.expense)}</td>
                  <td>{signedWon(totals.netSaving)}</td><td>{signedWon(totals.income - totals.expense)}</td>
                </tr>
                </tbody>
              </table>
            </div>
          </details>
        </ChartCard>

        <ChartCard title={`카테고리별 연간 ${typeLabel}`} isLoading={isLoading} error={error}
                   action={<ChartModeToggle mode={chartMode} onChange={setChartMode}/>}>
          {categoryRows.length === 0
            ? <div className="empty-state">{year}년 {typeLabel} 내역이 없습니다.</div>
            : chartMode === 'donut'
              ? <DonutChart items={categoryRows} topN={DONUT_TOP_N} center={{label : `연 ${typeLabel}`, value : won(typeTotal)}}
                            onSelect={(item) => openTransactions({month : 'all', categoryId : item.key})}/>
              : <RankBarChart items={categoryRows} onSelect={(item) => openTransactions({month : 'all', categoryId : item.key})}/>}
        </ChartCard>
      </div>

      <ChartCard title={`카테고리 × 월 ${typeLabel}`} isLoading={isLoading} error={error}>
        {categoryRows.length === 0 ? (
          <div className="empty-state">{year}년 {typeLabel} 내역이 없습니다.</div>
        ) : (
          <div className="table-scroll">
            <table className="matrix-table">
              <thead>
              <tr>
                <th>카테고리</th>
                {months.map((m) => (
                  <th key={m.month}>
                    <button type="button" className="link-button" onClick={() => openMonth(m.month)}>{m.label}</button>
                  </th>
                ))}
                <th>합계</th>
                <th>비중</th>
              </tr>
              </thead>
              <tbody>
              {categoryRows.map((c) => (
                <tr key={c.key}>
                  <td><span className="donut-swatch" style={{background : c.color}}/>{c.name}</td>
                  {c.months.map((v, i) => (
                    <td key={i} className={v ? 'is-clickable' : 'is-zero'}
                        onClick={() => v && openTransactions({month : months[i].month, categoryId : c.key})}>
                      {v ? shortWon(v) : '-'}
                    </td>
                  ))}
                  <td className="is-strong">{shortWon(c.totalAmount)}</td>
                  <td>{percent(c.totalAmount, typeTotal)}</td>
                </tr>
              ))}
              <tr className="is-total">
                <td>합계</td>
                {months.map((m) => {
                  const v = type === 'EXPENSE' ? m.expense : m.income;
                  return <td key={m.month}>{v ? shortWon(v) : '-'}</td>;
                })}
                <td>{shortWon(typeTotal)}</td>
                <td>100%</td>
              </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="chart-hint">금액은 만 원 단위로 줄여 표시합니다. 칸을 누르면 그 달의 거래 목록으로 이동합니다.</p>
      </ChartCard>
    </div>
  );
}

export default YearStatsPage;
