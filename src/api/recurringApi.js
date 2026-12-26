import {db, now} from '../db/db.js';
import {fail, requireText, toId} from '../db/errors.js';
import {effectsOf, isValidAmount, TRANSACTION_TYPES} from '../db/transactionRules.js';
import {amountForMonth, compareMonth, dueMonths, isMonth, occurrenceDate, scheduledIn} from '../db/recurringRules.js';
import {getCurrentMonth, shiftMonth} from '../utils/month.js';
import {todayLocal} from '../utils/parseTransactionText.js';
import {checkTransactionRequest, createTransaction} from './transactionApi.js';

// 매월 자동 거래 (보험료·통신비·적금 자동이체 등). 규칙은 db/recurringRules.js

const NAME_MAX_LENGTH = 100;

export const getRecurrings = () => db.recurrings.orderBy('sortOrder').toArray();

const find = async (id) => {
  const r = await db.recurrings.get(Number(id));
  if (!r) fail('RECURRING_NOT_FOUND');
  return r;
};

// 화면 값 → 저장할 필드. 거래로 만들 수 있는 조합인지(카테고리·자산·이체 규칙)는 거래 검증을 그대로 사용
const buildRecurring = async (p) => {
  requireText(p.name, NAME_MAX_LENGTH);
  const amount = Number(p.amount);
  const dayOfMonth = Number(p.dayOfMonth);
  const endMonth = p.endMonth || null;
  const amountChanges = (p.amountChanges ?? [])
    .filter((c) => c && (c.fromMonth || c.amount))
    .map((c) => ({fromMonth : c.fromMonth, amount : Number(c.amount)}))
    .sort((a, b) => (isMonth(a.fromMonth) && isMonth(b.fromMonth) ? compareMonth(a.fromMonth, b.fromMonth) : 0));

  if (!TRANSACTION_TYPES.includes(p.type)
    || !isValidAmount(amount)
    || !Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31
    || !isMonth(p.startMonth)
    || (endMonth && (!isMonth(endMonth) || compareMonth(endMonth, p.startMonth) < 0))
    || !amountChanges.every((c) => isMonth(c.fromMonth) && isValidAmount(c.amount))
    || new Set(amountChanges.map((c) => c.fromMonth)).size !== amountChanges.length) {
    fail('RECURRING_INVALID');
  }

  const transfer = p.type === 'TRANSFER';
  const row = {
    name : p.name.trim(),
    type : p.type,
    amount,
    amountChanges,
    dayOfMonth,
    shiftWeekend : p.shiftWeekend !== false,
    startMonth : p.startMonth,
    endMonth,
    categoryId : transfer ? null : toId(p.categoryId),
    tagId : transfer ? null : toId(p.tagId),
    assetId : toId(p.assetId),
    toAssetId : transfer ? toId(p.toAssetId) : null,
  };
  await checkTransactionRequest(toTransaction(row, p.startMonth));
  return row;
};

const toTransaction = (r, month) => ({
  type : r.type,
  amount : amountForMonth(r, month),
  memo : r.name,
  transactionDate : occurrenceDate(r, month),
  categoryId : r.categoryId,
  tagId : r.tagId,
  assetId : r.assetId,
  toAssetId : r.toAssetId,
  recurringId : r.id,
  recurringMonth : month,
});

export const createRecurring = async (payload) => {
  const row = await buildRecurring(payload);
  const last = await db.recurrings.orderBy('sortOrder').last();
  const saved = {
    ...row,
    isActive : true,
    lastAppliedMonth : null,
    lastError : null,
    sortOrder : last ? last.sortOrder + 1 : 0,
    createdAt : now(),
    updatedAt : now(),
  };
  saved.id = await db.recurrings.add(saved);
  return saved;
};

// 수정은 아직 만들지 않은 달부터 반영 (이미 만든 거래는 거래 화면에서 직접 고친다)
export const updateRecurring = async (id, payload) => {
  const before = await find(id);
  const row = await buildRecurring(payload);
  const after = {...before, ...row, lastError : null, updatedAt : now()};
  await db.recurrings.put(after);
  return after;
};

