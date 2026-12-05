import {NavLink} from 'react-router-dom';
import Icon from './Icon.jsx';

const NAV_ITEMS = [
  {to : '/transactions', label : '거래', icon : 'list'}, // 가장 많이 쓰는 화면이라 첫 화면·첫 탭
  {to : '/stats', label : '통계', icon : 'chart'},
  {to : '/assets', label : '자산', icon : 'wallet'},
  {to : '/settings', label : '설정', icon : 'sliders'},
];

function Layout({ children }) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-brand">가계부</span>
        <nav className="app-nav">
          {NAV_ITEMS.map((item) => (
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
    </div>
  );
}

export default Layout;
