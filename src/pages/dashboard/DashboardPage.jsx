import {useEffect, useRef, useState} from "react";
import {useSearchParams} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {getAssets} from "../../api/assetApi.js";
import {getDashboard} from "../../api/dashboardApi.js";
import {getScheduled} from "../../api/recurringApi.js";
import Button from "../../components/common/Button.jsx";
import Icon from "../../components/common/Icon.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import MonthSwitcher from "../../components/common/MonthSwitcher.jsx";
import {formatMonthLabel, formatShortDay, getCurrentMonth, monthRange, shiftMonth} from "../../utils/month.js";
import {useRestoreBackup} from "../setting/useRestoreBackup.js";
import {ChartCard, DonutChart} from "../stats/charts.jsx";
import {axisTick, colorOf, compactWon, percent, shortWon, signedWon, tooltipStyle, won} from "../stats/chartUtils.js";
import TransactionSearchList from "../transaction/TransactionSearchList.jsx";
import MonthDetail from "./MonthDetail.jsx";

const monthNumber = (month) => Number(month.slice(5));

// 작은 추이선. 기록이 3달 이상 쌓이면 보임 (2달이면 그냥 직선이라 의미가 없음)
function Sparkline({values, color}) {
  if (values.length < 3) return null;
  const [w, h, pad] = [96, 32, 4];
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const points = values.map((v, i) => [pad + (i * (w - pad * 2)) / (values.length - 1), h - pad - ((v - min) / range) * (h - pad * 2)]);
  const [x, y] = points.at(-1);
  return (
    <svg className="dash-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={points.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx={x} cy={y} r="3" fill={color}/>
    </svg>
  );
}

// 요약 카드. diff : 비교 대상과의 차이 (null이면 비교 없음), goodWhenUp : 늘면 좋은 값인지
function Kpi({label, value, diff, against, goodWhenUp = true, note, values, color, onClick}) {
  const tone = !diff ? '' : (diff > 0) === goodWhenUp ? ' is-good' : ' is-bad';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`card dash-kpi${onClick ? ' is-clickable' : ''}`} {...(onClick ? {type : 'button', onClick} : {})}>
      <span className="kpi-label">{label}</span>
      <span className="dash-kpi-value">{value}</span>
      <span className="dash-kpi-foot">
        {diff != null
          ? <span className={`delta${tone}`}>{diff === 0 ? '변화 없음' : `${diff > 0 ? '▲' : '▼'} ${shortWon(Math.abs(diff))}원`} <em>{against}</em></span>
          : <span className="delta">비교할 지난달 없음</span>}
        {note && <span className="kpi-sub">{note}</span>}
      </span>
      <Sparkline values={values} color={color}/>
    </Tag>
  );
}

function Legend({items}) {
  return (
    <div className="dash-legend">
      {items.map(([name, color, dashed]) => (
        <span key={name}><i className={dashed ? 'is-dashed' : ''} style={{'--c' : color}}/>{name}</span>
      ))}
    </div>
  );
}

// 오른쪽 상세: 고른 항목의 거래 목록 (누르면 바로 수정). 대시보드는 그대로 둔다
function DetailPanel({detail, onClose}) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('.sheet-backdrop')) onClose(); // 수정 창이 열려 있으면 그쪽만 닫음
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside className="dash-panel" aria-label={detail.title}>
      <div className="dash-panel-header">
        <div>
          <h2>{detail.title}</h2>
          <span>{detail.sub}</span>
        </div>
        <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={20}/></button>
      </div>
      <div className="dash-panel-body">
        <TransactionSearchList key={JSON.stringify(detail.filters)} filters={detail.filters}/>
      </div>
    </aside>
  );
}

