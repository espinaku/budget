import {db, now} from '../db/db.js';
import {fail, toId} from '../db/errors.js';
import {
  balancesAfter, buildMatcher, compareTransactions, dailySums, effectsOf, isCardType, isValidAmount, normalizeCondition,
  summarize, TRANSACTION_TYPES,
} from '../db/transactionRules.js';
import {isRealDate} from '../utils/month.js';

// 백엔드 TransactionService 이식. 함수 이름·인자·반환 형태는 V1 API와 동일하게 유지해서 화면 코드는 그대로 쓴다.

const MEMO_MAX_LENGTH = 100;

// ---------- 조회 ----------

const withTag = (t, tagMap, balanceAfter = null) => {
  const tag = t.tagId != null ? tagMap.get(t.tagId) : null;
  return {
    ...t,
    tagName : tag?.name ?? null,
    tagColor : tag?.color ?? null,
    balanceAfter,
  };
};

const loadTagMap = async () => new Map((await db.tags.toArray()).map((t) => [t.id, t]));

const validatePeriod = (c) => {
  if (c.from && c.to && c.from > c.to) fail('STATS_PERIOD_INVALID');
};

// 표 정렬. sort : {key, desc}. 값이 없는 거래는 방향과 상관없이 맨 뒤, 값이 같으면 최근 거래 먼저
const TYPE_ORDER = {EXPENSE : '지출', INCOME : '수입', TRANSFER : '이체'};
const sortTransactions = (list, sort, {assets, categories, tagMap}) => {
  const nameOf = (rows) => {
    const names = new Map(rows.map((r) => [r.id, r.name]));
    return (id) => names.get(id);
  };
  const [assetName, categoryName] = [nameOf(assets), nameOf(categories)];
  const valueOf = {
    date : (t) => t.transactionDate,
    type : (t) => TYPE_ORDER[t.type],
    category : (t) => categoryName(t.categoryId),
    tag : (t) => tagMap.get(t.tagId)?.name,
    memo : (t) => t.memo,
    asset : (t) => assetName(t.assetId),
    amount : (t) => t.amount,
  }[sort.key];
  if (!valueOf) return list;
  const sign = sort.desc ? -1 : 1;
  return list.map((t) => [valueOf(t), t]).sort(([a, x], [b, y]) => {
    const [noA, noB] = [a == null || a === '', b == null || b === ''];
    if (noA !== noB) return noA ? 1 : -1;
    const diff = noA ? 0 : typeof a === 'number' ? a - b : a.localeCompare(b, 'ko');
    return sign * diff || compareTransactions(x, y);
  }).map(([, t]) => t);
};

// 기간·종류·자산·카테고리·태그·메모 필터 검색 (거래 화면, 자산 상세 공용). sort를 주면 전체 결과를 정렬한 뒤 페이지로 나눔
export const searchTransactions = async (params) => {
  const c = normalizeCondition(params);
  validatePeriod(c);

  const [all, assets, tagMap] = await Promise.all([db.transactions.toArray(), db.assets.toArray(), loadTagMap()]);
  let matched = all.filter(buildMatcher(c, assets)).sort(compareTransactions);
  if (params.sort) matched = sortTransactions(matched, params.sort, {assets, categories : await db.categories.toArray(), tagMap});

  const start = c.page * c.size;
  const pageItems = matched.slice(start, start + c.size);
  const balances = c.assetId != null
    ? balancesAfter(assets.find((a) => a.id === c.assetId), assets, all)
    : new Map();

  return {
    items : pageItems.map((t) => withTag(t, tagMap, balances.get(t.id) ?? null)),
    page : c.page,
    size : c.size,
    hasNext : start + c.size < matched.length,
    totalCount : matched.length,
    summary : summarize(matched, c.assetId),
  };
};

// 검색과 같은 조건의 일별 수입/지출 합계 (거래 화면 달력용)
export const getDailySums = async (params) => {
  const c = normalizeCondition(params);
  validatePeriod(c);
  const [all, assets] = await Promise.all([db.transactions.toArray(), db.assets.toArray()]);
  return dailySums(all.filter(buildMatcher(c, assets)));
};

export const getTransaction = async (id) => {
  const t = await db.transactions.get(Number(id));
  if (!t) fail('TRANSACTION_NOT_FOUND');
  return withTag(t, await loadTagMap());
};

// ---------- 저장 / 수정 / 삭제 ----------

// 화면 검증을 거치지 않은 호출도 잔액·통계를 망가뜨리지 않도록 다시 확인 (백업 파일은 backupApi에서 검사)
const validateRequest = (r) => {
  if (!TRANSACTION_TYPES.includes(r.type)
    || !isRealDate(r.transactionDate)
    || !isValidAmount(Number(r.amount))
    || (r.memo != null && String(r.memo).length > MEMO_MAX_LENGTH)) {
    fail('TRANSACTION_INVALID');
  }
};

