import {describe, expect, it} from 'vitest';
import {applyPayments, equalPayment, interestOf, monthsUntil, planLoan} from './loanRules.js';

const loan = {
  principal : 120000000, balance : 100000000, baseDate : '2026-12-20', rate : 3.6, method : 'EQUAL_PAYMENT', maturity : '2036-12',
};

describe('대출 계산', () => {
  it('이자·개월 수·원리금균등 납부액', () => {
    expect(interestOf(100000000, 3.6)).toBe(300000);
    expect(monthsUntil('2027-01', '2027-12')).toBe(12);
    expect(monthsUntil('2027-01', '2026-12')).toBe(0);
    expect(equalPayment(1200000, 0, 12)).toBe(100000);
    // 1억, 연 3.6%, 120개월 = 약 993,564원
    expect(Math.abs(equalPayment(100000000, 3.6, 120) - 993564)).toBeLessThan(200);
  });

  it('기준일 뒤에 기록된 납부만 빼고, 앞의 납부는 거꾸로 계산', () => {
    const {balance, history} = applyPayments(loan, [
      {date : '2027-01-14', amount : 1000000}, {date : '2026-12-14', amount : 1000000},
    ]);
    expect(balance).toBe(99300000); // 이자 300,000 + 원금 700,000
    expect(history.map((h) => [h.date, h.balance])).toEqual([['2026-12-14', 100000000], ['2027-01-14', 99300000]]);
    // 거꾸로 구한 납부를 앞으로 다시 계산하면 같은 이자
    const before = 100000000 + history[0].principal;
    expect(Math.abs(interestOf(before, 3.6) - history[0].interest)).toBeLessThanOrEqual(1);
  });

  it('원금균등은 매달 같은 원금, 만기일시는 원금이 줄지 않음', () => {
    const pay = [{date : '2027-01-14', amount : 1000000}];
    expect(applyPayments({...loan, method : 'EQUAL_PRINCIPAL'}, pay).balance).toBe(100000000 - Math.ceil(100000000 / 120));
    expect(applyPayments({...loan, method : 'BULLET'}, pay).balance).toBe(100000000);
  });

  it('계획: 원리금균등은 만기에 끝나고, 더 많이 내면 일찍 끝남', () => {
    const plan = planLoan(loan, loan.balance, '2027-01');
    expect(plan.rows).toHaveLength(120);
    expect(plan.rows.at(-1)).toMatchObject({month : '2036-12', balance : 0});
    expect(plan.balloon).toBe(0);
    expect(plan.rows.reduce((s, r) => s + r.principal, 0)).toBe(100000000);
    const faster = planLoan(loan, loan.balance, '2027-01', 2000000);
    expect(faster.rows.length).toBeLessThan(60);
    expect(faster.rows.at(-1).balance).toBe(0);
  });

  it('계획: 적게 내면 만기에 남은 돈, 이자보다 적으면 멈춤, 만기일시', () => {
    const slow = planLoan(loan, loan.balance, '2027-01', 500000);
    expect(slow.rows).toHaveLength(120);
    expect(slow.balloon).toBeGreaterThan(50000000);
    expect(planLoan(loan, loan.balance, '2027-01', 300000).stuck).toBe(true);
    const bullet = planLoan({...loan, method : 'BULLET'}, loan.balance, '2027-01', 300000);
    expect(bullet.rows[0]).toMatchObject({principal : 0, interest : 300000});
    expect(bullet.balloon).toBe(100000000);
  });

  it('원금균등 계획은 내는 돈이 점점 줄고, 다 갚았거나 만기가 지나면 빈 계획', () => {
    const {rows} = planLoan({...loan, method : 'EQUAL_PRINCIPAL'}, loan.balance, '2027-01');
    expect(rows[0].amount).toBeGreaterThan(rows[60].amount);
    expect(rows.at(-1).balance).toBe(0);
    expect(planLoan(loan, 0, '2027-01').rows).toEqual([]);
    expect(planLoan(loan, 1000, '2037-01').rows).toEqual([]);
  });
});
