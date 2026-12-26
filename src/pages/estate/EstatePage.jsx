import {useState} from "react";
import {Link} from "react-router-dom";
import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {getErrorMessage} from "../../api/errorMessage.js";
import {createEstate, deleteEstate, getEstates, updateEstate} from "../../api/estateApi.js";
import Button from "../../components/common/Button.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import Sheet from "../../components/common/Sheet.jsx";
import TopBar from "../../components/common/TopBar.jsx";
import {formatMonthLabel, formatShortDay} from "../../utils/month.js";
import {DESKTOP_QUERY, useMediaQuery} from "../../utils/useMediaQuery.js";
import {axisTick, compactWon, percent, tooltipStyle, won} from "../stats/chartUtils.js";
import EstateForm from "./EstateForm.jsx";

const HISTORY_ROWS = 6;

// 두 부분으로 나뉜 막대. parts : [[이름, 금액, 색]]
function SplitBar({parts}) {
  const total = parts.reduce((sum, [, v]) => sum + Math.max(v, 0), 0) || 1;
  return (
    <>
      <div className="estate-bar" aria-hidden="true">
        {parts.map(([name, v, color]) => v > 0 && <i key={name} style={{width : `${(v / total) * 100}%`, background : color}}/>)}
      </div>
      <div className="estate-bar-legend">
        {parts.map(([name, v, color]) => (
          <span key={name}><i style={{background : color}}/>{name} <b>{won(v)}</b> <em>{percent(v, total)}</em></span>
        ))}
      </div>
    </>
  );
}

// 구매했을 때와 지금 비교, 내 몫이 어디서 왔는지
function EstateSummary({estate : e}) {
  const signed = (v) => (v > 0 ? `+${won(v)}` : won(v));
  const now = e.equity >= 0
    ? <SplitBar parts={[['내 몫', e.equity, 'var(--series-1)'], ['남은 대출', e.debt, 'var(--series-muted)']]}/>
    : <p className="estate-warning">남은 대출이 시세보다 많습니다.</p>;
  const hasPurchase = e.purchasePrice != null;
  return (
    <>
      <span className="kpi-label">내 몫 (시세 − 남은 대출)</span>
      <strong className="estate-equity">{won(e.equity)}</strong>
      <div className={hasPurchase ? 'estate-compare' : ''}>
        {hasPurchase && (
          <section>
            <h3>구매했을 때 <b>{won(e.purchasePrice)}</b></h3>
            {e.ownMoney >= 0
              ? <SplitBar parts={[['내 돈', e.ownMoney, 'var(--series-1)'], ['대출', e.borrowed, 'var(--series-muted)']]}/>
              : <p className="estate-note">빌린 돈 {won(e.borrowed)}이 구매 금액보다 많습니다.</p>}
          </section>
        )}
        <section>
          <h3>지금 시세 <b>{won(e.value)}</b></h3>
          {now}
        </section>
      </div>
      {hasPurchase ? (
        <dl className="estate-facts estate-facts--money">
          <div><dt>처음 낸 내 돈</dt><dd>{won(e.ownMoney)}</dd></div>
          <div><dt>갚은 원금</dt><dd>{signed(e.repaid)}</dd></div>
          <div>
            <dt>시세 변동</dt>
            <dd className={e.gain > 0 ? 'is-good' : e.gain < 0 ? 'is-bad' : ''}>
              {signed(e.gain)} <small>{e.gain > 0 ? '+' : ''}{((e.gain / e.purchasePrice) * 100).toFixed(1)}%</small>
            </dd>
          </div>
        </dl>
      ) : <p className="estate-note">수정에서 구매 금액을 넣으면 살 때와 지금을 비교해 볼 수 있습니다.</p>}
      {hasPurchase && <p className="estate-note">세 금액을 더하면 내 몫이 됩니다. 세금, 중개 수수료, 낸 이자는 넣지 않았습니다.</p>}
    </>
  );
}

// 해마다의 남은 대출과 원금·이자 합계 (지금까지 기록 + 앞으로의 계획)
const yearlyOf = (loan) => {
  const byYear = new Map();
  const add = (year, r, planned) => {
    const y = byYear.get(year) ?? {year, principal : 0, interest : 0};
    byYear.set(year, {...y, principal : y.principal + r.principal, interest : y.interest + r.interest, balance : r.balance, planned});
  };
  loan.history.forEach((h) => add(h.date.slice(0, 4), h, false));
  loan.plan.rows.forEach((r) => add(r.month.slice(0, 4), r, true));
  return [...byYear.values()];
};

