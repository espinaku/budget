import 'fake-indexeddb/auto';
import {createEstate, getEstates, updateEstate} from '../api/estateApi.js';
import {getDashboard} from '../api/dashboardApi.js';
import {beforeEach, describe, expect, it} from 'vitest';
import Dexie from 'dexie';
import {db} from './db.js';
import {createAsset, getAsset, getAssetUsage, updateAsset} from '../api/assetApi.js';
import {createCategory, deleteCategory, getCategories, reorderCategories} from '../api/categoryApi.js';
import {createTag, deleteTag, getTagPage, getTags, updateTag} from '../api/tagApi.js';
import {
  createTransaction, deleteTransaction, getDailySums, getFrequentTransactions, getSuggestions, searchTransactions,
  updateTransaction,
} from '../api/transactionApi.js';
import {getCategoryStats, getMonthlyStats, getTagStats, getYearStats} from '../api/statsApi.js';
import {buildBackup, inspectBackup, restoreBackup} from '../api/backupApi.js';
import {
  applyRecurrings, createRecurring, deleteRecurring, getRecurrings, getScheduled, getScheduledBalanceChanges, recordScheduledNow, toggleRecurring, updateRecurring,
} from '../api/recurringApi.js';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const tx = (p) => createTransaction({memo : '', transactionDate : '2026-10-10', ...p});

describe('카테고리', () => {
  it('첫 실행 시 기본 카테고리 8개', async () => {
    const list = await getCategories();
    expect(list.map((c) => c.name)).toEqual(['생활비', '식비', '쇼핑', '건강', '여가', '경조사', '수입', '기타']);
    expect(list.every((c) => c.isDefault && c.isVisible)).toBe(true);
  });

  it('기본 카테고리·사용 중 카테고리는 삭제 불가', async () => {
    const [food] = await getCategories();
    await expect(deleteCategory(food.id)).rejects.toThrow('기본 카테고리는 삭제할 수 없습니다.');
    const mine = await createCategory({name : '반려동물'});
    await createTag({categoryId : mine.id, name : '사료'});
    await expect(deleteCategory(mine.id)).rejects.toThrow('사용 중인 카테고리는 삭제할 수 없습니다.');
  });

  it('정렬 변경', async () => {
    const list = await getCategories();
    await reorderCategories([list[1].id, list[0].id]);
    const after = await getCategories();
    expect(after.slice(0, 2).map((c) => c.name)).toEqual(['식비', '생활비']);
  });
});

describe('잔액 반영', () => {
  it('지출·수입·수정·삭제', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 100000});
    const t = await tx({type : 'EXPENSE', amount : 3000, assetId : bank.id, categoryId : cat.id});
    expect((await getAsset(bank.id)).balance).toBe(97000);

    await updateTransaction(t.id, {...t, type : 'INCOME', amount : 5000});
    expect((await getAsset(bank.id)).balance).toBe(105000);

    await deleteTransaction(t.id);
    expect((await getAsset(bank.id)).balance).toBe(100000);
  });

  it('체크카드 사용은 연결 계좌 잔액에서 빠짐, 신용카드는 변화 없음', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 50000});
    const check = await createAsset({name : '체크', type : 'CHECK_CARD', linkedAssetId : bank.id, balance : 999});
    const credit = await createAsset({name : '삼성', type : 'CARD'});
    expect(check.balance).toBeNull();

    await tx({type : 'EXPENSE', amount : 1000, assetId : check.id, categoryId : cat.id});
    await tx({type : 'EXPENSE', amount : 7000, assetId : credit.id, categoryId : cat.id});
    expect((await getAsset(bank.id)).balance).toBe(49000);
    expect((await getAsset(credit.id)).balance).toBeNull();

    // 거래가 있는 체크카드는 연결 계좌 변경 불가
    const bank2 = await createAsset({name : '신한', type : 'BANK', balance : 0});
    await expect(updateAsset(check.id, {name : '체크', type : 'CHECK_CARD', linkedAssetId : bank2.id}))
      .rejects.toThrow('거래 내역이 있는 체크카드는');
  });

  it('이체: 계좌→카드(대금), 계좌→투자', async () => {
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 100000});
    const card = await createAsset({name : '삼성', type : 'CARD'});
    const invest = await createAsset({name : '증권', type : 'INVESTMENT', balance : 0});
    await tx({type : 'TRANSFER', amount : 30000, assetId : bank.id, toAssetId : card.id, categoryId : 1, tagId : 1});
    await tx({type : 'TRANSFER', amount : 20000, assetId : bank.id, toAssetId : invest.id});
    expect((await getAsset(bank.id)).balance).toBe(50000);
    expect((await getAsset(invest.id)).balance).toBe(20000);

    await expect(tx({type : 'TRANSFER', amount : 1, assetId : card.id, toAssetId : bank.id}))
      .rejects.toThrow('이체는 출금 자산과');
  });
});

