import {NavLink} from "react-router-dom";

// 통계 화면 상단 탭 (월별 / 연간)
function StatsTabs() {
  return (
    <div className="segment-tabs" role="tablist">
      {[['/stats/month', '월별'], ['/stats/year', '연간']].map(([to, label]) => (
        <NavLink key={to} to={to} role="tab"
                 className={({isActive}) => `segment-tab${isActive ? ' is-active' : ''}`}>
          {label}
        </NavLink>
      ))}
    </div>
  );
}

export default StatsTabs;
