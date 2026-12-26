// 매월 자동 거래 규칙 (DB 없이 테스트 가능)
//
// recurring 필드
//   name          : 거래 메모로 들어갈 이름 (보험료, 통신비 …)
//   type, categoryId, tagId, assetId, toAssetId : 만들어질 거래와 같은 의미
//   amount        : 기본 금액
//   amountChanges : [{fromMonth : 'YYYY-MM', amount}] 그 달부터 바뀌는 금액 (연 1회 인상 등 미래 금액 예약)
//   dayOfMonth    : 매월 거래일 (1~31, 그 달에 없는 날이면 말일)
//   shiftWeekend  : 거래일이 토·일이면 월요일로 미룸 (자동이체는 다음 영업일에 빠짐). false가 아니면 켜짐. 공휴일은 모름
//   startMonth    : 처음 적용할 달, endMonth : 마지막 달 (없으면 계속)
//   isActive      : 일시 중지 여부
//   lastAppliedMonth : 거래를 마지막으로 만든 달 (이 달까지는 다시 만들지 않음)
//
// 적용 방식: 거래일이 되면(또는 지난 뒤 앱을 처음 열 때) 그 거래일 날짜로 거래를 만든다.
// 그 전까지는 "예정"으로만 보여 주고 잔액·통계에는 넣지 않는다.

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (value) => typeof value === 'string' && MONTH_PATTERN.test(value);

const toIndex = (month) => {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + (m - 1);
};
const fromIndex = (index) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
export const nextMonth = (month) => fromIndex(toIndex(month) + 1);
export const compareMonth = (a, b) => toIndex(a) - toIndex(b);

// 그 달의 거래일 (31일 설정이면 2월은 28·29일)
export const dateForMonth = (dayOfMonth, month) => {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${month}-${String(Math.min(dayOfMonth, last)).padStart(2, '0')}`;
};

// 실제 거래일. 주말이면 월요일로 미루며, 말일이 주말이면 다음 달 초가 될 수 있음
export const occurrenceDate = (recurring, month) => {
  const date = dateForMonth(recurring.dayOfMonth, month);
  if (recurring.shiftWeekend === false) return date;
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).getDay();
  if (weekday !== 0 && weekday !== 6) return date;
  const moved = new Date(y, m - 1, d + (weekday === 6 ? 2 : 1));
  return `${moved.getFullYear()}-${String(moved.getMonth() + 1).padStart(2, '0')}-${String(moved.getDate()).padStart(2, '0')}`;
};

// 그 달에 적용할 금액: fromMonth가 그 달 이하인 변경 중 가장 최근 것, 없으면 기본 금액
export const amountForMonth = (recurring, month) => {
  const changes = (recurring.amountChanges ?? [])
    .filter((c) => compareMonth(c.fromMonth, month) <= 0)
    .sort((a, b) => compareMonth(a.fromMonth, b.fromMonth));
  return changes.length ? changes.at(-1).amount : recurring.amount;
};

// 아직 만들지 않은 달 목록 (지난 실행 이후 밀린 달 포함, currentMonth까지)
export const monthsToApply = (recurring, currentMonth) => {
  if (!recurring.isActive || !isMonth(recurring.startMonth)) return [];
  const from = recurring.lastAppliedMonth && compareMonth(recurring.lastAppliedMonth, recurring.startMonth) >= 0
    ? nextMonth(recurring.lastAppliedMonth)
    : recurring.startMonth;
  const end = recurring.endMonth && compareMonth(recurring.endMonth, currentMonth) < 0 ? recurring.endMonth : currentMonth;
  const months = [];
  for (let m = from; compareMonth(m, end) <= 0; m = nextMonth(m)) months.push(m);
  return months;
};

// 거래일이 된(지난 것 포함) 달 = 지금 거래를 만들어야 할 달. today: 'YYYY-MM-DD'
export const dueMonths = (recurring, today) =>
  monthsToApply(recurring, today.slice(0, 7)).filter((month) => occurrenceDate(recurring, month) <= today);

// month에 예정된(거래일이 아직 안 된) 거래. 없으면 null
export const scheduledIn = (recurring, month, today) => {
  if (!monthsToApply(recurring, month).includes(month)) return null;
  const date = occurrenceDate(recurring, month);
  return date > today ? {month, date, amount : amountForMonth(recurring, month)} : null;
};

// 다음에 만들어질 거래 (목록 표시용). 끝났거나 중지면 null
export const nextOccurrence = (recurring, currentMonth) => {
  if (!recurring.isActive) return null;
  let month = recurring.lastAppliedMonth && compareMonth(recurring.lastAppliedMonth, recurring.startMonth) >= 0
    ? nextMonth(recurring.lastAppliedMonth)
    : recurring.startMonth;
  if (compareMonth(month, currentMonth) < 0) month = currentMonth;
  if (recurring.endMonth && compareMonth(month, recurring.endMonth) > 0) return null;
  return {month, date : occurrenceDate(recurring, month), amount : amountForMonth(recurring, month)};
};