describe('자산 종류 변경 회귀', () => {
  const setup = async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000});
    return {cat, bank};
  };

  it('거래가 있으면 잔액 규칙이 다른 종류로 바꿀 수 없다', async () => {
    const {cat, bank} = await setup();
    const t = await tx({type : 'EXPENSE', amount : 100, assetId : bank.id, categoryId : cat.id});
    await expect(updateAsset(bank.id, {name : '국민', type : 'INVESTMENT', balance : 900})).rejects.toThrow('거래 내역이 있는 자산은');
    await expect(updateAsset(bank.id, {name : '국민', type : 'CARD'})).rejects.toThrow('거래 내역이 있는 자산은');

    expect(await getAsset(bank.id)).toMatchObject({type : 'BANK', balance : 900});
    await deleteTransaction(t.id);
    expect((await getAsset(bank.id)).balance).toBe(1000);
  });

  it('이체 입금 내역만 있어도 잠긴다', async () => {
    const {bank} = await setup();
    const invest = await createAsset({name : '증권', type : 'INVESTMENT', balance : 0});
    await tx({type : 'TRANSFER', amount : 100, assetId : bank.id, toAssetId : invest.id});
    await expect(updateAsset(invest.id, {name : '증권', type : 'CARD'})).rejects.toThrow('거래 내역이 있는 자산은');
  });

  it('현금↔계좌는 규칙이 같아 거래가 있어도 허용, 잔액도 유지', async () => {
    const {cat, bank} = await setup();
    const t = await tx({type : 'EXPENSE', amount : 100, assetId : bank.id, categoryId : cat.id});
    await updateAsset(bank.id, {name : '지갑', type : 'CASH', balance : 900});
    await deleteTransaction(t.id);
    expect(await getAsset(bank.id)).toMatchObject({type : 'CASH', balance : 1000});
  });

  it('거래가 없으면 어떤 종류로든 변경 가능', async () => {
    const {bank} = await setup();
    expect(await updateAsset(bank.id, {name : '국민', type : 'CARD'})).toMatchObject({type : 'CARD', balance : null});
  });

  it('체크카드가 연결된 계좌는 거래가 없어도 다른 종류로 바꿀 수 없다', async () => {
    const {bank} = await setup();
    await createAsset({name : '체크', type : 'CHECK_CARD', linkedAssetId : bank.id});
    await expect(updateAsset(bank.id, {name : '국민', type : 'CASH', balance : 1000})).rejects.toThrow('체크카드가 연결된');
    await updateAsset(bank.id, {name : '국민은행', type : 'BANK', balance : 1000});
    expect((await getAsset(bank.id)).name).toBe('국민은행');
  });
});

describe('거래 검증 회귀', () => {
  it('달력에 없는 날짜는 저장 거부', async () => {
    const [cat] = await getCategories();
    await expect(tx({type : 'EXPENSE', amount : 1, categoryId : cat.id, transactionDate : '2026-02-31'}))
      .rejects.toThrow('거래 정보가 올바르지');
    expect(await db.transactions.count()).toBe(0);
  });

  it('다른 카테고리의 태그는 거부', async () => {
    const [a, b] = await getCategories();
    const tag = await createTag({categoryId : a.id, name : '마트'});
    await expect(tx({type : 'EXPENSE', amount : 1, categoryId : b.id, tagId : tag.id})).rejects.toThrow('속하지 않은 태그');
    const t = await tx({type : 'EXPENSE', amount : 1, categoryId : a.id, tagId : tag.id});
    await expect(updateTransaction(t.id, {...t, categoryId : b.id})).rejects.toThrow('속하지 않은 태그');
  });

  it('태그가 다른 카테고리로 옮겨진 과거 거래도 메모는 수정 가능', async () => {
    const [a, b] = await getCategories();
    const tag = await createTag({categoryId : a.id, name : '마트'});
    const t = await tx({type : 'EXPENSE', amount : 1, categoryId : a.id, tagId : tag.id});
    await updateTag(tag.id, {categoryId : b.id, name : '마트'});
    expect(await updateTransaction(t.id, {...t, memo : '수정'})).toMatchObject({memo : '수정', categoryId : a.id, tagId : tag.id});
  });
});

