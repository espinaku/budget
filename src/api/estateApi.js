import {db, now} from '../db/db.js';
import {fail, requireText, toId} from '../db/errors.js';
import {applyPayments, LOAN_METHODS, planLoan} from '../db/loanRules.js';
import {isMonth, nextOccurrence} from '../db/recurringRules.js';
import {isValidAmount} from '../db/transactionRules.js';
import {shiftMonth} from '../utils/month.js';
import {todayLocal} from '../utils/parseTransactionText.js';

// 부동산과 대출. 자산 잔액·총자산·통계에는 넣지 않고 이 화면에서만 본다 (현금 흐름이 집값에 묻히지 않도록).
// 매달 내는 돈은 자동 거래로 기록된 지출을 그대로 읽어 원금·이자로 나눈다.

const NAME_MAX_LENGTH = 30;

// 대출 하나의 현재 상태
const describeLoan = (loan, recurrings, transactions, today) => {
  const recurring = recurrings.find((r) => r.id === loan.recurringId) ?? null;
  const payments = recurring
    ? transactions.filter((t) => t.recurringId === recurring.id && t.transactionDate <= today).map((t) => ({date : t.transactionDate, amount : t.amount}))
    : [];
  const {balance, history} = applyPayments(loan, payments);
  const month = today.slice(0, 7);
  // 다음 납부: 자동 거래의 다음 거래. 연결이 없거나 끝났으면 다음 달부터로 봄
  const next = recurring ? nextOccurrence(recurring, month) : null;
  const startMonth = next?.month ?? shiftMonth(month, 1);
  const monthlyAmount = next?.amount ?? null;
  return {
    ...loan,
    currentBalance : balance,
    nextDate : next?.date ?? null,
    recurringName : recurring?.name ?? null,
    history,
    plan : planLoan(loan, balance, startMonth, loan.method === 'EQUAL_PAYMENT' ? monthlyAmount : null),
    repaid : Math.max(0, loan.principal - balance),
  };
};

// 목록: 저장된 값 + 계산 결과
//   debt(남은 대출 합), equity(시세 - 남은 대출), borrowed(처음 빌린 합), repaid(갚은 원금 합)
//   구매 금액이 있으면 ownMoney(구매 금액 - 빌린 돈), gain(시세 - 구매 금액). equity = ownMoney + repaid + gain
export const getEstates = async (today = todayLocal()) => {
  const [estates, recurrings] = await Promise.all([db.estates.orderBy('sortOrder').toArray(), db.recurrings.toArray()]);
  const ids = estates.flatMap((e) => e.loans.map((l) => l.recurringId)).filter((id) => id != null);
  const transactions = ids.length ? await db.transactions.where('recurringId').anyOf([...new Set(ids)]).toArray() : [];
  return estates.map((e) => {
    const loans = e.loans.map((l) => describeLoan(l, recurrings, transactions, today));
    const debt = loans.reduce((sum, l) => sum + l.currentBalance, 0);
    const borrowed = loans.reduce((sum, l) => sum + l.principal, 0);
    const purchasePrice = e.purchasePrice ?? null; // 구매 금액 칸이 생기기 전에 저장한 행에는 없음
    return {
      ...e, loans, debt, borrowed, purchasePrice,
      equity : e.value - debt,
      repaid : borrowed - debt,
      ownMoney : purchasePrice == null ? null : purchasePrice - borrowed,
      gain : purchasePrice == null ? null : e.value - purchasePrice,
    };
  });
};

// 화면 값 → 저장할 행. before : 수정 전 (계산 결과 포함)
const buildRow = (p, before, today) => {
  requireText(p.name, NAME_MAX_LENGTH);
  const value = Number(p.value);
  const purchasePrice = toId(p.purchasePrice); // 비워 두면 null
  if (!isValidAmount(value) || (purchasePrice != null && !isValidAmount(purchasePrice))) fail('ESTATE_INVALID');
  const loans = (p.loans ?? []).map((l, i) => {
    const row = {
      key : l.key ?? `${Date.now()}-${i}`,
      name : String(l.name ?? '').trim().slice(0, NAME_MAX_LENGTH) || '대출',
      principal : Number(l.principal),
      balance : Number(l.balance),
      baseDate : today,
      rate : Number(l.rate),
      method : l.method,
      maturity : l.maturity,
      recurringId : toId(l.recurringId),
    };
    if (!isValidAmount(row.principal) || !Number.isInteger(row.balance) || row.balance < 0 || row.balance > row.principal
      || !(row.rate >= 0 && row.rate <= 30) || l.rate === '' || !LOAN_METHODS.includes(row.method) || !isMonth(row.maturity)) {
      fail('ESTATE_INVALID');
    }
    // 남은 대출을 고치지 않았으면 기준일을 그대로 둬서 지금까지의 계산을 유지.
    // 금액·금리·방식·연결이 바뀌면 오늘 금액을 새 기준으로 삼음 (지난 납부를 새 금리로 다시 계산하지 않도록)
    const old = before?.loans.find((x) => x.key === row.key);
    if (old && old.currentBalance === row.balance && ['rate', 'method', 'recurringId'].every((k) => old[k] === row[k])) {
      return {...row, balance : old.balance, baseDate : old.baseDate};
    }
    return row;
  });
  const linked = loans.map((l) => l.recurringId).filter((id) => id != null);
  if (new Set(linked).size !== linked.length) fail('ESTATE_LINK_DUPLICATED');
  return {name : p.name.trim(), value, purchasePrice, loans};
};

export const createEstate = async (payload, today = todayLocal()) => {
  const row = buildRow(payload, null, today);
  const last = await db.estates.orderBy('sortOrder').last();
  const saved = {...row, sortOrder : last ? last.sortOrder + 1 : 0, createdAt : now(), updatedAt : now()};
  saved.id = await db.estates.add(saved);
  return saved;
};

export const updateEstate = async (id, payload, today = todayLocal()) => {
  const before = (await getEstates(today)).find((e) => e.id === Number(id));
  if (!before) fail('ESTATE_NOT_FOUND');
  await db.estates.update(before.id, {...buildRow(payload, before, today), updatedAt : now()});
};

export const deleteEstate = async (id) => {
  if (!(await db.estates.get(Number(id)))) fail('ESTATE_NOT_FOUND');
  await db.estates.delete(Number(id));
};
