// 자산 목록의 금액 영역. usage : /api/assets/usage의 해당 자산 항목 (없으면 undefined)
import {isCardType} from "./assetLabels.js";

// 들어온 돈(초록) / 나간 돈(빨강). 0인 쪽은 흐리게
function InOut({income, expense}) {
  return (
    <>
      <span className={income ? 'amount-income' : 'amount-zero'}>+{income.toLocaleString()}</span>
      {' / '}
      <span className={expense ? 'amount-expense' : 'amount-zero'}>-{expense.toLocaleString()}</span>
    </>
  );
}

// scheduledChange : 이번 달 남은 예정 거래가 잔액에 줄 변화 (없으면 undefined)
function AssetAmounts({asset, usage, monthNumber, scheduledChange}) {
  const expense = usage?.expense ?? 0;
  const income = usage?.income ?? 0;
  const transferIn = usage?.transferIn ?? 0;
  const transferOut = usage?.transferOut ?? 0;

  if (isCardType(asset.type)) {
    return (
      <div className="asset-amounts">
        <span className={`amount${expense ? ' amount-expense' : ''}`}>{expense ? '-' : ''}{expense.toLocaleString()}원</span>
        {transferIn > 0 && (
          <span className="list-item-meta">{monthNumber}월 납부 {transferIn.toLocaleString()}</span>
        )}
      </div>
    );
  }

  return (
    <div className="asset-amounts">
      {asset.balance != null && <span className="amount">{Number(asset.balance).toLocaleString()}원</span>}
      {asset.balance != null && !!scheduledChange && (
        <span className="list-item-meta">예정 반영 후 {(asset.balance + scheduledChange).toLocaleString()}원</span>
      )}
      {(income > 0 || expense > 0) && (
        <span className="list-item-meta">
          {monthNumber}월 <InOut income={income} expense={expense}/>
        </span>
      )}
      {(transferIn > 0 || transferOut > 0) && (
        <span className="list-item-meta">
          이체 <InOut income={transferIn} expense={transferOut}/>
        </span>
      )}
    </div>
  );
}

export default AssetAmounts;