describe('검색·통계', () => {
  it('자산 상세: 거래 후 잔액, 방향 필터, 합계', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 10000});
    const check = await createAsset({name : '체크', type : 'CHECK_CARD', linkedAssetId : bank.id});
    await tx({type : 'INCOME', amount : 5000, assetId : bank.id, categoryId : cat.id, transactionDate : '2026-10-01'});
    await tx({type : 'EXPENSE', amount : 2000, assetId : check.id, categoryId : cat.id, transactionDate : '2026-10-02'});
    // 현재 잔액 = 10000 + 5000 - 2000
    const res = await searchTransactions({assetId : String(bank.id)});
    expect(res.items.map((t) => t.balanceAfter)).toEqual([13000, 15000]);
    expect(res.summary).toMatchObject({income : 5000, expense : 2000});

    const outOnly = await searchTransactions({assetId : bank.id, direction : 'OUT'});
    expect(outOnly.items).toHaveLength(1);
  });

  it('페이지, 키워드, 일별 합계, 추천', async () => {
    const [living, food] = await getCategories();
    const cafe = await createTag({categoryId : food.id, name : '카페'});
    for (let i = 1; i <= 35; i++) {
      await tx({type : 'EXPENSE', amount : 100, categoryId : food.id, tagId : cafe.id, memo : '스타벅스',
        transactionDate : `2026-10-${String((i % 28) + 1).padStart(2, '0')}`});
    }
    await tx({type : 'EXPENSE', amount : 900, categoryId : living.id, memo : '관리비'});

    const p0 = await searchTransactions({from : '2026-10-01', to : '2026-10-31', page : 0, size : 30});
    expect(p0.totalCount).toBe(36);
    expect(p0.hasNext).toBe(true);
    expect(p0.items[0].tagName === '카페' || p0.items[0].tagName === null).toBe(true);
    const p1 = await searchTransactions({from : '2026-10-01', to : '2026-10-31', page : 1, size : 30});
    expect(p1.items).toHaveLength(6);

    expect((await searchTransactions({keyword : '스타'})).totalCount).toBe(35);
    const daily = await getDailySums({from : '2026-10-01', to : '2026-10-31'});
    expect(daily.reduce((s, d) => s + d.expense, 0)).toBe(4400);

    const sugg = await getSuggestions('스타');
    expect(sugg.matchedCount).toBe(35);
    expect(sugg.categories[0].id).toBe(food.id);
    expect(sugg.tags[0].id).toBe(cafe.id);

    const cat = await getCategoryStats('2026-10');
    expect(cat.items[0]).toMatchObject({categoryName : '식비', totalAmount : 3500});
    const tags = await getTagStats('2026-10', 'EXPENSE');
    expect(tags.tags[0]).toMatchObject({tagName : '카페', categoryName : '식비'});
    const monthly = await getMonthlyStats('2026-05', '2026-10');
    expect(monthly.items).toHaveLength(6);
    expect(monthly.items.at(-1)).toMatchObject({month : '2026-10', expense : 4400});
  });

  it('자산 월 사용액: 체크카드는 연결 계좌에도 합산', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 0});
    const check = await createAsset({name : '체크', type : 'CHECK_CARD', linkedAssetId : bank.id});
    await tx({type : 'EXPENSE', amount : 1500, assetId : check.id, categoryId : cat.id});
    const usage = await getAssetUsage('2026-10');
    expect(usage.find((u) => u.assetId === bank.id).expense).toBe(1500);
    expect(usage.find((u) => u.assetId === check.id).expense).toBe(1500);
  });
});

describe('저축·투자 집계', () => {
  it('투자 자산 입금은 저축, 출금은 해지·인출, 카드대금·자산 이동은 제외', async () => {
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000000});
    const bank2 = await createAsset({name : '비상금', type : 'BANK', balance : 0});
    const card = await createAsset({name : '삼성', type : 'CARD'});
    const saving = await createAsset({name : '적금', type : 'INVESTMENT', balance : 0});
    const pension = await createAsset({name : '연금', type : 'INVESTMENT', balance : 0});
    const transfer = (from, to, amount) => tx({type : 'TRANSFER', amount, assetId : from.id, toAssetId : to.id});
    await transfer(bank, saving, 300000);
    await transfer(bank, pension, 200000);
    await transfer(saving, bank, 50000);
    await transfer(saving, pension, 10000); // 투자 → 투자는 자산 이동
    await transfer(bank, card, 70000);
    await transfer(bank, bank2, 40000);

    const {items : [october]} = await getMonthlyStats('2026-10', '2026-10');
    expect(october).toMatchObject({saving : 500000, withdrawal : 50000, netSaving : 450000, income : 0, expense : 0});
  });

  it('투자 탭: 투자 자산이 낀 이체만 포함, 카드대금·계좌 간 이동은 제외', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000000});
    const bank2 = await createAsset({name : '비상금', type : 'BANK', balance : 0});
    const card = await createAsset({name : '삼성', type : 'CARD'});
    const saving = await createAsset({name : '적금', type : 'INVESTMENT', balance : 0});
    await tx({type : 'TRANSFER', amount : 300000, assetId : bank.id, toAssetId : saving.id, memo : '적금'});
    await tx({type : 'TRANSFER', amount : 50000, assetId : saving.id, toAssetId : bank.id, memo : '해지'});
    await tx({type : 'TRANSFER', amount : 70000, assetId : bank.id, toAssetId : card.id});
    await tx({type : 'TRANSFER', amount : 40000, assetId : bank.id, toAssetId : bank2.id});
    await tx({type : 'INCOME', amount : 1200, assetId : saving.id, categoryId : cat.id, memo : '이자'});
    await tx({type : 'EXPENSE', amount : 900, assetId : bank.id, categoryId : cat.id});

    const res = await searchTransactions({assetType : 'INVESTMENT'});
    expect(res.items.map((t) => t.memo).sort()).toEqual(['이자', '적금', '해지']);
    expect((await searchTransactions({assetType : 'BANK', type : 'TRANSFER'})).totalCount).toBe(4);
    expect((await searchTransactions({assetType : 'CARD'})).totalCount).toBe(0);
  });
});

