import {shiftMonth} from '../utils/month.js';

// 부동산 대출 계산 (순수 함수). 이자는 "남은 대출 × 연이율 ÷ 12" (원 미만 버림)로 어림한다.
// 은행은 날짜 수로 계산하기도 해서 몇천 원씩 다를 수 있고, 은행 잔액을 다시 입력하면 그때부터 맞춰진다.
//
// loan
//   principal    : 처음 빌린 금액
//   balance      : baseDate 시점의 남은 대출 (사용자가 은행 앱을 보고 입력)
//   baseDate     : 'YYYY-MM-DD'. 이 날짜보다 뒤에 기록된 납부만 balance에서 뺀다
//   rate         : 연이율 % (3.5)
//   method       : EQUAL_PAYMENT 원리금균등 | EQUAL_PRINCIPAL 원금균등 | BULLET 만기일시
//   maturity     : 만기 달 'YYYY-MM'
//   recurringId  : 매달 내는 자동 거래 (없으면 남은 대출이 저절로 줄지 않음)
export const LOAN_METHODS = ['EQUAL_PAYMENT', 'EQUAL_PRINCIPAL', 'BULLET'];

const MAX_MONTHS = 600;

const monthIndex = (month) => {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + m;
};
// from 달부터 to 달까지의 개월 수 (양쪽 포함)
export const monthsUntil = (from, to) => Math.max(0, monthIndex(to) - monthIndex(from) + 1);

export const interestOf = (balance, rate) => Math.floor((balance * rate) / 1200);

// 원리금균등 한 달 납부액
export const equalPayment = (balance, rate, months) => {
  if (months <= 0) return 0;
  const r = rate / 1200;
  return r === 0 ? Math.ceil(balance / months) : Math.ceil((balance * r) / (1 - (1 + r) ** -months));
};

// 원금균등에서 매달 갚는 원금 (기준일 다음 달부터 만기까지 똑같이 나눔)
const fixedPrincipal = (loan) => {
  const months = monthsUntil(shiftMonth(loan.baseDate.slice(0, 7), 1), loan.maturity);
  return months ? Math.ceil(loan.balance / months) : loan.balance;
};

// 기록된 납부로 남은 대출 계산. payments : [{date, amount}]
// 반환 {balance, history : [{date, amount, principal, interest, balance}]} (날짜순, balance는 낸 뒤)
export const applyPayments = (loan, payments) => {
  const sorted = [...payments].sort((a, b) => a.date.localeCompare(b.date));
  const history = [];

  // 기준일 뒤: 이자를 뺀 나머지가 원금
  let balance = loan.balance;
  for (const p of sorted.filter((x) => x.date > loan.baseDate)) {
    const interest = Math.min(interestOf(balance, loan.rate), p.amount);
    const wanted = loan.method === 'BULLET' ? 0 : loan.method === 'EQUAL_PRINCIPAL' ? fixedPrincipal(loan) : p.amount - interest;
    const principal = Math.min(wanted, balance);
    balance -= principal;
    history.push({date : p.date, amount : p.amount, principal, interest : p.amount - principal, balance});
  }

  // 기준일까지: 거꾸로 계산해 내기 전 금액을 되찾음
  let after = loan.balance;
  for (const p of sorted.filter((x) => x.date <= loan.baseDate).reverse()) {
    const before = loan.method === 'BULLET' ? after
      : loan.method === 'EQUAL_PRINCIPAL' ? after + fixedPrincipal(loan)
        : Math.round((after + p.amount) / (1 + loan.rate / 1200));
    const principal = Math.max(0, Math.min(before, loan.principal) - after);
    history.unshift({date : p.date, amount : p.amount, principal, interest : p.amount - principal, balance : after});
    after += principal;
  }
  return {balance, history};
};

// 앞으로의 상환 계획. monthlyAmount : 매달 실제로 내는 금액 (없으면 만기에 맞춰 계산, 원리금균등에서만 사용)
// 반환 {rows : [{month, amount, principal, interest, balance}], balloon(만기에 한꺼번에 갚을 돈), stuck(이자도 못 갚는 금액)}
export const planLoan = (loan, balance, startMonth, monthlyAmount) => {
  const rows = [];
  const months = Math.min(monthsUntil(startMonth, loan.maturity), MAX_MONTHS);
  if (balance <= 0 || !months) return {rows, balloon : 0, stuck : false};
  const payment = monthlyAmount || equalPayment(balance, loan.rate, months);
  if (loan.method === 'EQUAL_PAYMENT' && payment <= interestOf(balance, loan.rate)) return {rows, balloon : 0, stuck : true};
  const evenPrincipal = Math.ceil(balance / months);

  let rest = balance;
  let balloon = 0;
  for (let i = 0; i < months && rest > 0; i++) {
    const interest = interestOf(rest, loan.rate);
    let principal = Math.min(rest, loan.method === 'BULLET' ? 0 : loan.method === 'EQUAL_PRINCIPAL' ? evenPrincipal : payment - interest);
    if (i === months - 1 && principal < rest) { // 만기: 남은 돈을 모두 갚음
      balloon = rest - principal;
      principal = rest;
    }
    rest -= principal;
    rows.push({month : shiftMonth(startMonth, i), amount : principal + interest, principal, interest, balance : rest});
  }
  // 몇백 원 단위 끝자리 차이는 한꺼번에 갚는 돈으로 보지 않음
  return {rows, balloon : balloon > payment || loan.method === 'BULLET' ? balloon : 0, stuck : false};
};
