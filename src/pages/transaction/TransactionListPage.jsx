import {useEffect, useMemo, useState} from "react";
import {useSearchParams} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {getAssets} from "../../api/assetApi.js";
import {getCategories} from "../../api/categoryApi.js";
import {getTags} from "../../api/tagApi.js";
import {getDailySums} from "../../api/transactionApi.js";
import {getMonthlyStats} from "../../api/statsApi.js";
import Button from "../../components/common/Button.jsx";
import FilterChip from "../../components/common/FilterChip.jsx";
import Icon from "../../components/common/Icon.jsx";
import MonthSwitcher from "../../components/common/MonthSwitcher.jsx";
import {ALL_MONTHS, formatDayHeader, getCurrentMonth, monthRange} from "../../utils/month.js";
import {DESKTOP_QUERY, useMediaQuery} from "../../utils/useMediaQuery.js";
import DayCalendar from "./DayCalendar.jsx";
import ScheduledSection from "./ScheduledSection.jsx";
import TransactionSearchList from "./TransactionSearchList.jsx";

const TYPE_OPTIONS = [
  {value : 'EXPENSE', label : '지출'},
  {value : 'INCOME', label : '수입'},
  {value : 'TRANSFER', label : '이체'},
];

// 자산 칩: 종류 묶음(type:BANK)과 개별 자산(a:3)을 한 선택창에서 고름.
// 입출금 = 계좌·체크카드 수입·지출 + 모든 이체, 투자 = 투자 자산 수입·지출 + 투자 자산이 낀 이체,
// 신용카드·현금 묶음은 그 자산의 수입·지출만
const TRANSFER_TABS = ['', 'BANK', 'INVESTMENT'];
const ASSET_GROUPS = [
  {value : 'CARD', label : '신용카드 전체'},
  {value : 'BANK', label : '입출금 전체'},
  {value : 'CASH', label : '현금 전체'},
  {value : 'INVESTMENT', label : '투자 전체'},
];
const CALENDAR_KEY = 'txCalendarOpen';

const KEYWORD_DELAY_MS = 300;

