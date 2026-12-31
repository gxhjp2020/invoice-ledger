import { useCallback, useEffect, useState } from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { Toaster } from './components/Toaster';
import { Icon, type IconName } from './components/Icon';
import { Dashboard } from './pages/Dashboard';
import { InvoicesPage } from './pages/InvoicesPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ReimbursePage } from './pages/ReimbursePage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';

type Route = 'dashboard' | 'invoices' | 'categories' | 'reimburse' | 'history' | 'settings';

const ROUTES: Route[] = ['dashboard', 'invoices', 'categories', 'reimburse', 'history', 'settings'];

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split('?')[0];
  return (ROUTES as string[]).includes(path) ? (path as Route) : 'dashboard';
}

function Shell() {
  const { loading, loadError, invoices, reimbursements } = useApp();
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route]);

  const navigate = useCallback((hash: string) => {
    if (window.location.hash === hash) {
      setRoute(parseRoute(hash));
      return;
    }
    window.location.hash = hash;
  }, []);

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <div>正在加载本地发票数据…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="loading-screen">
        <div className="empty">
          <div className="empty-icon">
            <Icon name="alert" size={24} />
          </div>
          <h3>本地数据加载失败</h3>
          <p>{loadError}</p>
          <p className="muted">请确认浏览器未禁用 IndexedDB（无痕模式或隐私设置可能导致不可用）。</p>
        </div>
      </div>
    );
  }

  const navItems: { route: Route; label: string; icon: IconName; count?: number }[] = [
    { route: 'dashboard', label: '总览', icon: 'dashboard' },
    { route: 'invoices', label: '发票库', icon: 'file', count: invoices.length },
    { route: 'categories', label: '分类统计', icon: 'tag' },
    { route: 'reimburse', label: '报销方案', icon: 'wallet' },
    { route: 'history', label: '报销记录', icon: 'clock', count: reimbursements.length },
    { route: 'settings', label: '设置', icon: 'settings' },
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="receipt" size={22} strokeWidth={2.1} />
          </div>
          <div>
            <div className="brand-name">发票报销助手</div>
            <div className="brand-sub">Invoice Ledger</div>
          </div>
        </div>
        <div className="nav-group-label">工作台</div>
        <nav className="nav" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.route}
              type="button"
              className={`nav-item${route === item.route ? ' active' : ''}`}
              data-route={item.route}
              onClick={() => navigate(`#/${item.route}`)}
            >
              <Icon name={item.icon} size={17} />
              {item.label}
              {typeof item.count === 'number' && item.count > 0 ? <span className="nav-count">{item.count}</span> : null}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Icon name="shield" size={16} />
          <div>
            <b>本地处理 · 不上传</b>
            发票 PDF 与报销数据仅保存在本机浏览器 IndexedDB 中，关闭页面即释放内存。
          </div>
        </div>
      </aside>
      <main className="main">
        {route === 'dashboard' ? <Dashboard navigate={navigate} /> : null}
        {route === 'invoices' ? <InvoicesPage /> : null}
        {route === 'categories' ? <CategoriesPage /> : null}
        {route === 'reimburse' ? <ReimbursePage navigate={navigate} /> : null}
        {route === 'history' ? <HistoryPage navigate={navigate} /> : null}
        {route === 'settings' ? <SettingsPage /> : null}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
      <Toaster />
    </AppProvider>
  );
}
