import {useState} from "react";
import {Link} from "react-router-dom";
import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {getAssets} from "../../api/assetApi.js";
import {getCategories} from "../../api/categoryApi.js";
import {getErrorMessage} from "../../api/errorMessage.js";
import {getScheduled, recordScheduledNow} from "../../api/recurringApi.js";
import Button from "../../components/common/Button.jsx";
import Icon from "../../components/common/Icon.jsx";
import {formatDayHeader, getCurrentMonth} from "../../utils/month.js";

const won = (v) => `${v.toLocaleString()}원`;
const TYPE_TOTALS = [['EXPENSE', '지출 -'], ['INCOME', '수입 +'], ['TRANSFER', '이체 ']];

// 거래 목록 위 "예정" 묶음: 매월 자동 거래 중 거래일이 아직 안 된 것. 잔액·통계에는 들어가지 않음
// props : month 'YYYY-MM' (지난 달이면 예정이 없어 표시되지 않음)
function ScheduledSection({month}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const {data} = useQuery({queryKey : ['transactions', 'scheduled', month], queryFn : () => getScheduled(month)});
  const {data : assets} = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});
  const {data : categories} = useQuery({queryKey : ['categories'], queryFn : getCategories});

  const recordMutation = useMutation({
    mutationFn : (id) => recordScheduledNow(id),
    onSuccess : () => queryClient.invalidateQueries(),
    onError : (e) => alert(getErrorMessage(e)),
  });

  const list = data ?? [];
  if (!list.length) return null;

  const assetName = (id) => (assets ?? []).find((a) => a.id === id)?.name ?? '-';
  const totals = TYPE_TOTALS
    .map(([type, label]) => [label, list.filter((t) => t.type === type).reduce((sum, t) => sum + t.amount, 0)])
    .filter(([, sum]) => sum > 0);
  const canRecord = month === getCurrentMonth();

  return (
    <section className="scheduled">
      <button type="button" className="scheduled-header" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="repeat" size={16}/>
        <span className="scheduled-title">예정 {list.length}건</span>
        <span className="scheduled-total">{totals.map(([label, sum]) => `${label}${won(sum)}`).join(' · ')}</span>
        <Icon name="chevronDown" size={18} className={open ? 'is-open' : ''}/>
      </button>

      {open && (
        <>
          <ul className="tx-day-list">
            {list.map((t) => {
              const category = (categories ?? []).find((c) => c.id === t.categoryId);
              return (
                <li key={t.recurringId} className="scheduled-row">
                  <span className="tx-icon">{t.type === 'TRANSFER' ? <Icon name="transfer" size={18}/> : (category?.icon || '📦')}</span>
                  <span className="tx-main">
                    <span className="tx-title">{t.name}</span>
                    <span className="tx-sub">
                      {formatDayHeader(t.date, !t.date.startsWith(month))}
                      {t.assetId != null && ` · ${assetName(t.assetId)}${t.toAssetId != null ? ` → ${assetName(t.toAssetId)}` : ''}`}
                    </span>
                  </span>
                  <span className="scheduled-side">
                    <span className="tx-amount is-transfer">{t.type === 'EXPENSE' ? '-' : t.type === 'INCOME' ? '+' : ''}{won(t.amount)}</span>
                    {canRecord && (
                      <Button type="button" variant="ghost" size="sm" className="scheduled-record" disabled={recordMutation.isPending}
                              onClick={() => {
                                if (window.confirm(`'${t.name}' ${won(t.amount)}을 오늘 날짜로 기록할까요?`)) recordMutation.mutate(t.recurringId);
                              }}>지금 기록</Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="scheduled-note">
            거래일이 되면 자동으로 기록되고, 그때 잔액과 통계에 들어갑니다. <Link to="/settings/recurring">금액·날짜 바꾸기</Link>
          </p>
        </>
      )}
    </section>
  );
}

export default ScheduledSection;