describe('연간 통계', () => {
  it('월별 합계, 연 합계, 카테고리 × 월', async () => {
    const [living, food] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 0});
    const saving = await createAsset({name : '적금', type : 'INVESTMENT', balance : 0});
    await tx({type : 'EXPENSE', amount : 1000, categoryId : living.id, transactionDate : '2026-01-05'});
    await tx({type : 'EXPENSE', amount : 3000, categoryId : food.id, transactionDate : '2026-03-05'});
    await tx({type : 'EXPENSE', amount : 500, categoryId : food.id, transactionDate : '2026-03-20'});
    await tx({type : 'EXPENSE', amount : 9999, categoryId : food.id, transactionDate : '2025-12-31'}); // 다른 해
    await tx({type : 'INCOME', amount : 10000, categoryId : living.id, transactionDate : '2026-03-01'});
    await tx({type : 'TRANSFER', amount : 2000, assetId : bank.id, toAssetId : saving.id, transactionDate : '2026-03-02'});

    const y = await getYearStats(2026);
    expect(y.months).toHaveLength(12);
    expect(y.months[2]).toMatchObject({month : '2026-03', income : 10000, expense : 3500, netSaving : 2000});
    expect(y.totals).toMatchObject({income : 10000, expense : 4500, saving : 2000, netSaving : 2000});
    expect(y.categories.map((c) => [c.categoryName, c.totalAmount])).toEqual([['식비', 3500], ['생활비', 1000]]);
    expect(y.categories[0].months[2]).toBe(3500);

    const income = await getYearStats('2026', 'INCOME');
    expect(income.categories).toHaveLength(1);
    await expect(getYearStats('26')).rejects.toThrow();
  });
});

describe('DB v1 → v2 업그레이드', () => {
  it('기존 데이터 유지, 색 없는 카테고리에 색, 자동 거래 표 추가', async () => {
    db.close();
    await Dexie.delete('budget');
    const v1 = new Dexie('budget');
    v1.version(1).stores({
      categories : '++id, sortOrder', assets : '++id, sortOrder, type, linkedAssetId', tags : '++id, categoryId',
      transactions : '++id, transactionDate, type, assetId, toAssetId, categoryId, tagId', meta : 'key',
    });
    await v1.open();
    await v1.table('categories').bulkAdd([
      {name : '생활비', color : '#4A90D9', sortOrder : 0},
      {name : '자동차', icon : '🚗', color : '', sortOrder : 1},
    ]);
    await v1.table('transactions').add({type : 'EXPENSE', amount : 1, transactionDate : '2026-11-01', categoryId : 2});
    v1.close();

    await db.open();
    const categories = await db.categories.toArray();
    expect(categories.map((c) => c.color)).toEqual(['#4A90D9', '#5C6BC0']);
    expect(await db.transactions.count()).toBe(1);
    expect(await db.recurrings.count()).toBe(0);
  });
});

