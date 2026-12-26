import {HashRouter, Navigate, Route, Routes, useLocation} from 'react-router-dom';
import Layout from '../components/common/Layout';
import TransactionListPage from '../pages/transaction/TransactionListPage';
import AssetListPage from '../pages/asset/AssetListPage';
import AssetDetailPage from '../pages/asset/AssetDetailPage';
import AssetManagePage from '../pages/asset/AssetManagePage';
import CategoryListPage from '../pages/category/CategoryListPage';
import TagListPage from '../pages/tag/TagListPage';
import SettingsPage from "../pages/setting/SettingsPage.jsx";
import BackupPage from "../pages/setting/BackupPage.jsx";
import RecurringListPage from "../pages/recurring/RecurringListPage.jsx";
import YearStatsPage from "../pages/stats/YearStatsPage.jsx";
import EstatePage from "../pages/estate/EstatePage.jsx";
import DashboardPage from "../pages/dashboard/DashboardPage.jsx";
import {DESKTOP_QUERY, useMediaQuery} from "../utils/useMediaQuery.js";
import MonthStatsPage from "../pages/stats/MonthStatsPage.jsx";

const PAGES = [
  {path : '/transactions', element : <TransactionListPage />},
  {path : '/stats/year', element : <YearStatsPage />},
  {path : '/assets', element : <AssetListPage />},
  {path : '/assets/estate', element : <EstatePage />},
  {path : '/assets/:id', element : <AssetDetailPage />},
  {path : '/settings', element : <SettingsPage />},
  {path : '/settings/assets', element : <AssetManagePage />},
  {path : '/settings/categories', element : <CategoryListPage />},
  {path : '/settings/tags', element : <TagListPage />},
  {path : '/settings/backup', element : <BackupPage />},
  {path : '/settings/recurring', element : <RecurringListPage />},
];

// 월·종류 같은 쿼리는 그대로 두고 다른 화면으로 이동
function RedirectKeepingQuery({to}) {
  const {search} = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

// HashRouter: 주소가 /#/transactions 형태라 정적 호스팅(GitHub Pages 등)에서 새로고침해도 404가 나지 않는다.
// 로그인이 없으므로 ProtectedRoute도 없다.
function AppRouter() {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <HashRouter>
      <Routes>
        {PAGES.map(({path, element}) => (
          <Route key={path} path={path} element={<Layout>{element}</Layout>}/>
        ))}
        {/* 한 달 보기는 PC에서는 대시보드, 폰에서는 월별 통계가 맡는다 */}
        <Route path="/stats" element={<Navigate to={isDesktop ? '/stats/year' : '/stats/month'} replace />} />
        <Route path="/dashboard" element={isDesktop ? <Layout><DashboardPage /></Layout> : <RedirectKeepingQuery to="/stats/month" />} />
        <Route path="/stats/month" element={isDesktop ? <RedirectKeepingQuery to="/dashboard" /> : <Layout><MonthStatsPage /></Layout>} />
        <Route path="*" element={<Navigate to={isDesktop ? '/dashboard' : '/transactions'} replace />} />
      </Routes>
    </HashRouter>
  );
}

export default AppRouter;