// 요청 값 검증 후 저장할 행(필드)을 만든다. before: 수정 전 거래
const buildRow = async (request, before = null) => {
  validateRequest(request);
  const type = request.type;
  const transfer = type === 'TRANSFER';
  const assetId = toId(request.assetId);
  const toAssetId = transfer ? toId(request.toAssetId) : null;
  const categoryId = transfer ? null : toId(request.categoryId);
  const tagId = transfer ? null : toId(request.tagId);

  // 이체는 카테고리 없음, 그 외는 카테고리 필수
  if (!transfer && (categoryId == null || !(await db.categories.get(categoryId)))) fail('CATEGORY_NOT_FOUND');
  if (tagId != null) {
    const tag = await db.tags.get(tagId);
    if (!tag) fail('TAG_NOT_FOUND');
    // 태그를 다른 카테고리로 옮기면 과거 거래의 조합이 어긋날 수 있으므로, 조합을 바꾸지 않는 수정은 허용
    const unchanged = before?.tagId === tagId && before?.categoryId === categoryId;
    if (tag.categoryId !== categoryId && !unchanged) fail('TAG_CATEGORY_MISMATCH');
  }

  if (transfer) {
    if (assetId == null || toAssetId == null || assetId === toAssetId) fail('TRANSFER_INVALID');
    const [from, to] = await Promise.all([db.assets.get(assetId), db.assets.get(toAssetId)]);
    if (!from || !to) fail('ASSET_NOT_FOUND');
    // 카드류는 출금 자산이 될 수 없고, 체크카드는 대금이 없으니 입금 자산도 될 수 없다
    if (isCardType(from.type) || to.type === 'CHECK_CARD') fail('TRANSFER_INVALID');
  } else if (assetId != null && !(await db.assets.get(assetId))) {
    fail('ASSET_NOT_FOUND');
  }

  return {
    type,
    amount : Number(request.amount),
    memo : request.memo ?? '',
    transactionDate : request.transactionDate,
    categoryId,
    assetId,
    toAssetId,
    tagId,
  };
};

// 잔액 반영. sign: 1 = 반영, -1 = 되돌림 (AssetRepository.adjustBalance)
const applyEffects = async (effectList, sign) => {
  for (const e of effectList) {
    if (e.assetId == null || e.delta === 0) continue;
    const asset = await db.assets.get(e.assetId);
    if (!asset || !e.types.includes(asset.type)) continue;
    await db.assets.update(asset.id, {balance : (asset.balance ?? 0) + sign * e.delta, updatedAt : now()});
  }
};

const assetMap = async () => new Map((await db.assets.toArray()).map((a) => [a.id, a]));

// 저장하지 않고 거래 요청이 유효한지만 확인 (자동 거래 등록 시 사용). 유효하지 않으면 BusinessError
export const checkTransactionRequest = (request) => buildRow(request);

// recurringId: 매월 자동 거래로 만든 거래면 그 id, recurringMonth: 몇 월분인지 (거래일이 다음 달로 밀릴 수 있음). 수정해도 유지됨
export const createTransaction = async (payload) =>
  db.transaction('rw', db.transactions, db.assets, db.categories, db.tags, async () => {
    const row = await buildRow(payload);
    const saved = {...row, aiSource : 'MANUAL', createdAt : now(), updatedAt : now()};
    if (payload.recurringId != null) saved.recurringId = Number(payload.recurringId);
    if (payload.recurringMonth != null) saved.recurringMonth = payload.recurringMonth;
    saved.id = await db.transactions.add(saved);
    await applyEffects(effectsOf(await assetMap(), saved), 1);
    return withTag(saved, await loadTagMap());
  });

export const updateTransaction = async (id, payload) =>
  db.transaction('rw', db.transactions, db.assets, db.categories, db.tags, async () => {
    const before = await db.transactions.get(Number(id));
    if (!before) fail('TRANSACTION_NOT_FOUND');
    const row = await buildRow(payload, before);

    const map = await assetMap();
    const oldEffects = effectsOf(map, before);
    const after = {...before, ...row, updatedAt : now()};
    await db.transactions.put(after);

    await applyEffects(oldEffects, -1); // 이전 효과 되돌림
    await applyEffects(effectsOf(map, after), 1); // 새 효과 반영
    return withTag(after, await loadTagMap());
  });

export const deleteTransaction = async (id) =>
  db.transaction('rw', db.transactions, db.assets, async () => {
    const before = await db.transactions.get(Number(id));
    if (!before) fail('TRANSACTION_NOT_FOUND');
    await db.transactions.delete(before.id);
    await applyEffects(effectsOf(await assetMap(), before), -1);
  });

