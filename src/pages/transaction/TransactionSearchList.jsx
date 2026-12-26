import {useState} from "react";
import {keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {createTransaction, deleteTransaction, searchTransactions, updateTransaction} from "../../api/transactionApi.js";
import {getAssets} from "../../api/assetApi.js";
import {getCategories} from "../../api/categoryApi.js";
import {getErrorMessage} from "../../api/errorMessage.js";
import Icon from "../../components/common/Icon.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import ScrollLoader from "../../components/common/ScrollLoader.jsx";
import {formatDayHeader, formatShortDay} from "../../utils/month.js";
import {transferKind} from "../../utils/transfer.js";
import Sheet from "../../components/common/Sheet.jsx";
import {transferKindOf} from "../../db/transactionRules.js";
import TransactionForm from "./TransactionForm.jsx";
import TransactionTable from "./TransactionTable.jsx";

const PAGE_SIZE = 30;
const TABLE_PAGE_SIZE = 100;
const DEFAULT_SORT = {key : 'date', desc : true};
const won = (v) => `${Number(v).toLocaleString()}원`;
const TYPE_LABEL = {INCOME : '수입', EXPENSE : '지출', TRANSFER : '이체'};

// 정렬(날짜 내림차순)된 목록을 같은 날짜끼리 묶음
const groupByDate = (items) => {
  const groups = [];
  for (const tx of items) {
    const last = groups[groups.length - 1];
    if (last && last.date === tx.transactionDate) last.items.push(tx);
    else groups.push({date : tx.transactionDate, items : [tx]});
  }
  return groups;
};

// 거래 검색 결과 목록 (무한 스크롤 + 시트로 추가·수정). 거래 화면과 자산 상세가 공용으로 사용
// props
//   filters            : 검색 파라미터 (빈 값은 넣지 않음)
//   variant            : 'feed'(거래 화면, 날짜 제목 + 아이콘 행) | 'ledger'(자산 상세, 날짜 칸 + 거래 후 잔액)
//                        | 'table'(PC 거래 화면, 한 줄에 한 건 + 열 제목으로 정렬)
//   perspectiveAssetId : 이 자산 기준으로 이체 입금/출금을 구분 (없으면 이체는 방향 없이 표시)
//   perspectiveAssetType : 자산을 고르지 않았을 때 이 종류 자산으로 들어오면 입금(+)으로 표시 (투자 탭: 저축 +, 해지 -)
//   groupWithMonth     : feed 날짜 제목에 월 포함 여부 (전체 기간 조회일 때 true)
//   showSummary        : 건수·합계 줄 표시 (feed 기본 true)
//   emptyMessage
//   dailySums          : 같은 조건의 일별 합계 [{date, income, expense}] (있으면 날짜 제목 합계에 사용)
//   showForm / onCloseForm / formInitial / formTitle : 추가 시트 (formInitial이 바뀌면 폼을 새로 시작)
// 거래를 누르면 수정 시트가 아래에서 올라온다 (목록이 밀리지 않음)
function TransactionSearchList({
  filters, variant = 'feed', perspectiveAssetId, perspectiveAssetType, groupWithMonth = false, dailySums,
  showSummary = variant === 'feed', emptyMessage = '조건에 맞는 거래가 없습니다.',
  showForm, onCloseForm, formInitial, formTitle,
}) {
  const queryClient = useQueryClient();
  const isTable = variant === 'table';
  const [sort, setSort] = useState(DEFAULT_SORT); // 표에서만 사용
  const filtersKey = JSON.stringify(filters);
  const [editing, setEditing] = useState(null); // 수정 시트에 연 거래 {tx, filtersKey}, null = 닫힘

  // 조회 조건이 바뀌거나 추가 폼이 열리면 닫음
  if (editing && (showForm || editing.filtersKey !== filtersKey)) setEditing(null);

  const {data, isLoading, error, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage} = useInfiniteQuery({
    queryKey : ['transactions', 'search', filters, isTable ? sort : null],
    queryFn : ({pageParam}) => searchTransactions({
      ...filters, page : pageParam, size : isTable ? TABLE_PAGE_SIZE : PAGE_SIZE, sort : isTable ? sort : undefined,
    }),
    placeholderData : isTable ? keepPreviousData : undefined, // 정렬·필터를 바꿀 때 표가 깜빡이지 않게
    initialPageParam : 0,
    getNextPageParam : (last) => (last.hasNext ? last.page + 1 : undefined),
  });

  // 비활성 자산의 과거 거래도 이름이 보이도록 전체 조회
  const {data : assets} = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});
  const {data : categories} = useQuery({queryKey : ['categories'], queryFn : getCategories});
  const findAsset = (id) => (assets ?? []).find((a) => a.id === id);
  const findCategory = (id) => (categories ?? []).find((c) => c.id === id);
  const assetName = (id) => findAsset(id)?.name ?? '-';

  const invalidate = () => {
    queryClient.invalidateQueries({queryKey : ['transactions']});
    queryClient.invalidateQueries({queryKey : ['assets']});
  };
  const handleError = (e) => alert(getErrorMessage(e));

  const createMutation = useMutation({
    mutationFn : createTransaction,
    onSuccess : () => {
      invalidate();
      onCloseForm();
    },
    onError : handleError,
  });

  const updateMutation = useMutation({
    mutationFn : ({id, payload}) => updateTransaction(id, payload),
    onSuccess : () => {
      invalidate();
      setEditing(null);
    },
    onError : handleError,
  });

  const deleteMutation = useMutation({
    mutationFn : deleteTransaction,
    onSuccess : () => {
      invalidate();
      setEditing(null);
    },
    onError : handleError,
  });

  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const groups = groupByDate(items);
  const first = data?.pages[0];
  const summary = first?.summary;

  // 이 자산(또는 필터 자산)으로 들어온 돈인지. 방향을 정할 수 없으면 null
  const isInbound = (tx) => {
    if (tx.type === 'INCOME') return true;
    if (tx.type === 'EXPENSE') return false;
    if (perspectiveAssetId != null) return tx.toAssetId === perspectiveAssetId;
    if (perspectiveAssetType) {
      const toType = findAsset(tx.toAssetId)?.type;
      const fromType = findAsset(tx.assetId)?.type;
      if (toType === fromType) return null; // 같은 종류끼리 이동은 방향 없음
      return toType === perspectiveAssetType;
    }
    return null;
  };

  const startEdit = (tx) => {
    onCloseForm?.();
    setEditing({tx, filtersKey});
  };
  const closeEdit = () => setEditing(null);

  // ---- 피드 행: 아이콘 | 내용(굵게) + "카테고리 · 자산" | 금액(오른쪽) ----
  // 금액 색: 지출 기본색, 수입 초록(+), 저축·투자 초록, 그 외 이체 회색. 자산 기준 보기면 들어온 돈 +, 나간 돈 -
  const describeFeed = (tx) => {
    const category = findCategory(tx.categoryId);
    if (tx.type === 'TRANSFER') {
      const kindCode = transferKindOf(findAsset(tx.assetId)?.type, findAsset(tx.toAssetId)?.type);
      const kind = transferKind(findAsset(tx.assetId), findAsset(tx.toAssetId));
      const route = `${assetName(tx.assetId)} → ${assetName(tx.toAssetId)}`;
      return {
        title : tx.memo || kind,
        sub : tx.memo && tx.memo !== kind ? `${kind} · ${route}` : route,
        kindCode,
        icon : <Icon name={kindCode === 'SAVING' || kindCode === 'WITHDRAWAL' ? 'invest' : 'transfer'} size={18}/>,
        iconStyle : kindCode === 'SAVING' || kindCode === 'WITHDRAWAL'
          ? {background : 'color-mix(in srgb, var(--series-3) 16%, transparent)', color : 'var(--series-3)'}
          : {background : 'var(--color-bg)', color : 'var(--color-text-muted)'},
      };
    }
    const color = category?.color;
    return {
      title : tx.memo || category?.name || TYPE_LABEL[tx.type],
      sub : [tx.memo ? category?.name : null, tx.tagName ? `#${tx.tagName}` : null, tx.assetId ? assetName(tx.assetId) : null]
        .filter(Boolean).join(' · ') || TYPE_LABEL[tx.type],
      icon : category?.icon || '📦',
      iconStyle : {
        background : color ? `color-mix(in srgb, ${color} 16%, transparent)` : 'var(--color-bg)',
        color : color ?? 'var(--color-text-muted)',
      },
    };
  };

  const amountView = (tx, kindCode) => {
    const inbound = isInbound(tx);
    if (tx.type === 'INCOME') return {text : `+${tx.amount.toLocaleString()}원`, cls : 'is-in'};
    if (tx.type === 'EXPENSE') return {text : `-${tx.amount.toLocaleString()}원`, cls : ''};
    if (inbound != null) return {text : `${inbound ? '+' : '-'}${tx.amount.toLocaleString()}원`, cls : inbound ? 'is-in' : ''};
    return {text : won(tx.amount), cls : kindCode === 'SAVING' ? 'is-saving' : 'is-transfer'};
  };

  const renderFeedRow = (tx) => {
    const d = describeFeed(tx);
    const amount = amountView(tx, d.kindCode);
    return (
      <li key={tx.id}>
        <button type="button" className="tx-row" onClick={() => startEdit(tx)}>
          <span className="tx-icon" style={d.iconStyle}>{d.icon}</span>
          <span className="tx-main">
            <span className="tx-title">
              {d.title}
              {tx.recurringId != null && <span className="tx-auto">자동</span>}
            </span>
            <span className="tx-sub">{d.sub}</span>
          </span>
          <span className={`tx-amount ${amount.cls}`}>{amount.text}</span>
        </button>
      </li>
    );
  };

  // 날짜 제목 오른쪽 합계: 달력용 일별 합계가 있으면 그 값(페이지 경계에서도 정확), 없으면 불러온 거래로 계산
  const dayTotals = (group) => {
    const fromProp = dailySums?.find((d) => d.date === group.date);
    if (fromProp) return fromProp;
    return group.items.reduce((sum, t) => {
      if (t.type === 'INCOME') sum.income += t.amount;
      else if (t.type === 'EXPENSE') sum.expense += t.amount;
      return sum;
    }, {income : 0, expense : 0});
  };

  // ---- 원장 행 (카카오뱅크형): 날짜 | 내용 | 금액 + 거래 후 잔액 ----
  const renderLedgerRow = (tx, showDate) => {
    const isTransfer = tx.type === 'TRANSFER';
    const category = findCategory(tx.categoryId);
    const inbound = isInbound(tx) ?? false;
    const title = tx.memo || (isTransfer ? transferKind(findAsset(tx.assetId), findAsset(tx.toAssetId)) : (category?.name ?? TYPE_LABEL[tx.type]));

    let sub;
    if (isTransfer) {
      sub = inbound ? `${assetName(tx.assetId)}에서 이체` : `${assetName(tx.toAssetId)}(으)로 이체`;
    } else {
      // 이 계좌에 연결된 체크카드로 쓴 거래면 카드 이름을 앞에 표시
      const viaCard = perspectiveAssetId != null && tx.assetId !== perspectiveAssetId ? assetName(tx.assetId) : null;
      sub = [viaCard, tx.memo ? category?.name : null, tx.tagName ? `#${tx.tagName}` : null]
        .filter(Boolean).join(' · ') || TYPE_LABEL[tx.type];
    }

    return (
      <li key={tx.id} className="ledger-row" onClick={() => startEdit(tx)}>
        <span className="ledger-date">{showDate ? formatShortDay(tx.transactionDate) : ''}</span>
        <div className="ledger-main">
          <span className="ledger-title">{title}</span>
          <span className="ledger-sub">{sub}{tx.recurringId != null && <span className="tx-auto">자동</span>}</span>
        </div>
        <div className="ledger-amounts">
          <span className={`ledger-amount${inbound ? ' is-in' : ''}`}>{inbound ? '' : '-'}{won(tx.amount)}</span>
          {tx.balanceAfter != null && <span className="ledger-balance">{won(tx.balanceAfter)}</span>}
        </div>
      </li>
    );
  };

  const editingTx = editing?.tx ?? null;

  return (
    <>
      <Sheet open={!!showForm} title={formTitle ?? '거래 추가'} onClose={() => onCloseForm?.()}>
        <TransactionForm
          key={JSON.stringify(formInitial ?? {})}
          initialValue={formInitial}
          onSubmit={(payload) => createMutation.mutate(payload)}
          onCancel={onCloseForm}
          submitting={createMutation.isPending}
        />
      </Sheet>

      <Sheet open={!!editingTx} title="거래 수정" onClose={closeEdit}>
        {editingTx && (
          <TransactionForm
            key={editingTx.id}
            initialValue={editingTx}
            onSubmit={(payload) => updateMutation.mutate({id : editingTx.id, payload})}
            onCancel={closeEdit}
            onDelete={() => {
              if (window.confirm('이 거래를 삭제할까요?')) deleteMutation.mutate(editingTx.id);
            }}
            submitting={updateMutation.isPending}
          />
        )}
      </Sheet>

      {isLoading && <LoadingSpinner/>}
      {error && <p className="state-message is-error">에러: {error.message}</p>}

      {showSummary && first && first.totalCount > 0 && (
        <div className="tx-summary">
          <span>{first.totalCount.toLocaleString()}건</span>
          {summary.income > 0 && <span className="is-in">수입 +{summary.income.toLocaleString()}원</span>}
          {summary.expense > 0 && <span>지출 -{summary.expense.toLocaleString()}원</span>}
          {isTable && perspectiveAssetId == null && summary.transferOut > 0 && <span>이체 {summary.transferOut.toLocaleString()}원</span>}
          {perspectiveAssetId != null && (summary.transferIn > 0 || summary.transferOut > 0) && (
            <span>이체 +{summary.transferIn.toLocaleString()}원 / -{summary.transferOut.toLocaleString()}원</span>
          )}
        </div>
      )}

      {first && items.length === 0 && <div className="empty-state">{emptyMessage}</div>}

      {items.length > 0 && isTable && (
        <TransactionTable
          items={items} sort={sort} onSort={setSort} onSelect={startEdit}
          findAsset={findAsset} findCategory={findCategory}
          amountOf={(tx) => amountView(tx, tx.type === 'TRANSFER' ? describeFeed(tx).kindCode : undefined)}
        />
      )}

      {items.length > 0 && variant === 'feed' && (
        <div className="tx-feed">
          {groups.map((g) => {
            const total = dayTotals(g);
            return (
              <section key={g.date} className="tx-day">
                <h2 className="tx-day-header">
                  <span>{formatDayHeader(g.date, groupWithMonth)}</span>
                  <span className="tx-day-total">
                    {total.income > 0 && <span className="is-in">+{total.income.toLocaleString()}원</span>}
                    {total.expense > 0 && <span>-{total.expense.toLocaleString()}원</span>}
                  </span>
                </h2>
                <ul className="tx-day-list">{g.items.map(renderFeedRow)}</ul>
              </section>
            );
          })}
        </div>
      )}

      {items.length > 0 && variant === 'ledger' && (
        <ul className="ledger">
          {groups.flatMap((g) => g.items.map((tx, i) => renderLedgerRow(tx, i === 0)))}
        </ul>
      )}

      <ScrollLoader hasNextPage={hasNextPage} isFetchingNextPage={isFetchingNextPage}
                    isFetchNextPageError={isFetchNextPageError} fetchNextPage={fetchNextPage}/>
    </>
  );
}

export default TransactionSearchList;