function LoanSection({loan}) {
  const {plan} = loan;
  const next = plan.rows[0];
  const end = plan.rows.at(-1);
  const years = yearlyOf(loan);
  // 만기에 한꺼번에 갚는 원금은 해마다 내는 돈 그래프에서 뺌 (나머지가 안 보이게 되므로)
  const paid = years.map((y) => (end && y.year === end.month.slice(0, 4) ? {...y, principal : y.principal - plan.balloon} : y));
  const line = [{year : '지금', balance : loan.currentBalance}, ...years.filter((y) => y.planned)];
  const futureInterest = plan.rows.reduce((sum, r) => sum + r.interest, 0);

  return (
    <section className="estate-loan">
      <h3>{loan.name}<small>연 {loan.rate}%</small></h3>
      <div className="estate-progress">
        <div className="estate-progress-text">
          <strong>원금의 {percent(loan.repaid, loan.principal)} 갚음</strong>
          <span>남은 대출 {won(loan.currentBalance)}</span>
        </div>
        <div className="estate-bar" role="progressbar" aria-label="갚은 비율" aria-valuemin={0} aria-valuemax={100}
             aria-valuenow={Math.round((loan.repaid / loan.principal) * 100)}>
          <i style={{width : `${(loan.repaid / loan.principal) * 100}%`, background : 'var(--series-3)'}}/>
        </div>
        <span className="estate-note">처음 {won(loan.principal)} 중 {won(loan.repaid)} 상환</span>
      </div>

      {plan.stuck && <p className="estate-warning">매달 내는 금액이 이자보다 적습니다. 금리나 연결한 자동 거래를 확인해 주세요.</p>}
      {next && (
        <>
          <div className="estate-next">
            <h4>다음 납부 {loan.nextDate ? formatShortDay(loan.nextDate) : `${Number(next.month.slice(5))}월`}<b>{won(next.amount)}</b></h4>
            <SplitBar parts={[['원금', next.principal, 'var(--series-3)'], ['이자', next.interest, 'var(--series-2)']]}/>
          </div>
          <dl className="estate-facts">
            <div><dt>다 갚는 때</dt><dd>{formatMonthLabel(end.month)}</dd></div>
            <div><dt>남은 횟수</dt><dd>{plan.rows.length}번</dd></div>
            <div><dt>앞으로 낼 이자</dt><dd>약 {compactWon(futureInterest)}원</dd></div>
          </dl>
          {plan.balloon > 0 && <p className="estate-warning">지금대로 내면 만기({formatMonthLabel(end.month)})에 {won(plan.balloon)}을 한꺼번에 갚아야 합니다.</p>}

          <div className="estate-charts">
            <div>
              <h4>남은 대출</h4>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={line} margin={{top : 8, right : 12, left : 0, bottom : 0}}>
                  <CartesianGrid vertical={false} stroke="var(--color-border)"/>
                  <XAxis dataKey="year" tick={axisTick} tickLine={false} axisLine={false} minTickGap={24}/>
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={compactWon}/>
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(y) => (y === '지금' ? y : `${y}년 말`)} formatter={(v) => [won(v), '남은 대출']}/>
                  <Line dataKey="balance" stroke="var(--series-1)" strokeWidth={2} dot={false} activeDot={{r : 4}} isAnimationActive={false}/>
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div>
              <h4>해마다 내는 돈
                <span className="dash-legend">
                  <span><i style={{'--c' : 'var(--series-3)'}}/>원금</span><span><i style={{'--c' : 'var(--series-2)'}}/>이자</span>
                </span>
              </h4>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={paid} margin={{top : 8, right : 12, left : 0, bottom : 0}}>
                  <CartesianGrid vertical={false} stroke="var(--color-border)"/>
                  <XAxis dataKey="year" tick={axisTick} tickLine={false} axisLine={false} minTickGap={24}/>
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={compactWon}/>
                  <Tooltip contentStyle={tooltipStyle} cursor={{fill : 'var(--color-primary-bg)'}} labelFormatter={(y) => `${y}년`} formatter={(v, name) => [won(v), name]}/>
                  <Bar dataKey="principal" name="원금" stackId="a" fill="var(--series-3)" stroke="var(--color-surface)" strokeWidth={1} maxBarSize={24} isAnimationActive={false}/>
                  <Bar dataKey="interest" name="이자" stackId="a" fill="var(--series-2)" stroke="var(--color-surface)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}/>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {loan.recurringName ? loan.history.length > 0 && (
        <div className="table-scroll">
          <table className="matrix-table estate-history">
            <thead><tr><th>기록된 납부</th><th>낸 돈</th><th>원금</th><th>이자</th><th>남은 대출</th></tr></thead>
            <tbody>
              {loan.history.slice(-HISTORY_ROWS).reverse().map((h) => (
                <tr key={h.date}><td>{h.date.slice(2, 4)}.{formatShortDay(h.date)}</td><td>{won(h.amount)}</td><td>{won(h.principal)}</td><td>{won(h.interest)}</td><td>{won(h.balance)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="estate-note">
          자동 거래와 연결되어 있지 않아 남은 대출이 저절로 줄지 않습니다. 수정에서 연결하거나, <Link to="/settings/recurring">매월 자동 거래</Link>에 먼저 등록해 주세요.
        </p>
      )}
      <p className="estate-note">금리로 어림한 값이라 은행과 조금 다를 수 있습니다. 은행 앱의 남은 대출을 수정에 넣으면 맞춰집니다.</p>
    </section>
  );
}

// 부동산·대출. 총자산·통계에는 들어가지 않는 별도 화면
function EstatePage() {
  const queryClient = useQueryClient();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [editing, setEditing] = useState(null); // 'new' | estate | null
  const {data, isLoading, error} = useQuery({queryKey : ['assets', 'estates'], queryFn : () => getEstates()});

  const options = {
    onSuccess : async () => {
      await queryClient.invalidateQueries({queryKey : ['assets', 'estates']});
      queryClient.invalidateQueries({queryKey : ['backup', 'counts']});
      setEditing(null);
    },
    onError : (e) => alert(getErrorMessage(e)),
  };
  const saveMutation = useMutation({
    mutationFn : (payload) => (editing === 'new' ? createEstate(payload) : updateEstate(editing.id, payload)), ...options,
  });
  const deleteMutation = useMutation({mutationFn : (id) => deleteEstate(id), ...options});
  const close = () => setEditing(null);
  const addButton = <Button type="button" size="sm" onClick={() => setEditing('new')}>추가</Button>;

  return (
    <div className="page estate-page">
      {isDesktop
        ? <header className="dash-header"><h1>부동산</h1>{addButton}</header>
        : <TopBar title="부동산·대출" backTo="/assets" right={addButton}/>}

      {isLoading && <LoadingSpinner/>}
      {error && <p className="state-message is-error">에러: {error.message}</p>}
      {data?.length === 0 && (
        <div className="empty-state">
          구매 금액, 시세, 대출을 넣으면 내 몫과 대출이 줄어드는 모습을 볼 수 있습니다.<br/>총자산과 통계에는 들어가지 않습니다.
        </div>
      )}

      {data?.map((e) => (
        <article key={e.id} className="card estate-card">
          <header className="estate-header">
            <h2>{e.name}</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(e)}>수정</Button>
          </header>
          <EstateSummary estate={e}/>
          {e.loans.map((l) => <LoanSection key={l.key} loan={l}/>)}
        </article>
      ))}

      <Sheet open={!!editing} title={editing === 'new' ? '부동산 추가' : '부동산 수정'} onClose={close}>
        {editing && (
          <EstateForm
            key={editing === 'new' ? 'new' : editing.id}
            initialValue={editing === 'new' ? undefined : editing}
            onSubmit={(payload) => saveMutation.mutate(payload)}
            onCancel={close}
            onDelete={editing === 'new' ? undefined : () => {
              if (window.confirm(`'${editing.name}'을 삭제할까요?\n기록된 거래는 그대로 남습니다.`)) deleteMutation.mutate(editing.id);
            }}
            submitting={saveMutation.isPending}
          />
        )}
      </Sheet>
    </div>
  );
}

export default EstatePage;