describe('매월 자동 거래', () => {
  const setup = async () => {
    const [living] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000000});
    const saving = await createAsset({name : '적금', type : 'INVESTMENT', balance : 0});
    return {living, bank, saving};
  };

  it('밀린 달부터 이번 달까지 한 번에 만들고, 다시 실행해도 중복되지 않음', async () => {
    const {living, bank} = await setup();
    await createRecurring({name : '보험료', type : 'EXPENSE', amount : 50000, dayOfMonth : 31, startMonth : '2026-11', shiftWeekend : false,
      categoryId : living.id, assetId : bank.id,
      amountChanges : [{fromMonth : '2027-01', amount : 55000}]});

    expect(await applyRecurrings('2027-02-28')).toBe(4);
    expect(await applyRecurrings('2027-02-28')).toBe(0);
    const list = (await searchTransactions({keyword : '보험료'})).items;
    expect(list.map((t) => [t.transactionDate, t.amount])).toEqual([
      ['2027-02-28', 55000], ['2027-01-31', 55000], ['2026-12-31', 50000], ['2026-11-30', 50000],
    ]);
    expect(list.every((t) => t.recurringId != null)).toBe(true);
    expect((await getAsset(bank.id)).balance).toBe(1000000 - 210000);
    expect((await getRecurrings())[0].lastAppliedMonth).toBe('2027-02');
  });

  it('동시에 불려도 한 번만 만듦', async () => {
    const {living, bank} = await setup();
    await createRecurring({name : '통신비', type : 'EXPENSE', amount : 30000, dayOfMonth : 10, startMonth : '2026-12',
      categoryId : living.id, assetId : bank.id});
    const [a, b] = await Promise.all([applyRecurrings('2026-12-31'), applyRecurrings('2026-12-31')]);
    expect(a + b === 1 || a === b).toBe(true);
    expect((await searchTransactions({keyword : '통신비'})).totalCount).toBe(1);
  });

  it('적금 자동이체(이체), 수정은 다음 달부터, 중지 후 재개는 중지 기간 건너뜀', async () => {
    const {bank, saving} = await setup();
    const r = await createRecurring({name : '적금', type : 'TRANSFER', amount : 100000, dayOfMonth : 1,
      startMonth : '2026-12', assetId : bank.id, toAssetId : saving.id});
    await applyRecurrings('2026-12-31');
    expect((await getAsset(saving.id)).balance).toBe(100000);

    await updateRecurring(r.id, {...r, amount : 200000});
    await applyRecurrings('2027-01-31');
    expect((await getAsset(saving.id)).balance).toBe(300000);

    await toggleRecurring(r.id, '2027-01'); // 중지
    expect(await applyRecurrings('2027-03-31')).toBe(0);
    await toggleRecurring(r.id, '2027-04'); // 재개 → 4월부터
    expect(await applyRecurrings('2027-04-30')).toBe(1);
    const dates = (await searchTransactions({keyword : '적금'})).items.map((t) => t.transactionDate);
    expect(dates).toEqual(['2027-04-01', '2027-01-01', '2026-12-01']);
  });

  it('잘못된 값 거부, 삭제해도 만든 거래는 남음', async () => {
    const {living, bank} = await setup();
    const ok = {name : '구독', type : 'EXPENSE', amount : 9900, dayOfMonth : 15, startMonth : '2026-12',
      categoryId : living.id, assetId : bank.id};
    await expect(createRecurring({...ok, dayOfMonth : 32})).rejects.toThrow();
    await expect(createRecurring({...ok, endMonth : '2026-11'})).rejects.toThrow();
    await expect(createRecurring({...ok, categoryId : ''})).rejects.toThrow('카테고리를 찾을 수 없습니다.');
    await expect(createRecurring({...ok, type : 'TRANSFER', toAssetId : bank.id})).rejects.toThrow();
    await expect(createRecurring({...ok, amountChanges : [{fromMonth : '2027-01', amount : 0}]})).rejects.toThrow();

    const r = await createRecurring(ok);
    await applyRecurrings('2026-12-31');
    await deleteRecurring(r.id);
    expect((await searchTransactions({keyword : '구독'})).totalCount).toBe(1);
  });

  it('거래일 전에는 예정으로만 보이고 거래일에 차감', async () => {
    const {living, bank} = await setup();
    const base = {type : 'EXPENSE', startMonth : '2027-01', categoryId : living.id, assetId : bank.id};
    await createRecurring({...base, name : '건강보험', amount : 100000, dayOfMonth : 5});
    await createRecurring({...base, name : '암보험', amount : 50000, dayOfMonth : 25});

    expect(await applyRecurrings('2027-01-04')).toBe(0);
    expect((await getAsset(bank.id)).balance).toBe(1000000);
    expect((await getScheduled('2027-01', '2027-01-04')).map((t) => [t.name, t.date])).toEqual([['건강보험', '2027-01-05'], ['암보험', '2027-01-25']]);
    expect(await getScheduledBalanceChanges('2027-01-04')).toEqual({[bank.id] : -150000});

    // 며칠 늦게 열어도 원래 거래일로 기록
    expect(await applyRecurrings('2027-01-08')).toBe(1);
    expect((await searchTransactions({keyword : '건강보험'})).items[0].transactionDate).toBe('2027-01-05');
    expect((await getAsset(bank.id)).balance).toBe(900000);
    expect(await getScheduledBalanceChanges('2027-01-08')).toEqual({[bank.id] : -50000});
    // 다음 달을 미리 보기
    expect(await getScheduled('2027-02', '2027-01-08')).toHaveLength(2);
  });

  it('지금 기록: 오늘 날짜로 한 번만 만들고 거래일에 다시 만들지 않음', async () => {
    const {living, bank} = await setup();
    const r = await createRecurring({name : '암보험', type : 'EXPENSE', amount : 50000, dayOfMonth : 25, startMonth : '2027-01',
      categoryId : living.id, assetId : bank.id});
    expect((await recordScheduledNow(r.id, '2027-01-20')).transactionDate).toBe('2027-01-20');
    expect(await recordScheduledNow(r.id, '2027-01-20')).toBeNull();
    expect(await applyRecurrings('2027-01-31')).toBe(0);
    expect(await getScheduled('2027-01', '2027-01-20')).toEqual([]);
    expect((await getAsset(bank.id)).balance).toBe(950000);
  });

  it('말일이 주말이라 다음 달로 밀려도 두 달 모두 한 번씩 만듦', async () => {
    const {living, bank} = await setup();
    await createRecurring({name : '관리비', type : 'EXPENSE', amount : 1000, dayOfMonth : 31, startMonth : '2027-01',
      categoryId : living.id, assetId : bank.id}); // 1/31(일) → 2/1, 2/28(일) → 3/1
    expect(await applyRecurrings('2027-01-31')).toBe(0);
    expect(await applyRecurrings('2027-02-01')).toBe(1);
    expect(await applyRecurrings('2027-03-01')).toBe(1);
    expect((await searchTransactions({keyword : '관리비'})).items.map((t) => t.transactionDate)).toEqual(['2027-03-01', '2027-02-01']);
  });

  it('자산이 지워져 만들 수 없으면 멈추고 사유 기록', async () => {
    const {living, bank} = await setup();
    await createRecurring({name : '관리비', type : 'EXPENSE', amount : 1000, dayOfMonth : 1, startMonth : '2026-12',
      categoryId : living.id, assetId : bank.id});
    await db.assets.delete(bank.id);
    expect(await applyRecurrings('2026-12-31')).toBe(0);
    const [r] = await getRecurrings();
    expect(r.lastError).toBe('자산을 찾을 수 없습니다.');
    expect(r.lastAppliedMonth).toBeNull();
  });
});

