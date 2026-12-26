import Icon from "../../components/common/Icon.jsx";
import {WEEKDAYS, formatShortDay, parseLocalDate} from "../../utils/month.js";
import {transferKind} from "../../utils/transfer.js";

const TYPES = {EXPENSE : '지출', INCOME : '수입', TRANSFER : '이체'};

// 처음 눌렀을 때 방향: 날짜·금액은 큰 것부터, 글자는 가나다순
const COLUMNS = [
  {key : 'date', label : '날짜', descFirst : true},
  {key : 'type', label : '종류'},
  {key : 'amount', label : '금액', descFirst : true},
  {key : 'category', label : '카테고리'},
  {key : 'tag', label : '태그'},
  {key : 'asset', label : '자산'},
  {key : 'memo', label : '내용'},
];

// PC 거래 표. 열 제목을 누르면 정렬, 줄을 누르면 수정
// props : items, sort {key, desc}, onSort(sort), onSelect(tx), findAsset(id), findCategory(id), amountOf(tx) → {text, cls}
function TransactionTable({items, sort, onSort, onSelect, findAsset, findCategory, amountOf}) {
  const byDate = sort.key === 'date';
  return (
    <div className="card tx-table-wrap">
      <table className="tx-table">
        <thead>
          <tr>
            {COLUMNS.map((c) => {
              const active = sort.key === c.key;
              return (
                <th key={c.key} className={`col-${c.key}`} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                  <button type="button" className={active ? 'is-active' : ''}
                          onClick={() => onSort({key : c.key, desc : active ? !sort.desc : !!c.descFirst})}>
                    {c.label}<span aria-hidden="true">{active ? (sort.desc ? '↓' : '↑') : ''}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {items.map((tx, i) => {
            const date = parseLocalDate(tx.transactionDate);
            const newDay = byDate && i > 0 && items[i - 1].transactionDate !== tx.transactionDate;
            const category = findCategory(tx.categoryId);
            const transfer = tx.type === 'TRANSFER';
            const [from, to] = [findAsset(tx.assetId), findAsset(tx.toAssetId)];
            const amount = amountOf(tx);
            return (
              <tr key={tx.id} tabIndex={0} className={newDay ? 'is-new-day' : ''} onClick={() => onSelect(tx)}
                  onKeyDown={(e) => e.key === 'Enter' && onSelect(tx)}>
                <td className="col-date">
                  {date.getFullYear() !== new Date().getFullYear() && `${date.getFullYear()}.`}{formatShortDay(tx.transactionDate)}
                  <small>{WEEKDAYS[date.getDay()]}</small>
                </td>
                <td><span className={`tx-type is-${tx.type.toLowerCase()}`}>{TYPES[tx.type]}</span></td>
                <td className={`col-amount tx-amount ${amount.cls}`}>{amount.text}</td>
                <td>{transfer
                  ? <span className="is-muted"><Icon name="transfer" size={15}/> {transferKind(from, to)}</span>
                  : <>{category?.icon} {category?.name}</>}</td>
                <td className="is-muted">{tx.tagName ? `#${tx.tagName}` : ''}</td>
                <td className="is-muted">{transfer ? `${from?.name ?? '-'} → ${to?.name ?? '-'}` : from?.name}</td>
                <td title={tx.memo || undefined}>{tx.memo}{tx.recurringId != null && <span className="tx-auto">자동</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default TransactionTable;
