import Dexie from 'dexie';

// 브라우저(IndexedDB) 저장소. 백엔드의 PostgreSQL 테이블을 대신한다.
// 인덱스(두 번째 인자)는 조회 조건에 쓰는 컬럼만 적는다. 나머지 필드는 자유롭게 저장됨.
export const db = new Dexie('budget');

db.version(1).stores({
  categories   : '++id, sortOrder',
  assets       : '++id, sortOrder, type, linkedAssetId',
  tags         : '++id, categoryId',
  transactions : '++id, transactionDate, type, assetId, toAssetId, categoryId, tagId',
  meta         : 'key', // 마지막 백업 시각 등 앱 설정 (백업 대상 아님)
});

// v2: 매월 자동 거래(recurrings) 추가, 자동 거래로 만든 거래는 recurringId로 연결. 색이 비어 있는 카테고리에 색 지정
db.version(2).stores({
  transactions : '++id, transactionDate, type, assetId, toAssetId, categoryId, tagId, recurringId',
  recurrings   : '++id, sortOrder',
}).upgrade(async (tx) => {
  await fillMissingCategoryColors(tx.table('categories'));
});

// v3: 부동산·대출(estates) 추가. 대출은 행 안의 loans 배열
db.version(3).stores({
  estates      : '++id, sortOrder',
});

// 기본 카테고리 (백엔드 DefaultCategories.java와 동일)
export const DEFAULT_CATEGORIES = [
  {name : '생활비', icon : '🏠', color : '#4A90D9'},
  {name : '식비', icon : '🍽️', color : '#E67E22'},
  {name : '쇼핑', icon : '🛍️', color : '#9B59B6'},
  {name : '건강', icon : '🏥', color : '#1E8449'},
  {name : '여가', icon : '🏝️', color : '#1ABC9C'},
  {name : '경조사', icon : '🎁', color : '#E91E63'},
  {name : '수입', icon : '💰', color : '#F1C40F'},
  {name : '기타', icon : '📦', color : '#95A5A6'},
];

export const now = () => new Date().toISOString();

// 이름으로 어울리는 색을 고르고, 없으면 아직 안 쓰인 색을 차례로 배정 (사용자 카테고리에 색을 비워 둔 경우)
const NAME_COLORS = [
  [/자동차|차량|주유|주차|통행|정비/, '#5C6BC0'],
  [/교통|대중교통|택시/, '#26A69A'],
  [/통신|휴대폰|인터넷/, '#00ACC1'],
  [/보험/, '#8D6E63'],
  [/교육|학원|도서/, '#7CB342'],
  [/반려|애견|고양이/, '#FFA726'],
  [/주거|월세|관리비|공과금/, '#78909C'],
  [/육아|아이|자녀/, '#EC407A'],
];
const SPARE_COLORS = ['#5C6BC0', '#26A69A', '#8D6E63', '#00ACC1', '#7CB342', '#FFA726', '#78909C', '#EC407A', '#AB47BC', '#EF5350'];

export const suggestCategoryColor = (name, usedColors = []) => {
  const used = new Set(usedColors.filter(Boolean).map((c) => c.toUpperCase()));
  const byName = NAME_COLORS.find(([pattern]) => pattern.test(name ?? ''))?.[1];
  if (byName) return byName;
  return SPARE_COLORS.find((c) => !used.has(c.toUpperCase())) ?? SPARE_COLORS[0];
};

export const fillMissingCategoryColors = async (table) => {
  const all = await table.toArray();
  const used = all.map((c) => c.color);
  for (const c of all) {
    if (c.color && String(c.color).trim()) continue;
    const color = suggestCategoryColor(c.name, used);
    used.push(color);
    await table.update(c.id, {color});
  }
};

export const defaultCategoryRows = () => DEFAULT_CATEGORIES.map((c, i) => ({
  ...c,
  isDefault : true,
  isVisible : true,
  sortOrder : i,
  createdAt : now(),
  updatedAt : now(),
}));

// DB가 처음 만들어질 때 한 번만 실행 (백엔드의 프로필 생성 시 기본 카테고리 생성과 같은 역할)
db.on('populate', (tx) => {
  tx.table('categories').bulkAdd(defaultCategoryRows());
});

// 메타 값 읽기/쓰기
export const getMeta = async (key) => (await db.meta.get(key))?.value ?? null;
export const setMeta = (key, value) => db.meta.put({key, value});
