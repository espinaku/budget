import {Bar, BarChart, Cell, LabelList, Pie, PieChart, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import {useMediaQuery} from "../../utils/useMediaQuery.js";
import {MOBILE_QUERY, axisTick, colorOf, compactWon, groupTop, percent, tooltipStyle, won} from "./chartUtils.js";

// 대시보드·통계 화면 공용 차트 조각

// 섹션 공통 카드 : 로딩/에러 처리. action은 제목 오른쪽 (막대/원형 전환 등)
export function ChartCard({title, action, isLoading, error, children}) {
  return (
    <section className="card chart-card">
      <div className="chart-card-header">
        <h2 className="chart-title">{title}</h2>
        {action}
      </div>
      {isLoading && <LoadingSpinner/>}
      {error && <p className="state-message is-error">에러 : {error.message}</p>}
      {!isLoading && !error && children}
    </section>
  );
}

export function ChartModeToggle({mode, onChange}) {
  return (
    <div className="chart-mode-toggle" role="group" aria-label="차트 형태">
      {[['donut', '원형'], ['bar', '막대']].map(([value, label]) => (
        <button key={value} type="button" aria-pressed={mode === value}
                className={mode === value ? 'is-active' : ''} onClick={() => onChange(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// 가로 막대 순위 차트. items : [{key, name, totalAmount, color}], onSelect : (item) => void 행 클릭
export function RankBarChart({items, onSelect}) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const height = Math.max(96, items.length * (isMobile ? 38 : 34) + 16);
  const labelFormat = isMobile ? (v) => `${compactWon(v)}원` : won;
  const nameFormat = isMobile ? (v) => (v.length > 5 ? `${v.slice(0, 5)}…` : v) : undefined;
  const colored = items.map((item, i) => ({...item, color : colorOf(item, i)}));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={colored} layout="vertical" margin={{top : 0, right : isMobile ? 52 : 80, left : isMobile ? 0 : 9, bottom : 0}}
                style={{cursor : onSelect ? 'pointer' : 'default'}}
                onClick={(state) => {
                  const item = colored[Number(state?.activeTooltipIndex)];
                  if (item && onSelect) onSelect(item);
                }}>
        <XAxis type="number" hide/>
        <YAxis type="category" dataKey="name" width={isMobile ? 68 : 88} tickLine={false} axisLine={false} tick={axisTick}
               tickFormatter={nameFormat}/>
        <Tooltip
          cursor={{fill : 'var(--color-primary-bg)'}}
          contentStyle={tooltipStyle}
          formatter={(v) => [won(v), '합계']}
        />
        <Bar
          dataKey="totalAmount"
          barSize={14}
          shape={(props) => (
            <Rectangle {...props} fill={props.payload?.color} radius={[0, 4, 4, 0]}/>
          )}
        >
          <LabelList
            dataKey="totalAmount"
            position="right"
            formatter={labelFormat}
            style={{fill : 'var(--color-text)', fontSize : 12}}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// 도넛 차트 + 범례(이름·금액·비중).
//   items      : [{key, name, totalAmount, color}] 0 이하 금액은 그리지 않음
//   total      : 비중 계산 기준 (기본 = items 합계)
//   center     : {label, value} 가운데 표시
//   topN       : 넘는 항목은 "기타"로 묶음
//   onSelect   : 조각·범례 클릭 (key가 null인 항목 제외)
export function DonutChart({items, total, center, topN, onSelect}) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const data = groupTop(items.filter((i) => i.totalAmount > 0), topN);
  const base = total ?? data.reduce((sum, i) => sum + i.totalAmount, 0);
  const size = isMobile ? 168 : 188;
  const clickable = (item) => onSelect && item?.key != null;

  return (
    <div className="donut-layout">
      <div className="donut-chart" style={{width : size, height : size}}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="totalAmount" nameKey="name" innerRadius="64%" outerRadius="100%"
                 startAngle={90} endAngle={-270} stroke="var(--color-surface)" strokeWidth={2} isAnimationActive={false}
                 onClick={(entry) => {
                   const item = data.find((d) => d.name === (entry?.payload?.name ?? entry?.name));
                   if (clickable(item)) onSelect(item);
                 }}>
              {data.map((item) => (
                <Cell key={item.name} fill={item.color} style={{cursor : clickable(item) ? 'pointer' : 'default', outline : 'none'}}/>
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} formatter={(v, name) => [`${won(v)} (${percent(v, base)})`, name]}/>
          </PieChart>
        </ResponsiveContainer>
        {center && (
          <div className="donut-center" aria-hidden="true">
            <span className="donut-center-label">{center.label}</span>
            <span className="donut-center-value">{center.value}</span>
          </div>
        )}
      </div>
      <ul className="donut-legend">
        {data.map((item) => (
          <li key={item.name}>
            <button type="button" className="donut-legend-row" disabled={!clickable(item)}
                    onClick={() => clickable(item) && onSelect(item)}>
              <span className="donut-swatch" style={{background : item.color}}/>
              <span className="donut-legend-name">{item.name}</span>
              <span className="donut-legend-percent">{percent(item.totalAmount, base)}</span>
              <span className="donut-legend-amount">{won(item.totalAmount)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