describe('부동산·대출', () => {
  const setup = async () => {
    const [living] = await getCategories();
    const bank = await createAsset({name : '통장', type : 'BANK', balance : 5000000});
    const r = await createRecurring({name : '대출', type : 'EXPENSE', amount : 1000000, dayOfMonth : 14, startMonth : '2027-01',
      categoryId : living.id, assetId : bank.id});
    const loan = {name : '주담대', principal : 120000000, balance : 100000000, rate : 3.6, method : 'EQUAL_PAYMENT', maturity : '2036-12', recurringId : r.id};
    const estate = await createEstate({name : '우리집', value : 300000000, loans : [loan]}, '2026-12-26');
    return {bank, estate, loan};
  };

  it('자동 거래가 기록되면 원금만큼 줄고, 자산 합계는 그대로', async () => {
    const {bank, estate} = await setup();
    expect((await getEstates('2026-12-26'))[0]).toMatchObject({debt : 100000000, equity : 200000000});
    expect((await getEstates('2026-12-26'))[0].loans[0].plan.rows[0]).toMatchObject({month : '2027-01', interest : 300000, principal : 700000});
    await applyRecurrings('2027-01-14');
    const [e] = await getEstates('2027-01-14');
    expect(e.debt).toBe(99300000);
    expect(e.loans[0].plan.rows[0].month).toBe('2027-02');
    expect((await getAsset(bank.id)).balance).toBe(4000000);
    expect((await getDashboard('2027-01', '2027-01-14')).current.assets).toBe(4000000);

    // 이름만 고치면 기준 유지, 은행 잔액을 새로 넣으면 그때부터
    const form = {name : '집', value : e.value, loans : e.loans.map((l) => ({...l, balance : l.currentBalance}))};
    await updateEstate(estate.id, form, '2027-01-20');
    expect((await db.estates.get(estate.id)).loans[0]).toMatchObject({balance : 100000000, baseDate : '2026-12-26'});
    form.loans[0].balance = 99250000;
    await updateEstate(estate.id, form, '2027-01-20');
    expect((await getEstates('2027-01-20'))[0].debt).toBe(99250000);
    await applyRecurrings('2027-02-15');
    expect((await getEstates('2027-02-15'))[0].debt).toBe(99250000 - (1000000 - 297750));
  });

  it('구매 금액: 내 몫 = 처음 낸 돈 + 갚은 원금 + 시세 변동, 비워 둘 수 있고 백업에 포함', async () => {
    const {estate, loan} = await setup();
    expect((await getEstates('2026-12-26'))[0]).toMatchObject({purchasePrice : null, ownMoney : null, gain : null});
    await updateEstate(estate.id, {name : '집', value : 300000000, purchasePrice : 250000000, loans : [loan]}, '2026-12-26');
    const [e] = await getEstates('2026-12-26');
    expect(e).toMatchObject({ownMoney : 130000000, repaid : 20000000, gain : 50000000, equity : 200000000});
    expect(e.ownMoney + e.repaid + e.gain).toBe(e.equity);
    await expect(createEstate({name : '집', value : 1000, purchasePrice : -1, loans : []})).rejects.toThrow('부동산·대출 정보');

    // 구매 금액 칸이 없던 행도 열리고 복원됨
    const backup = await buildBackup();
    delete backup.data.estates[0].purchasePrice;
    await restoreBackup(backup);
    expect((await getEstates('2026-12-26'))[0]).toMatchObject({purchasePrice : null, equity : 200000000});
  });

  it('잘못된 값 거부, 백업·복원, 부동산이 없는 예전 백업도 복원', async () => {
    const {loan} = await setup();
    const make = (changes) => createEstate({name : '집', value : 1000, loans : [{...loan, recurringId : null, ...changes}]}, '2026-12-26');
    await expect(make({balance : 130000000})).rejects.toThrow('부동산·대출 정보');
    await expect(make({rate : ''})).rejects.toThrow();
    await expect(make({maturity : ''})).rejects.toThrow();
    await expect(createEstate({name : '집', value : 1000, loans : [loan, loan]})).rejects.toThrow('하나에만');

    const backup = await buildBackup();
    await db.estates.clear();
    expect(inspectBackup(JSON.stringify(backup)).counts.estates).toBe(1);
    await restoreBackup(backup);
    expect((await getEstates('2026-12-26'))[0].debt).toBe(100000000);
    delete backup.data.estates;
    await restoreBackup(backup);
    expect(await getEstates()).toEqual([]);
  });
});

