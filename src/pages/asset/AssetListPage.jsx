import {useMemo, useState} from "react";
import {Link, useNavigate} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {getAssets, getAssetUsage} from "../../api/assetApi.js";
import {getEstates} from "../../api/estateApi.js";
import {getScheduledBalanceChanges} from "../../api/recurringApi.js";
import Icon from "../../components/common/Icon.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import MonthSwitcher from "../../components/common/MonthSwitcher.jsx";
import {getCurrentMonth} from "../../utils/month.js";
import {DonutChart} from "../stats/charts.jsx";
import {compactWon} from "../stats/chartUtils.js";
import AssetAmounts from "./AssetAmounts.jsx";
import {TYPE_LABEL, isCardType} from "./assetLabels.js";

const GROUP_COLOR = {BANK : 'var(--series-1)', CASH : 'var(--series-4)', INVESTMENT : 'var(--series-3)'};

// 조회 전용 목록. 위쪽은 종류별 잔액 구성(원형). 등록·수정·비활성은 설정 > 자산 관리(/settings/assets)
function AssetListPage() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(getCurrentMonth);

  const {data, isLoading, error} = useQuery({
    queryKey: ['assets'],
    queryFn: () => getAssets(),
  });

  const {data: usageData} = useQuery({
    queryKey: ['assets', 'usage', month],
    queryFn: () => getAssetUsage(month),
  });

  const {data: scheduledChanges} = useQuery({
    queryKey: ['assets', 'scheduled'],
    queryFn: () => getScheduledBalanceChanges(),
  });

  const {data : estates} = useQuery({queryKey : ['assets', 'estates'], queryFn : () => getEstates()});
  const estateSum = (key) => (estates ?? []).reduce((sum, e) => sum + e[key], 0);

  const usageMap = useMemo(
    () => new Map((usageData ?? []).map((u) => [u.assetId, u])),
    [usageData]
  );
  const monthNumber = Number(month.slice(5));
  const totalAssets = (data ?? [])
    .filter((a) => !isCardType(a.type) && a.balance != null)
    .reduce((sum, a) => sum + a.balance, 0);
  // 자산 구성: 종류별 잔액 합 (카드 제외, 음수 잔액은 그리지 않음)
  const groups = ['BANK', 'CASH', 'INVESTMENT'].map((assetType) => ({
    key : null,
    name : TYPE_LABEL[assetType],
    color : GROUP_COLOR[assetType],
    totalAmount : (data ?? []).filter((a) => a.type === assetType && a.balance > 0).reduce((sum, a) => sum + a.balance, 0),
  }));

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header-title">
          <h1>자산</h1>
          <MonthSwitcher value={month} onChange={setMonth}/>
        </div>
      </div>

      {isLoading && <LoadingSpinner/>}
      {error && <p className="state-message is-error">에러: {error.message}</p>}

      {data && (data.length === 0 ? (
        <div className="empty-state">
          등록된 자산이 없습니다. <Link to="/settings/assets">자산 관리</Link>에서 추가해 주세요.
        </div>
      ) : (
        <>
          {groups.some((g) => g.totalAmount > 0) ? (
            <section className="card chart-card asset-composition">
              <DonutChart items={groups} center={{label : '총자산', value : `${compactWon(totalAssets)}원`}}/>
            </section>
          ) : (
            <div className="asset-total">
              <span className="kpi-label">총자산 (카드 제외)</span>
              <span className="kpi-value">{totalAssets.toLocaleString()}원</span>
            </div>
          )}
          <ul className="list">
            {data.map((a) => (
              <li key={a.id} className="list-item list-item--clickable" onClick={() => navigate(`/assets/${a.id}?month=${month}`)}>
                <div className="list-item-main">
                  <span className="list-item-title">{a.name}</span>
                  <span className="badge">{TYPE_LABEL[a.type] ?? a.type}</span>
                  {a.type === 'CHECK_CARD' && (
                    <span className="list-item-meta">
                      출금 계좌 {data.find((x) => x.id === a.linkedAssetId)?.name ?? '-'}
                    </span>
                  )}
                </div>
                <AssetAmounts asset={a} usage={usageMap.get(a.id)} monthNumber={monthNumber}
                              scheduledChange={month === getCurrentMonth() ? scheduledChanges?.[a.id] : undefined}/>
              </li>
            ))}
          </ul>
        </>
      ))}

      {/* 총자산과 섞이지 않게 목록 아래 따로 둠 */}
      {estates && (
        <Link to="/assets/estate" className="card estate-link">
          <Icon name="building" size={20}/>
          <span className="estate-link-main">
            부동산·대출
            <small>{estates.length ? `남은 대출 ${estateSum('debt').toLocaleString()}원` : '총자산과 따로 관리'}</small>
          </span>
          <span className="estate-link-side">
            {estates.length ? <>{estateSum('equity').toLocaleString()}원<small>내 몫</small></> : '추가하기'}
          </span>
        </Link>
      )}
    </div>
  );
}

export default AssetListPage;
