import {describe, expect, it} from 'vitest';
import {amountForMonth, dateForMonth, dueMonths, monthsToApply, nextOccurrence, occurrenceDate} from './recurringRules.js';

const base = {isActive : true, amount : 50000, dayOfMonth : 25, startMonth : '2026-11', endMonth : null, lastAppliedMonth : null};

describe('자동 거래 규칙', () => {
  it('거래일: 그 달에 없는 날은 말일', () => {
    expect(dateForMonth(31, '2027-02')).toBe('2027-02-28');
    expect(dateForMonth(31, '2028-02')).toBe('2028-02-29');
    expect(dateForMonth(5, '2026-12')).toBe('2026-12-05');
  });

  it('주말이면 월요일로, 끄면 그대로', () => {
    expect(occurrenceDate({...base, dayOfMonth : 5}, '2026-12')).toBe('2026-12-07'); // 토
    expect(occurrenceDate({...base, dayOfMonth : 13}, '2026-12')).toBe('2026-12-14'); // 일
    expect(occurrenceDate({...base, dayOfMonth : 31}, '2027-01')).toBe('2027-02-01'); // 일, 다음 달
    expect(occurrenceDate({...base, dayOfMonth : 5, shiftWeekend : false}, '2026-12')).toBe('2026-12-05');
  });

  it('거래일이 된 달만', () => {
    expect(dueMonths(base, '2026-12-24')).toEqual(['2026-11']);
    expect(dueMonths(base, '2026-12-25')).toEqual(['2026-11', '2026-12']);
  });

  it('금액: 예약한 달부터 바뀐 금액', () => {
    const r = {...base, amountChanges : [{fromMonth : '2028-01', amount : 60000}, {fromMonth : '2027-01', amount : 55000}]};
    expect(amountForMonth(r, '2026-12')).toBe(50000);
    expect(amountForMonth(r, '2027-01')).toBe(55000);
    expect(amountForMonth(r, '2027-12')).toBe(55000);
    expect(amountForMonth(r, '2028-03')).toBe(60000);
  });

  it('적용할 달: 처음이면 시작 달부터, 이후는 마지막 적용 다음 달부터 이번 달까지', () => {
    expect(monthsToApply(base, '2026-12')).toEqual(['2026-11', '2026-12']);
    expect(monthsToApply({...base, lastAppliedMonth : '2026-12'}, '2026-12')).toEqual([]);
    expect(monthsToApply({...base, lastAppliedMonth : '2026-11'}, '2027-02')).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(monthsToApply({...base, startMonth : '2027-01'}, '2026-12')).toEqual([]);
  });

  it('종료 달 이후·중지 상태는 만들지 않음', () => {
    expect(monthsToApply({...base, endMonth : '2026-11'}, '2027-03')).toEqual(['2026-11']);
    expect(monthsToApply({...base, isActive : false}, '2026-12')).toEqual([]);
  });

  it('다음 거래 표시', () => {
    expect(nextOccurrence({...base, lastAppliedMonth : '2026-12'}, '2026-12'))
      .toEqual({month : '2027-01', date : '2027-01-25', amount : 50000});
    expect(nextOccurrence({...base, endMonth : '2026-12', lastAppliedMonth : '2026-12'}, '2026-12')).toBeNull();
  });
});
