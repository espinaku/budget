import {useQuery} from "@tanstack/react-query";
import {Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {getAssetUsage} from "../../api/assetApi.js";
import {getCategoryStats, getTagStats} from "../../api/statsApi.js";
import {getDailySums} from "../../api/transactionApi.js";
import {formatDayHeader, monthRange, shiftMonth} from "../../utils/month.js";
import {ChartCard} from "../stats/charts.jsx";
import {assetRowsOf, axisTick, colorOf, compactWon, percent, signedWon, tooltipStyle, won} from "../stats/chartUtils.js";

const TYPES = [['EXPENSE', '지출'], ['INCOME', '수입']];
const TOP_N = 8;

// 막대가 있는 순위 목록. rows : [{key, name, sub, amount, filters}]
function RankList({rows, color, onSelect, empty}) {
  if (!rows.length) return <div className="empty-state">{empty}</div>;
  const max = Math.max(...rows.map((r) => r.amount));
  return (
    <ul className="dash-list">
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" className="dash-row dash-row--bar" onClick={() => onSelect(r)}>
            <span className="dash-row-main">{r.name}<small>{r.sub}</small></span>
            <span className="dash-row-value">{won(r.amount)}</span>
            <span className="dash-bar"><i style={{width : `${(r.amount / max) * 100}%`, background : color}}/></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// 대시보드 아래쪽 "자세히": 지출·수입을 골라 일별 | 카테고리 전월 비교 · 태그별 · 자산별
// props : month, type, onTypeChange(type), assets, onOpen(제목, 거래 필터)
function MonthDetail({month, type, onTypeChange, assets, onOpen}) {
  const prevMonth = shiftMonth(month, -1);
  const typeLabel = type === 'EXPENSE' ? '지출' : '수입';
  const color = type === 'EXPENSE' ? 'var(--series-2)' : 'var(--series-1)';

  const daily = useQuery({queryKey : ['transactions', 'daily', monthRange(month)], queryFn : () => getDailySums(monthRange(month))});
  const categories = useQuery({queryKey : ['stats', 'categories', month, type], queryFn : () => getCategoryStats(month, type)});
  const prevCategories = useQuery({queryKey : ['stats', 'categories', prevMonth, type], queryFn : () => getCategoryStats(prevMonth, type)});
  const tags = useQuery({queryKey : ['stats', 'tags', month, type], queryFn : () => getTagStats(month, type)});
  const usage = useQuery({queryKey : ['assets', 'usage', month], queryFn : () => getAssetUsage(month)});

  const total = categories.data?.totalAmount ?? 0;
  const days = Number(monthRange(month).to.slice(8));
  const sums = new Map((daily.data ?? []).map((d) => [d.date, type === 'EXPENSE' ? d.expense : d.income]));
  const dailyItems = Array.from({length : days}, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    return {date, day : i + 1, amount : sums.get(date) ?? 0};
  });
  const average = Math.round(total / days);

  // 두 달 중 한 번이라도 나온 카테고리
  const [current, previous] = [categories.data?.items ?? [], prevCategories.data?.items ?? []];
  const prevAmount = new Map(previous.map((c) => [c.categoryId, c.totalAmount]));
  const compareRows = [
    ...current.map((c) => ({...c, prev : prevAmount.get(c.categoryId) ?? 0})),
    ...previous.filter((p) => !current.some((c) => c.categoryId === p.categoryId)).map((p) => ({...p, totalAmount : 0, prev : p.totalAmount})),
  ];

  const tagRows = [...(tags.data?.tags ?? [])].sort((a, b) => b.totalAmount - a.totalAmount).slice(0, TOP_N).map((t) => ({
    key : t.tagId, name : `#${t.tagName}`, sub : `${t.transactionCount}건`, amount : t.totalAmount, filters : {tagId : t.tagId},
  }));
  const assetRows = assetRowsOf(usage.data, assets, type).slice(0, TOP_N).map((r) => ({
    key : r.key, name : r.asset.name, sub : percent(r.amount, total), amount : r.amount, filters : {assetId : r.key},
  }));
  const open = (row) => onOpen(`${row.name} ${typeLabel}`, {type, ...row.filters});

  return (
    <section aria-label={`${typeLabel} 자세히`}>
      <div className="dash-section-header">
        <h2>자세히</h2>
        <div className="seg" role="group" aria-label="지출·수입">
          {TYPES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} className={`seg-item${type === value ? ' is-active' : ''}`}
                    onClick={() => onTypeChange(value)}>{label}</button>
          ))}
        </div>
      </div>

      <ChartCard title={`일별 ${typeLabel}`} action={<span className="dash-card-total">하루 평균 {won(average)}</span>}
                 isLoading={daily.isLoading} error={daily.error}>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={dailyItems} margin={{top : 8, right : 8, left : 0, bottom : 0}} style={{cursor : 'pointer'}}
                    onClick={(state) => {
                      const d = dailyItems[Number(state?.activeTooltipIndex)];
                      if (state?.activeTooltipIndex != null && d?.amount) {
                        onOpen(`${formatDayHeader(d.date, true)} ${typeLabel}`, {type, from : d.date, to : d.date});
                      }
                    }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)"/>
            <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={false} interval={0}/>
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={compactWon}/>
            <Tooltip contentStyle={tooltipStyle} cursor={{fill : 'var(--color-primary-bg)'}}
                     labelFormatter={(d) => `${Number(month.slice(5))}월 ${d}일`} formatter={(v) => [won(v), typeLabel]}/>
            {average > 0 && <ReferenceLine y={average} stroke="var(--color-text-muted)" strokeDasharray="4 4"/>}
            <Bar dataKey="amount" fill={color} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}/>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="dash-grid dash-grid--detail">
        <ChartCard title="카테고리 전월 비교" isLoading={categories.isLoading || prevCategories.isLoading}
                   error={categories.error ?? prevCategories.error}>
          {compareRows.length ? (
            <div className="table-scroll">
              <table className="matrix-table compare-table">
                <thead><tr><th>카테고리</th><th>{Number(prevMonth.slice(5))}월</th><th>{Number(month.slice(5))}월</th><th>증감</th></tr></thead>
                <tbody>
                  {compareRows.map((r, i) => {
                    const diff = r.totalAmount - r.prev;
                    const worse = type === 'EXPENSE' ? diff > 0 : diff < 0;
                    return (
                      <tr key={r.categoryId} className={r.totalAmount ? 'is-clickable' : ''}
                          onClick={() => r.totalAmount && open({name : r.categoryName, filters : {categoryId : r.categoryId}})}>
                        <td><span className="donut-swatch" style={{background : colorOf(r, i)}}/>{r.categoryName}</td>
                        <td>{won(r.prev)}</td>
                        <td className="is-strong">{won(r.totalAmount)}</td>
                        <td className={diff ? (worse ? 'is-bad' : 'is-good') : ''}>{diff ? signedWon(diff) : '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="empty-state">두 달 모두 {typeLabel} 내역이 없습니다.</div>}
        </ChartCard>

        <ChartCard title={`태그별 ${typeLabel}`} isLoading={tags.isLoading} error={tags.error}>
          <RankList rows={tagRows} color={color} onSelect={open} empty={`태그가 있는 ${typeLabel}이 없습니다.`}/>
        </ChartCard>

        <ChartCard title={`자산별 ${typeLabel}`} isLoading={usage.isLoading} error={usage.error}>
          <RankList rows={assetRows} color={color} onSelect={open} empty={`자산을 지정한 ${typeLabel}이 없습니다.`}/>
        </ChartCard>
      </div>
    </section>
  );
}

export default MonthDetail;
