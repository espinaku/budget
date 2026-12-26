import {NavLink} from 'react-router-dom';
import {DESKTOP_QUERY, useMediaQuery} from '../../utils/useMediaQuery.js';
import BackupDropZone from './BackupDropZone.jsx';
import Icon from './Icon.jsx';

const NAV_ITEMS = [
  {to : '/transactions', label : '거래', icon : 'list'}, // 가장 많이 쓰는 화면이라 첫 화면·첫 탭
  {to : '/stats', label : '통계', icon : 'chart'},
  {to : '/assets', label : '자산', icon : 'wallet'},
  {to : '/settings', label : '설정', icon : 'sliders'},
];

const DASHBOARD_ITEM = {to : '/dashboard', label : '대시보드', icon : 'home'}; // PC에서만

function Layout({ children }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const items = isDesktop ? [DASHBOARD_ITEM, ...NAV_ITEMS.map((i) => (i.to === '/stats' ? {...i, label : '연간 통계'} : i))] : NAV_ITEMS;
  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-brand">가계부</span>
        <nav className="app-nav">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => 'app-nav-link' + (isActive ? ' is-active' : '')}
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