// 거래 화면: 월 + 아이콘 | 이번 달 지출 요약 | 필터 칩 | (접는) 일별 달력 | 날짜별 목록
// PC에서는 검색칸이 항상 보이고 목록 대신 넓은 표로 나온다 (달력·요약은 대시보드가 대신함)
// 필터 상태는 URL 쿼리스트링 (뒤로가기·새로고침 유지, 대시보드 링크 진입)
function TransactionListPage() {
  const [params, setParams] = useSearchParams();
  const [showForm, setShowForm] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);

  const month = params.get('month') || getCurrentMonth();
  const day = params.get('day') ?? '';
  const assetType = params.get('assetType') ?? '';
  const type = params.get('type') ?? '';
  const assetId = params.get('assetId') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const tagId = params.get('tagId') ?? '';
  const keyword = params.get('q') ?? '';

  const activeFilterCount = [assetType, type, assetId, categoryId, tagId, keyword].filter(Boolean).length;
  const [searchOpen, setSearchOpen] = useState(!!keyword);
  const [calendarOpen, setCalendarOpen] = useState(() => localStorage.getItem(CALENDAR_KEY) === '1');
  const toggleCalendar = () => setCalendarOpen((v) => {
    localStorage.setItem(CALENDAR_KEY, v ? '0' : '1');
    return !v;
  });
  const [keywordDraft, setKeywordDraft] = useState(keyword);

  const updateParams = (changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      return next;
    }, {replace : true});
  };

  // 메모 검색어는 입력이 멈춘 뒤 URL에 반영
  useEffect(() => {
    const value = keywordDraft.trim();
    if (value === keyword) return;
    const timer = setTimeout(() => updateParams({q : value}), KEYWORD_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keywordDraft]);

  // 달력용(기간 = 그 달 전체)과 목록용(날짜를 고르면 그날만) 조건
  const baseFilters = useMemo(() => {
    const result = {};
    if (assetType) result.assetType = assetType;
    if (type) result.type = type;
    if (assetId) result.assetId = Number(assetId);
    if (categoryId) result.categoryId = Number(categoryId);
    if (tagId) result.tagId = Number(tagId);
    if (keyword) result.keyword = keyword;
    return result;
  }, [assetType, type, assetId, categoryId, tagId, keyword]);

  const isAllPeriod = month === ALL_MONTHS;
  const listFilters = useMemo(() => {
    if (day) return {...baseFilters, from : day, to : day};
    return isAllPeriod ? baseFilters : {...baseFilters, ...monthRange(month)};
  }, [baseFilters, day, month, isAllPeriod]);

  const calendarFilters = useMemo(
    () => (isAllPeriod ? null : {...baseFilters, ...monthRange(month)}),
    [baseFilters, month, isAllPeriod]
  );

  const {data : dailySums} = useQuery({
    queryKey : ['transactions', 'daily', calendarFilters],
    queryFn : () => getDailySums(calendarFilters),
    enabled : !!calendarFilters,
  });

  const {data : assets} = useQuery({queryKey : ['assets', true], queryFn : () => getAssets(true)});
  const {data : categories} = useQuery({queryKey : ['categories'], queryFn : getCategories});
  const {data : tags} = useQuery({
    queryKey : ['tags', categoryId ? Number(categoryId) : 'ALL'],
    queryFn : () => getTags(categoryId ? Number(categoryId) : undefined),
  });

  // 이번 달 요약(필터와 무관). 거래 키 아래에 두어 추가·수정 시 함께 갱신
  const {data : monthStats} = useQuery({
    queryKey : ['transactions', 'monthStats', month],
    queryFn : () => getMonthlyStats(month, month),
    enabled : !isAllPeriod,
  });
  const hero = monthStats?.items[0];

  const toOptions = (list) => (list ?? []).map((x) => ({value : x.id, label : x.name}));
  const assetOptions = [
    ...ASSET_GROUPS.map((g) => ({value : `type:${g.value}`, label : g.label})),
    ...(assets ?? []).filter((a) => a.isActive !== false || String(a.id) === assetId)
      .map((a) => ({value : `a:${a.id}`, label : a.name})),
  ];
  const assetValue = assetId ? `a:${assetId}` : (assetType ? `type:${assetType}` : '');
  const showsTransfer = !!assetId || TRANSFER_TABS.includes(assetType);
  const typeOptions = showsTransfer ? TYPE_OPTIONS : TYPE_OPTIONS.filter((o) => o.value !== 'TRANSFER');

  // 이체에는 카테고리·태그가 없으므로 해당 필터를 함께 해제
  const handleType = (value) => {
    updateParams(value === 'TRANSFER' ? {type : value, categoryId : '', tagId : ''} : {type : value});
  };

  // 카테고리가 바뀌면 이전 카테고리의 태그는 유효하지 않음
  const handleCategory = (value) => updateParams({categoryId : value, tagId : ''});

  // 태그를 고르면 소속 카테고리도 함께 설정
  const handleTag = (value) => {
    const tag = (tags ?? []).find((t) => String(t.id) === value);
    updateParams(tag ? {tagId : value, categoryId : String(tag.categoryId)} : {tagId : value});
  };

  // 자산 칩: 종류 묶음과 개별 자산은 함께 걸지 않음. 이체가 없는 묶음이면 "이체" 종류 필터도 해제
  const handleAsset = (value) => {
    const [kind, id] = value ? value.split(':') : ['', ''];
    const changes = kind === 'a' ? {assetId : id, assetType : ''} : {assetType : id ?? '', assetId : ''};
    if (kind === 'type' && type === 'TRANSFER' && !TRANSFER_TABS.includes(id)) changes.type = '';
    updateParams(changes);
  };

  const clearFilters = () => {
    setKeywordDraft('');
    updateParams({assetType : '', assetId : '', type : '', categoryId : '', tagId : '', q : ''});
  };

  const openForm = () => setShowForm(true);

  return (
    <div className={`page${isDesktop ? ' tx-wide' : ''}`}>
      {isDesktop && (
        <header className="tx-wide-header">
          <h1>거래</h1>
          <MonthSwitcher value={month} allowAll onChange={(value) => updateParams({month : value, day : ''})}/>
          <input className="input search-input" type="search" placeholder="메모 검색" aria-label="메모 검색"
                 value={keywordDraft} onChange={(e) => setKeywordDraft(e.target.value)}/>
          <Button type="button" onClick={openForm}>거래 추가</Button>
        </header>
      )}

      {!isDesktop && <div className="tx-page-top">
        <MonthSwitcher value={month} allowAll onChange={(value) => updateParams({month : value, day : ''})}/>
        <div className="icon-actions">
          {!isAllPeriod && (
            <button type="button" aria-label="일별 달력" aria-pressed={calendarOpen}
                    className={`icon-btn${calendarOpen ? ' is-active' : ''}`} onClick={toggleCalendar}>
              <Icon name="calendar"/>
            </button>
          )}
          <button type="button" aria-label="메모 검색" aria-pressed={searchOpen}
                  className={`icon-btn${searchOpen || keyword ? ' is-active' : ''}`}
                  onClick={() => setSearchOpen((v) => !v)}>
            <Icon name="search"/>
          </button>
          {/* 데스크톱용. 모바일은 하단 탭 위 플로팅 버튼(.fab)을 쓰고 이 버튼은 CSS로 숨김 */}
          <button type="button" className="icon-btn icon-btn--primary tx-add-top" aria-label="거래 추가" onClick={openForm}>
            <Icon name="plus"/>
          </button>
        </div>
      </div>}

      {hero && !isDesktop && (
        <div className="tx-hero">
          <span className="tx-hero-label">{Number(month.slice(5))}월 지출</span>
          <span className="tx-hero-value">{hero.expense.toLocaleString()}원</span>
          <span className="tx-hero-sub">
            <span className="is-in">수입 +{hero.income.toLocaleString()}원</span>
            {hero.netSaving !== 0 && <span>저축 {hero.netSaving.toLocaleString()}원</span>}
          </span>
        </div>
      )}

      {searchOpen && !isDesktop && (
        <input className="input search-input tx-search" type="search" placeholder="메모 검색" autoFocus
               value={keywordDraft} onChange={(e) => setKeywordDraft(e.target.value)}/>
      )}

      <div className="filter-chips tx-filter-chips">
        <FilterChip label="자산" value={assetValue} options={assetOptions} onChange={handleAsset}/>
        <FilterChip label="종류" value={type} options={typeOptions} onChange={handleType}/>
        {type !== 'TRANSFER' && (
          <>
            <FilterChip label="카테고리" value={categoryId} options={toOptions(categories)} onChange={handleCategory}/>
            <FilterChip label="태그" value={tagId} options={toOptions(tags)} onChange={handleTag}/>
          </>
        )}
        {activeFilterCount > 1 && (
          <button type="button" className="link-button tx-filter-reset" onClick={clearFilters}>초기화</button>
        )}
      </div>

      {!isAllPeriod && calendarOpen && !isDesktop && (
        <DayCalendar month={month} sums={dailySums} selected={day}
                     onSelect={(value) => updateParams({day : value})}/>
      )}

      {day && (
        <div className="filter-chips day-filter">
          <span className="filter-chip is-active">
            <span className="filter-chip-label">{formatDayHeader(day, true)}</span>
            <button type="button" className="filter-chip-clear" aria-label="날짜 선택 해제"
                    onClick={() => updateParams({day : ''})}><Icon name="close" size={13}/></button>
          </span>
        </div>
      )}

      {!isAllPeriod && !day && activeFilterCount === 0 && <ScheduledSection month={month}/>}

      <TransactionSearchList
        filters={listFilters}
        variant={isDesktop ? 'table' : 'feed'}
        perspectiveAssetId={assetId ? Number(assetId) : undefined}
        perspectiveAssetType={assetType === 'INVESTMENT' ? 'INVESTMENT' : undefined}
        groupWithMonth={isAllPeriod}
        dailySums={dailySums}
        showSummary={isDesktop || activeFilterCount > 0 || !!day || isAllPeriod}
        showForm={showForm}
        onCloseForm={() => setShowForm(false)}
      />

      {/* 모바일 전용 거래 추가 버튼: 하단 탭 바 위에 고정 (거래 화면에서만, 폼이 열려 있으면 숨김) */}
      {!showForm && (
        <button type="button" className="fab" aria-label="거래 추가" onClick={openForm}>
          <Icon name="plus" size={26}/>
        </button>
      )}
    </div>
  );
}

export default TransactionListPage;