describe('PC 대시보드', () => {
  it('이번 달은 지난달 같은 날까지와 비교, 평균은 기록이 있는 달만, 월말 자산은 거꾸로 계산', async () => {
    const [living, food] = await getCategories();
    const bank = await createAsset({name : '통장', type : 'BANK', balance : 1000000});
    const saving = await createAsset({name : '적금', type : 'INVESTMENT', balance : 0});
    const add = (type, amount, transactionDate, extra = {}) =>
      tx({type, amount, memo : '', categoryId : food.id, assetId : bank.id, transactionDate, ...extra});
    await add('EXPENSE', 10000, '2026-11-05');
    await add('EXPENSE', 40000, '2026-11-28');
    await add('EXPENSE', 70000, '2026-12-03');
    await add('EXPENSE', 5000, '2026-12-04', {categoryId : living.id});
    await tx({type : 'TRANSFER', amount : 100000, transactionDate : '2026-12-05', assetId : bank.id, toAssetId : saving.id});

    const d = await getDashboard('2026-12', '2026-12-10');
    expect(d.current).toEqual({income : 0, expense : 75000, netSaving : 100000, assets : 875000});
    expect(d.previous).toMatchObject({expense : 10000, assets : 950000});
    expect(d.comparedToDay).toBe(10);
    expect(d.averageMonths).toBe(1);
    expect(d.categories.map((c) => [c.name, c.totalAmount, c.average])).toEqual([[food.name, 70000, 50000], [living.name, 5000, 0]]);
    expect(d.cumulative[9]).toEqual({day : 10, current : 75000, previous : 10000});
    expect(d.cumulative[10].current).toBeNull();
    expect(d.months).toHaveLength(6);
    // 지난 달을 보면 전체 달끼리 비교, 그 전 기록이 없으면 비교 없음
    expect(await getDashboard('2026-11', '2026-12-10')).toMatchObject({previous : null, comparedToDay : null, averageMonths : 0});
  });
});

describe('거래 표 정렬', () => {
  it('전체 결과를 정렬한 뒤 페이지로 나누고, 빈 값은 맨 뒤, 같은 값은 최근 먼저', async () => {
    const [living, food] = await getCategories();
    const add = (amount, transactionDate, memo, categoryId) => tx({type : 'EXPENSE', amount, memo, categoryId, transactionDate});
    await add(3000, '2026-12-01', '커피', food.id);
    await add(90000, '2026-12-02', '', living.id);
    await add(3000, '2026-12-03', '간식', food.id);
    const list = async (key, desc, extra = {}) =>
      (await searchTransactions({sort : {key, desc}, ...extra})).items.map((t) => t.transactionDate.slice(8));
    expect(await list('amount', true)).toEqual(['02', '03', '01']);
    expect(await list('amount', true, {page : 1, size : 1})).toEqual(['03']);
    expect(await list('memo', false)).toEqual(['03', '01', '02']);
    expect(await list('memo', true)).toEqual(['01', '03', '02']);
    expect(await list('category', false)).toEqual(['02', '03', '01']);
    expect(await list('date', false)).toEqual(['01', '02', '03']);
  });
});

describe('자주 쓰는 거래', () => {
  it('같은 조합을 2번 이상, 최근 90일, 횟수 순, 금액이 모두 다르면 최근 값, 자동 거래 제외', async () => {
    const [living, food] = await getCategories();
    const card = await createAsset({name : '삼성', type : 'CARD'});
    const today = new Date(2026, 11, 5);
    const add = (memo, amount, date, extra = {}) =>
      tx({type : 'EXPENSE', amount, memo, categoryId : food.id, assetId : card.id, transactionDate : date, ...extra});
    await add('스타벅스', 4500, '2026-11-20');
    await add('스타벅스', 4800, '2026-12-01');
    await add('스타벅스', 5000, '2026-11-25');
    await add('점심', 9000, '2026-12-02');
    await add('점심', 9500, '2026-12-03');
    await add('점심', 8000, '2026-12-03', {categoryId : living.id}); // 다른 조합
    await add('편의점', 3000, '2026-12-04'); // 1번뿐
    await add('주유', 50000, '2026-08-01'); // 90일 이전
    await add('주유', 50000, '2026-08-15');
    await add('보험', 50000, '2026-11-01', {recurringId : 1});
    await add('보험', 50000, '2026-12-01', {recurringId : 1});

    const list = await getFrequentTransactions(8, today);
    expect(list.map((f) => [f.memo, f.count, f.amount])).toEqual([['스타벅스', 3, 4800], ['점심', 2, 9500]]);
    expect(list[0]).toMatchObject({type : 'EXPENSE', categoryId : food.id, assetId : card.id, tagId : null});
  });

  it('내용 없이 태그만 적은 거래도 포함, 자산이 달라도 묶고 최근 자산·가장 잦은 금액 사용', async () => {
    const [, food] = await getCategories();
    const card = await createAsset({name : '삼성', type : 'CARD'});
    const bank = await createAsset({name : '생활통장', type : 'BANK', balance : 100000});
    const coffee = await createTag({categoryId : food.id, name : '커피'});
    const today = new Date(2026, 11, 26);
    const add = (amount, assetId, date) =>
      tx({type : 'EXPENSE', amount, memo : '', categoryId : food.id, tagId : coffee.id, assetId, transactionDate : date});
    await add(2000, card.id, '2026-11-20');
    await add(5000, card.id, '2026-11-21');
    await add(2000, bank.id, '2026-12-01');
    await add(3000, bank.id, '2026-12-14');

    const list = await getFrequentTransactions(8, today);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({memo : '', tagId : coffee.id, count : 4, amount : 2000, assetId : bank.id});
    // 자산 상세: 그 자산으로 쓴 것만 셈
    expect((await getFrequentTransactions(8, today, {assetId : card.id}))[0]).toMatchObject({count : 2, amount : 5000, assetId : card.id});
  });
});

