import {NavLink, useLocation} from 'react-router-dom';
import {DESKTOP_QUERY, useMediaQuery} from '../../utils/useMediaQuery.js';
import BackupDropZone from './BackupDropZone.jsx';
import Icon from './Icon.jsx';

const NAV_ITEMS = [
  {to : '/transactions', label : '거래', icon : 'list'}, // 가장 많이 쓰는 화면이라 첫 화면·첫 탭
  {to : '/stats', label : '통계', icon : 'chart'},
  {to : '/assets', label : '자산', icon : 'wallet'},
  {to : '/settings', label : '설정', icon : 'sliders'},
];

const ESTATE_ITEM = {to : '/assets/estate', label : '부동산', icon : 'building'}; // PC에서만 (폰은 자산 화면에서 들어감)
const DASHBOARD_ITEM = {to : '/dashboard', label : '대시보드', icon : 'home'}; // PC에서만

function Layout({ children }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const {pathname} = useLocation();
  const items = !isDesktop ? NAV_ITEMS : [DASHBOARD_ITEM, ...NAV_ITEMS.flatMap((i) => {
    if (i.to === '/stats') return {...i, label : '연간 통계'};
    return i.to === '/assets' ? [i, ESTATE_ITEM] : i;
  })];
  // 부동산 주소가 /assets 아래라 PC에서 "자산"까지 함께 켜지지 않게 함
  const isCurrent = (item, isActive) => isActive && !(isDesktop && item.to === '/assets' && pathname === ESTATE_ITEM.to);
  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-brand">가계부</span>
        <nav className="app-nav">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => 'app-nav-link' + (isCurrent(item, isActive) ? ' is-active' : '')}
            >
              <Icon name={item.icon} className="app-nav-icon"/>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="app-main">{children}</main>
      {isDesktop && <BackupDropZone/>}
    </div>
  );
}

export default Layout;