// PC 전용 첫 화면. 폰에서는 월별 통계로 이동 (AppRouter)
//   요약 4칸 | 월별 수입·지출 + 카테고리 비중 | 누적 지출 + 평소보다 늘어난 항목 | 수입 배분 · 큰 지출 · 예정 | 자세히(MonthDetail)
// 월·종류는 URL 쿼리 (?month=2026-11&type=INCOME)
function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month') ?? '') ? params.get('month') : getCurrentMonth();
  const [detail, setDetail] = useState(null); // {month, title, sub, filters}
  const fileRef = useRef(null);
  const {restore, busy} = useRestoreBackup();

  const {data, isLoading, error} = useQuery({queryKey : ['stats', 'dashboard', month], queryFn : () => getDashboard(month)});
  const {data : assets} = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});

  // 이번 달 예정이 다 끝났으면 다음 달 것을 보여 줌
  const nextMonth = shiftMonth(month, 1);
  const {data : scheduledNow} = useQuery({queryKey : ['transactions', 'scheduled', month], queryFn : () => getScheduled(month)});
  const {data : scheduledNext} = useQuery({queryKey : ['transactions', 'scheduled', nextMonth], queryFn : () => getScheduled(nextMonth)});
  const showNext = !scheduledNow?.length && month === getCurrentMonth();
  const scheduled = (showNext ? scheduledNext : scheduledNow) ?? [];

  const type = params.get('type') === 'INCOME' ? 'INCOME' : 'EXPENSE'; // 아래쪽 "자세히"의 지출·수입
  const updateParams = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(changes).forEach(([key, value]) => next.set(key, value));
    return next;
  }, {replace : true});
  const setMonth = (value) => updateParams({month : value});
  const openDetail = (title, filters) => setDetail({
    month, title, sub : formatMonthLabel(month), filters : {...monthRange(month), ...filters},
  });
  const closeDetail = () => setDetail(null);
  if (detail && detail.month !== month) setDetail(null);

  if (isLoading) return <LoadingSpinner/>;
  if (error) return <p className="state-message is-error">에러: {error.message}</p>;

  const {current, previous, months, categories} = data;
  const known = months.filter((m) => m.hasData);
  const diff = (key) => (previous ? current[key] - previous[key] : null);
  const against = data.comparedToDay ? `지난달 ${data.comparedToDay}일까지 대비` : "지난달 대비";
  const trend = months.map((m) => ({...m, label : `${monthNumber(m.month)}월`}));
  const donut = categories.map((c, i) => ({...c, key : c.categoryId, color : colorOf(c, i)}));
  const increased = categories
    .filter((c) => c.average != null && c.totalAmount > c.average)
    .sort((a, b) => (b.totalAmount - b.average) - (a.totalAmount - a.average))
    .slice(0, 5);
  // 수입 배분: 지출 / 저축·투자 / 남은 돈 (해지·인출이 더 많은 달은 저축 0)
  const savingShare = Math.max(current.netSaving, 0);
  const overspent = current.expense + savingShare - current.income;
  const allocation = [
    {key : 'EXPENSE', name : '지출', totalAmount : current.expense, color : 'var(--series-2)'},
    {key : 'SAVING', name : '저축·투자', totalAmount : savingShare, color : 'var(--series-3)'},
    {key : null, name : '남은 돈', totalAmount : Math.max(-overspent, 0), color : 'var(--series-muted)'},
  ];
  const assetName = (id) => (assets ?? []).find((a) => a.id === id)?.name;

  return (
    <div className={`page dash${detail ? ' has-panel' : ''}`}>
      <header className="dash-header">
        <h1>대시보드</h1>
        <MonthSwitcher value={month} onChange={setMonth}/>
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}
                title="백업 파일을 창에 끌어다 놓아도 됩니다">백업 불러오기</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="백업 파일"
               onChange={(e) => {
                 const file = e.target.files?.[0];
                 e.target.value = '';
                 if (file) restore(file);
               }}/>
      </header>

      <div className="dash-kpis">
        <Kpi label="수입" value={won(current.income)} diff={diff('income')} against={against}
             values={known.map((m) => m.income)} color="var(--series-1)" onClick={() => openDetail('수입', {type : 'INCOME'})}/>
        <Kpi label="지출" value={won(current.expense)} diff={diff('expense')} against={against} goodWhenUp={false}
             values={known.map((m) => m.expense)} color="var(--series-2)" onClick={() => openDetail('지출', {type : 'EXPENSE'})}/>
        <Kpi label="저축·투자" value={signedWon(current.netSaving)} diff={diff('netSaving')} against={against}
             note={`저축률 ${percent(current.netSaving, current.income)}`}
             values={known.map((m) => m.netSaving)} color="var(--series-3)"
             onClick={() => openDetail('저축·투자', {assetType : 'INVESTMENT'})}/>
        <Kpi label="자산 합계" value={won(current.assets)} diff={diff('assets')} against="지난달 말 대비" note="카드 대금 제외"
             values={known.map((m) => m.assets)} color="var(--color-text-muted)"/>
      </div>

      <div className="dash-grid">
        <ChartCard title="월별 수입·지출" action={<Legend items={[['수입', 'var(--series-1)'], ['지출', 'var(--series-2)']]}/>}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={trend} barGap={2} barCategoryGap="28%" margin={{top : 8, right : 8, left : 0, bottom : 0}} style={{cursor : 'pointer'}}
                      onClick={(state) => {
                        const m = trend[Number(state?.activeTooltipIndex)];
                        if (state?.activeTooltipIndex != null && m?.hasData) setMonth(m.month);
                      }}>
              <CartesianGrid vertical={false} stroke="var(--color-border)"/>
              <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false}/>
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={compactWon}/>
              <Tooltip contentStyle={tooltipStyle} cursor={{fill : 'var(--color-primary-bg)'}} formatter={(v, name) => [won(v), name]}/>
              <Bar dataKey="income" name="수입" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}/>
              <Bar dataKey="expense" name="지출" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}/>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="카테고리별 지출">
          {donut.length ? (
            <DonutChart items={donut} center={{label : '지출', value : `${shortWon(current.expense)}원`}} topN={6}
                        onSelect={(c) => openDetail(c.name, {type : 'EXPENSE', categoryId : c.key})}/>
          ) : <div className="empty-state">지출 내역이 없습니다.</div>}
        </ChartCard>

        <ChartCard title="지출 속도" action={(
          <Legend items={[
            [`${monthNumber(month)}월`, 'var(--series-2)'],
            ...(previous ? [[`${monthNumber(shiftMonth(month, -1))}월`, 'var(--color-text-muted)', true]] : []),
          ]}/>
        )}>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={data.cumulative} margin={{top : 8, right : 8, left : 0, bottom : 0}}>
              <CartesianGrid vertical={false} stroke="var(--color-border)"/>
              <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={false} ticks={[1, 5, 10, 15, 20, 25, 30]} tickFormatter={(d) => `${d}일`}/>
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={compactWon}/>
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => `${d}일까지`} formatter={(v, name) => [won(v), name]}/>
              <Line dataKey="previous" name="지난달" stroke="var(--color-text-muted)" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false}/>
              <Line dataKey="current" name="이 달" stroke="var(--series-2)" strokeWidth={2} dot={false} activeDot={{r : 4}} isAnimationActive={false}/>
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="평소보다 늘어난 항목">
          {increased.length ? (
            <>
              <ul className="dash-list">
                {increased.map((c) => (
                  <li key={c.categoryId}>
                    <button type="button" className="dash-row" onClick={() => openDetail(c.name, {type : 'EXPENSE', categoryId : c.categoryId})}>
                      <span className="dash-row-main">{c.icon} {c.name}<small>{data.averageMonths === 1 ? '지난달' : '평균'} {won(c.average)} → {won(c.totalAmount)}</small></span>
                      <span className="dash-row-value is-bad">+{shortWon(c.totalAmount - c.average)}원</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="chart-hint">{data.averageMonths === 1 ? '지난달 한 달 전체와 비교' : `지난 ${data.averageMonths}개월 평균과 비교`}</p>
            </>
          ) : <div className="empty-state">{data.averageMonths ? '평소보다 늘어난 항목이 없습니다.' : '비교할 지난달 기록이 없습니다.'}</div>}
        </ChartCard>
      </div>

      <div className="dash-grid dash-grid--3">
        <ChartCard title="수입 배분">
          {current.income ? (
            <>
              <DonutChart items={allocation} total={Math.max(current.income, current.expense + savingShare)}
                          center={{label : '수입', value : `${shortWon(current.income)}원`}}
                          onSelect={(item) => (item.key === 'EXPENSE'
                            ? openDetail('지출', {type : 'EXPENSE'}) : openDetail('저축·투자', {assetType : 'INVESTMENT'}))}/>
              {overspent > 0 && <p className="chart-hint">수입보다 지출·저축이 {won(overspent)} 많습니다.</p>}
            </>
          ) : <div className="empty-state">수입 내역이 없습니다.</div>}
        </ChartCard>

        <ChartCard title="큰 지출">
          {data.largest.length ? (
            <ul className="dash-list">
              {data.largest.map((t) => (
                <li key={t.id}>
                  <button type="button" className="dash-row"
                          onClick={() => openDetail(`${formatShortDay(t.transactionDate)} 지출`, {type : 'EXPENSE', from : t.transactionDate, to : t.transactionDate})}>
                    <span className="dash-row-main">{t.category?.icon} {t.memo || t.category?.name}
                      <small>{[formatShortDay(t.transactionDate), assetName(t.assetId)].filter(Boolean).join(' · ')}</small></span>
                    <span className="dash-row-value">{won(t.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <div className="empty-state">지출 내역이 없습니다.</div>}
        </ChartCard>

        <ChartCard title={showNext ? `다음 달 예정 ${scheduled.length}건` : `남은 예정 ${scheduled.length}건`}
                   action={scheduled.length > 0 && <span className="dash-card-total">{won(scheduled.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0))}</span>}>
          {scheduled.length ? (
            <ul className="dash-list">
              {scheduled.map((t) => (
                <li key={t.recurringId} className="dash-row">
                  <span className="dash-row-main">{t.name}<small>{[formatShortDay(t.date), assetName(t.assetId)].filter(Boolean).join(' · ')}</small></span>
                  <span className="dash-row-value">{won(t.amount)}</span>
                </li>
              ))}
            </ul>
          ) : <div className="empty-state">예정된 거래가 없습니다.</div>}
        </ChartCard>
      </div>

      <MonthDetail month={month} type={type} onTypeChange={(value) => updateParams({type : value})}
                   assets={assets} onOpen={openDetail}/>

      {detail && <DetailPanel detail={detail} onClose={closeDetail}/>}
    </div>
  );
}

export default DashboardPage;