describe('태그', () => {
  it('삭제 시 거래의 태그는 비워짐, 페이지 조회', async () => {
    const [cat] = await getCategories();
    const tag = await createTag({categoryId : String(cat.id), name : '마트'});
    const t = await tx({type : 'EXPENSE', amount : 1, categoryId : cat.id, tagId : tag.id});
    await deleteTag(tag.id);
    expect((await db.transactions.get(t.id)).tagId).toBeNull();
    expect(await getTags()).toHaveLength(0);
    expect((await getTagPage({})).totalCount).toBe(0);
  });
});

describe('백업', () => {
  it('내보내기 → 초기화 → 복원', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000});
    await tx({type : 'EXPENSE', amount : 100, assetId : bank.id, categoryId : cat.id});
    const backup = JSON.parse(JSON.stringify(await buildBackup()));

    expect(inspectBackup(backup).counts).toEqual({categories : 8, assets : 1, tags : 0, transactions : 1, recurrings : 0, estates : 0});
    expect(() => inspectBackup('{"app":"x"}')).toThrow('백업 파일 형식');

    await db.delete();
    await db.open();
    await restoreBackup(backup);
    expect((await getAsset(bank.id)).balance).toBe(900);
    expect((await searchTransactions({})).totalCount).toBe(1);
  });

  it('자동 거래 포함 복원, 자동 거래가 없는 예전 백업도 복원, 색 없는 카테고리는 색 채움', async () => {
    const [cat] = await getCategories();
    const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000});
    await createRecurring({name : '보험', type : 'EXPENSE', amount : 100, dayOfMonth : 1, startMonth : '2026-10',
      categoryId : cat.id, assetId : bank.id});
    await applyRecurrings('2026-10-31');
    const backup = JSON.parse(JSON.stringify(await buildBackup()));
    expect(inspectBackup(backup).counts.recurrings).toBe(1);

    await db.delete();
    await db.open();
    await restoreBackup(backup);
    expect((await getRecurrings())[0]).toMatchObject({name : '보험', lastAppliedMonth : '2026-10'});
    expect(await applyRecurrings('2026-10-31')).toBe(0); // 복원한 기기에서 같은 달을 다시 만들지 않음

    const old = JSON.parse(JSON.stringify(backup));
    delete old.data.recurrings;
    old.data.categories.push({...old.data.categories[0], id : 99, name : '자동차', color : '', isDefault : false});
    await restoreBackup(old);
    expect(await getRecurrings()).toEqual([]);
    expect((await getCategories()).find((c) => c.name === '자동차').color).toBe('#5C6BC0');
  });

  it('새 카테고리는 색을 비워 두면 자동 지정', async () => {
    const {createCategory : create} = await import('../api/categoryApi.js');
    expect((await create({name : '자동차', icon : '🚗', color : ''})).color).toBe('#5C6BC0');
    expect((await create({name : '반려동물'})).color).toBe('#FFA726');
    expect((await create({name : '취미', color : '#123456'})).color).toBe('#123456');
  });

  describe('행 검증 회귀', () => {
    const validBackup = async () => {
      const [cat] = await getCategories();
      const bank = await createAsset({name : '국민', type : 'BANK', balance : 1000});
      const cash = await createAsset({name : '현금', type : 'CASH'});
      const tag = await createTag({categoryId : cat.id, name : '마트'});
      await tx({type : 'EXPENSE', amount : 100, assetId : bank.id, categoryId : cat.id, tagId : tag.id});
      await tx({type : 'INCOME', amount : 100, categoryId : cat.id}); // 자산 없는 거래
      await tx({type : 'TRANSFER', amount : 100, assetId : bank.id, toAssetId : cash.id});
      return JSON.parse(JSON.stringify(await buildBackup()));
    };

    it('앱이 만든 백업은 모든 종류의 행이 통과한다', async () => {
      const backup = await validBackup();
      expect(inspectBackup(backup).counts).toEqual({categories : 8, assets : 2, tags : 1, transactions : 3, recurrings : 0, estates : 0});
    });

    it.each([
      ['금액 누락', (d) => delete d.transactions[0].amount],
      ['문자열 금액', (d) => { d.transactions[0].amount = '100'; }],
      ['없는 날짜', (d) => { d.transactions[0].transactionDate = '2026-02-31'; }],
      ['알 수 없는 거래 종류', (d) => { d.transactions[0].type = 'REFUND'; }],
      ['카테고리 없는 지출', (d) => { d.transactions[0].categoryId = null; }],
      ['입금 자산 없는 이체', (d) => { d.transactions[2].toAssetId = null; }],
      ['정렬값 없는 카테고리', (d) => delete d.categories[0].sortOrder],
      ['알 수 없는 자산 종류', (d) => { d.assets[0].type = 'CRYPTO'; }],
      ['숫자가 아닌 잔액', (d) => { d.assets[0].balance = '1000'; }],
      ['카테고리 없는 태그', (d) => delete d.tags[0].categoryId],
    ])('%s: 거부하고 현재 데이터 유지', async (_, corrupt) => {
      const backup = await validBackup();
      corrupt(backup.data);
      await expect(restoreBackup(backup)).rejects.toThrow('백업 파일 형식');
      expect(await db.transactions.count()).toBe(3);
    });
  });
});
