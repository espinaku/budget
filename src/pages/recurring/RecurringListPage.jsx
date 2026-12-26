import {useState} from "react";
import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {
  applyRecurrings, createRecurring, deleteRecurring, getRecurrings, toggleRecurring, updateRecurring,
} from "../../api/recurringApi.js";
import {getAssets} from "../../api/assetApi.js";
import {getCategories} from "../../api/categoryApi.js";
import {getErrorMessage} from "../../api/errorMessage.js";
import {amountForMonth, nextOccurrence} from "../../db/recurringRules.js";
import Button from "../../components/common/Button.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import TopBar from "../../components/common/TopBar.jsx";
import {getCurrentMonth} from "../../utils/month.js";
import RecurringForm from "./RecurringForm.jsx";

const TYPE_LABEL = {EXPENSE : '지출', INCOME : '수입', TRANSFER : '이체'};
const won = (v) => `${Number(v).toLocaleString()}원`;
const monthLabel = (month) => `${month.slice(2, 4)}.${month.slice(5)}`;

// 설정 > 매월 자동 거래: 보험료·통신비·적금 자동이체처럼 매달 같은 거래를 등록.
// 거래일 전에는 예정으로만 보이고, 거래일이 되면(지난 뒤 앱을 열면) 그 날짜로 기록된다.
function RecurringListPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const currentMonth = getCurrentMonth();

  const {data, isLoading, error} = useQuery({queryKey : ['recurrings'], queryFn : getRecurrings});
  const {data : categories} = useQuery({queryKey : ['categories'], queryFn : getCategories});
  const {data : assets} = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});
  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c]));
  const assetName = (id) => (assets ?? []).find((a) => a.id === id)?.name ?? '-';

  // 저장 후 바로 적용: 거래일이 이미 지난 달이 있으면 그 거래가 즉시 만들어짐. 거래·잔액·통계 화면 갱신
  const afterChange = async () => {
    const created = await applyRecurrings();
    await queryClient.invalidateQueries();
    return created;
  };
  const onError = (e) => alert(getErrorMessage(e));

  const createMutation = useMutation({
    mutationFn : async (payload) => {
      await createRecurring(payload);
      return afterChange();
    },
    onSuccess : (created) => {
      setShowForm(false);
      if (created) alert(`자동 거래 ${created}건을 만들었습니다.`);
    },
    onError,
  });
  const updateMutation = useMutation({
    mutationFn : async ({id, payload}) => {
      await updateRecurring(id, payload);
      return afterChange();
    },
    onSuccess : () => setEditingId(null),
    onError,
  });
  const toggleMutation = useMutation({
    mutationFn : async (id) => {
      await toggleRecurring(id);
      return afterChange();
    },
    onError,
  });
  const deleteMutation = useMutation({
    mutationFn : async (id) => {
      await deleteRecurring(id);
      await queryClient.invalidateQueries({queryKey : ['recurrings']});
    },
    onSuccess : () => setEditingId(null),
    onError,
  });

  const list = data ?? [];
  const activeList = list.filter((r) => r.isActive);
  const monthlyExpense = activeList.filter((r) => r.type === 'EXPENSE').reduce((s, r) => s + amountForMonth(r, currentMonth), 0);
  const monthlyTransfer = activeList.filter((r) => r.type === 'TRANSFER').reduce((s, r) => s + amountForMonth(r, currentMonth), 0);

  const describe = (r) => {
    const target = r.type === 'TRANSFER'
      ? `${assetName(r.assetId)} → ${assetName(r.toAssetId)}`
      : [categoryMap.get(r.categoryId)?.name, r.assetId ? assetName(r.assetId) : null].filter(Boolean).join(' · ');
    return `매월 ${r.dayOfMonth === 31 ? '말일' : `${r.dayOfMonth}일`} · ${TYPE_LABEL[r.type]} · ${target}`;
  };

  return (
    <div className="page">
      <TopBar title="매월 자동 거래" backTo="/settings" right={(
        <Button type="button" size="sm" onClick={() => {
          setEditingId(null);
          setShowForm(true);
        }}>추가</Button>
      )}/>

      <p className="settings-footnote recurring-intro">
        보험료·통신비·적금 자동이체처럼 매달 나가는 거래를 등록하면 거래일에 자동으로 기록됩니다. 그 전에는 거래 화면에 예정으로만 보이고 잔액과 통계에는 들어가지 않습니다.
      </p>

      {list.length > 0 && (
        <div className="kpi-row recurring-summary">
          <div className="card kpi">
            <span className="kpi-label">이번 달 자동 지출</span>
            <span className="kpi-value">{won(monthlyExpense)}</span>
          </div>
          <div className="card kpi">
            <span className="kpi-label">이번 달 자동 이체</span>
            <span className="kpi-value">{won(monthlyTransfer)}</span>
          </div>
          <div className="card kpi">
            <span className="kpi-label">등록</span>
            <span className="kpi-value">{activeList.length}개{list.length > activeList.length ? ` · 중지 ${list.length - activeList.length}` : ''}</span>
          </div>
        </div>
      )}

      {showForm && (
        <RecurringForm
          onSubmit={(payload) => createMutation.mutate(payload)}
          onCancel={() => setShowForm(false)}
          submitting={createMutation.isPending}
        />
      )}

      {isLoading && <LoadingSpinner/>}
      {error && <p className="state-message is-error">에러: {error.message}</p>}

      {data && (list.length === 0 && !showForm ? (
        <div className="empty-state">등록된 자동 거래가 없습니다. 오른쪽 위 "추가"로 등록하세요.</div>
      ) : (
        <ul className="list">
          {list.map((r) => {
            const next = nextOccurrence(r, currentMonth);
            const upcoming = (r.amountChanges ?? []).filter((c) => c.fromMonth > currentMonth);
            return (
              <li key={r.id} className={`list-item${editingId === r.id ? '' : ' list-item--clickable'}`}
                  onClick={() => {
                    if (editingId !== r.id) {
                      setShowForm(false);
                      setEditingId(r.id);
                    }
                  }}>
                {editingId === r.id ? (
                  <RecurringForm
                    initialValue={r}
                    onSubmit={(payload) => updateMutation.mutate({id : r.id, payload})}
                    onCancel={() => setEditingId(null)}
                    onDelete={() => {
                      if (window.confirm(`'${r.name}' 자동 거래를 삭제할까요?\n이미 만든 거래는 그대로 남습니다.`)) deleteMutation.mutate(r.id);
                    }}
                    submitting={updateMutation.isPending}
                  />
                ) : (
                  <>
                    <div className="list-item-main">
                      <span className="list-item-title">
                        {r.name}
                        {!r.isActive && <span className="badge recurring-badge">중지</span>}
                      </span>
                      <span className="list-item-meta">{describe(r)}</span>
                      {upcoming.length > 0 && (
                        <span className="list-item-meta">
                          예약: {upcoming.map((c) => `${monthLabel(c.fromMonth)}부터 ${won(c.amount)}`).join(', ')}
                        </span>
                      )}
                      {r.lastError && <span className="list-item-meta is-error">적용 실패: {r.lastError}</span>}
                    </div>
                    <div className="recurring-amounts">
                      <span className="amount">{won(amountForMonth(r, currentMonth))}</span>
                      <span className="list-item-meta">
                        {next ? `다음 ${next.date.slice(5).replace('-', '.')}${next.amount !== amountForMonth(r, currentMonth) ? ` · ${won(next.amount)}` : ''}` : (r.isActive ? '종료' : '')}
                      </span>
                    </div>
                    <div className="list-item-actions">
                      <Button type="button" variant="ghost" size="sm" onClick={(e) => {
                        e.stopPropagation();
                        toggleMutation.mutate(r.id);
                      }}>{r.isActive ? '중지' : '재개'}</Button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}

export default RecurringListPage;