// ---------- 자주 쓰는 거래 (추가 화면의 빠른 입력 버튼) ----------

const FREQUENT_DAYS = 90; // 최근 이 기간의 거래에서 찾음
const FREQUENT_MIN_COUNT = 2; // 이 횟수 이상 같은 조합으로 기록한 것만

// 같은 종류·내용·카테고리·태그(이체는 입금 자산까지)로 여러 번 기록한 거래, 횟수 많은 순. 자동 거래로 만든 것은 제외.
// - 내용이 비어 있어도 태그나 카테고리가 있으면 포함 (#커피만 적은 거래)
// - 결제(출금) 자산이 달라도 하나로 묶고, 가장 최근에 쓴 자산을 씀
// - 금액은 가장 자주 쓴 금액, 횟수가 같으면 최근 금액
// preset : 미리 정해진 값 {assetId, type, ...}. 이 값과 같은 거래만 셈 (자산 상세)
// 반환: [{type, memo, categoryId, tagId, assetId, toAssetId, amount, count, lastDate}]
export const getFrequentTransactions = async (limit = 8, today = new Date(), preset = {}) => {
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - FREQUENT_DAYS);
  const sinceStr = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
  const list = await db.transactions.where('transactionDate').aboveOrEqual(sinceStr).toArray();
  const presets = Object.entries(preset);

  const groups = new Map();
  for (const t of list) {
    const memo = (t.memo ?? '').trim();
    if (t.recurringId != null || !(memo || t.tagId || t.categoryId)) continue;
    if (!presets.every(([key, value]) => String(t[key] ?? '') === String(value ?? ''))) continue;
    const key = [t.type, memo, t.categoryId, t.tagId, t.toAssetId].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  return [...groups.values()]
    .filter((items) => items.length >= FREQUENT_MIN_COUNT)
    .map((items) => {
      // 최근 순 (같은 날이면 나중에 입력한 것)
      const recent = [...items].sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.id - a.id);
      const amountCounts = new Map();
      for (const t of recent) amountCounts.set(t.amount, (amountCounts.get(t.amount) ?? 0) + 1);
      // 정렬이 순서를 유지하므로 횟수가 같으면 최근 금액이 앞
      const [amount] = [...amountCounts].sort((a, b) => b[1] - a[1])[0];
      const last = recent[0];
      return {
        type : last.type, memo : (last.memo ?? '').trim(), categoryId : last.categoryId, tagId : last.tagId,
        assetId : last.assetId, toAssetId : last.toAssetId, amount, count : items.length, lastDate : last.transactionDate,
      };
    })
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
    .slice(0, limit);
};

// ---------- 메모 기반 추천 (SuggestionService) ----------

const topCounts = (list, keyOf, limit = 3) => {
  const counts = new Map();
  for (const t of list) {
    const key = keyOf(t);
    if (key == null) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
};

export const getSuggestions = async (memo) => {
  const empty = {keyword : memo, matchedCount : 0, categories : [], tags : [], assets : []};
  const keyword = (memo ?? '').trim().toLowerCase();
  if (!keyword) return empty;

  const all = await db.transactions.toArray();
  const matched = all.filter((t) => (t.memo ?? '').toLowerCase().includes(keyword));
  if (!matched.length) return empty;

  const [categories, tags, assets] = await Promise.all([
    db.categories.toArray(), db.tags.toArray(), db.assets.toArray(),
  ]);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const assetById = new Map(assets.map((a) => [a.id, a]));

  // 숨긴 카테고리는 추천하지 않음
  const categoryItems = topCounts(matched, (t) => (categoryMap.get(t.categoryId)?.isVisible ? t.categoryId : null))
    .map(([id, count]) => {
      const c = categoryMap.get(id);
      return {id, name : c.name, icon : c.icon, color : c.color, count};
    });
  const tagItems = topCounts(matched, (t) => (tagMap.has(t.tagId) ? t.tagId : null))
    .map(([id, count]) => {
      const t = tagMap.get(id);
      return {id, name : t.name, color : t.color, categoryId : t.categoryId, count};
    });
  // 비활성 자산은 상위 3개를 뽑은 뒤 제외 (백엔드와 동일)
  const assetItems = topCounts(matched, (t) => (assetById.has(t.assetId) ? t.assetId : null))
    .filter(([id]) => assetById.get(id).isActive)
    .map(([id, count]) => {
      const a = assetById.get(id);
      return {id, name : a.name, type : a.type, count};
    });

  return {keyword : memo, matchedCount : matched.length, categories : categoryItems, tags : tagItems, assets : assetItems};
};
