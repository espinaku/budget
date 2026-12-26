import {NavLink} from "react-router-dom";
import {DESKTOP_QUERY, useMediaQuery} from "../../utils/useMediaQuery.js";

const TYPES = [['EXPENSE', '지출'], ['INCOME', '수입']];

// 통계 상단 한 줄: [월별|연간]  기간 이동  [지출|수입]
// PC에서는 월별이 대시보드에 있으므로 기간 토글 대신 제목만 보임
// 모바일에서는 두 토글이 한 줄, 기간 이동은 그 아래 가운데
// props : type, onTypeChange(type), children(기간 이동 컨트롤)
function StatsTabs({type, onTypeChange, children}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <div className="stats-header">
      <h1 className={isDesktop ? 'stats-title' : 'sr-only'}>{isDesktop ? '연간 통계' : '통계'}</h1>
      {!isDesktop && <div className="seg" role="tablist" aria-label="기간 단위">
        {[['/stats/month', '월별'], ['/stats/year', '연간']].map(([to, label]) => (
          <NavLink key={to} to={type === "INCOME" ? `${to}?type=INCOME` : to} role="tab"
                   className={({isActive}) => `seg-item${isActive ? ' is-active' : ''}`}>
            {label}
          </NavLink>
        ))}
      </div>}
      <div className="stats-period">{children}</div>
      <div className="seg" role="group" aria-label="지출·수입">
        {TYPES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={type === value}
                  className={`seg-item${type === value ? ' is-active' : ''}`}
                  onClick={() => onTypeChange(value)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default StatsTabs;