// 일시 중지 / 다시 시작. 다시 시작하면 중지 기간은 건너뛰고 이번 달부터 적용
export const toggleRecurring = async (id, currentMonth = getCurrentMonth()) => {
  const r = await find(id);
  const changes = {isActive : !r.isActive, updatedAt : now()};
  if (!r.isActive) {
    const prevMonth = shiftMonth(currentMonth, -1);
    if (!r.lastAppliedMonth || compareMonth(r.lastAppliedMonth, prevMonth) < 0) changes.lastAppliedMonth = prevMonth;
    changes.lastError = null;
  }
  await db.recurrings.update(r.id, changes);
  return {...r, ...changes};
};

// 삭제해도 이미 만든 거래는 남는다
export const deleteRecurring = async (id) => {
  const r = await find(id);
  await db.recurrings.delete(r.id);
};

// 이미 만든 달인지. recurringMonth가 없는 예전 거래는 거래일의 달로 판단
const existsFor = (r, month) => db.transactions.where('recurringId').equals(r.id)
  .filter((t) => (t.recurringMonth ?? t.transactionDate.slice(0, 7)) === month).count();

// 거래일이 된 자동 거래를 만든다 (며칠 뒤에 열어도 원래 거래일로 기록). 반환: 만든 거래 수
// 여러 곳에서 동시에 불려도(StrictMode, 화면 복귀) 한 번만 실행되도록 진행 중인 실행을 공유
let running = null;
export const applyRecurrings = (today = todayLocal()) => {
  if (!running) running = runApply(today).finally(() => { running = null; });
  return running;
};

const runApply = async (today) => {
  let created = 0;
  for (const r of await getRecurrings()) {
    for (const month of dueMonths(r, today)) {
      try {
        // 다른 탭 등에서 이미 만든 달이면 건너뜀
        if (!(await existsFor(r, month))) {
          await createTransaction(toTransaction(r, month));
          created += 1;
        }
        await db.recurrings.update(r.id, {lastAppliedMonth : month, lastError : null});
      } catch (e) {
        // 자산·카테고리 삭제 등으로 만들 수 없으면 이 항목은 멈추고 설정 화면에 사유 표시
        await db.recurrings.update(r.id, {lastError : e?.message ?? String(e)});
        break;
      }
    }
  }
  return created;
};

// month에 예정된 거래 (거래일 순). 잔액·통계에는 아직 들어가지 않은 것
export const getScheduled = async (month, today = todayLocal()) => (await getRecurrings())
  .map((r) => ({r, next : scheduledIn(r, month, today)}))
  .filter(({next}) => next)
  .map(({r, next}) => ({
    recurringId : r.id, name : r.name, type : r.type, categoryId : r.categoryId, assetId : r.assetId, toAssetId : r.toAssetId,
    ...next,
  }))
  .sort((a, b) => a.date.localeCompare(b.date) || a.recurringId - b.recurringId);

// 이번 달 남은 예정 거래가 자산 잔액에 줄 변화 {assetId : 증감액} (변화가 있는 자산만)
export const getScheduledBalanceChanges = async (today = todayLocal()) => {
  const [list, assets] = await Promise.all([getScheduled(today.slice(0, 7), today), db.assets.toArray()]);
  const map = new Map(assets.map((a) => [a.id, a]));
  const changes = {};
  for (const e of list.flatMap((t) => effectsOf(map, t))) {
    if (e.assetId == null || !e.types.includes(map.get(e.assetId)?.type)) continue;
    changes[e.assetId] = (changes[e.assetId] ?? 0) + e.delta;
  }
  return changes;
};

// 예정보다 먼저 빠져나갔을 때: 이번 달 예정 거래를 오늘 날짜로 바로 기록
export const recordScheduledNow = async (id, today = todayLocal()) => {
  await running; // 자동 기록과 겹치지 않게
  return db.transaction('rw', db.recurrings, db.transactions, db.assets, db.categories, db.tags, async () => {
    const r = await find(id);
    const month = today.slice(0, 7);
    if (!scheduledIn(r, month, today) || await existsFor(r, month)) return null;
    const saved = await createTransaction({...toTransaction(r, month), transactionDate : today});
    await db.recurrings.update(r.id, {lastAppliedMonth : month, lastError : null});
    return saved;
  });
};
