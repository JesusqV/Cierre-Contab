import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Settings2,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from './lib/api.js';
import { cx, formatDateLong, initialsOf, todayISO } from './lib/format.js';
import GuideDrawer from './components/GuideDrawer.jsx';
import { Spinner, Toast } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Invoices from './pages/Invoices.jsx';
import Receipts from './pages/Receipts.jsx';
import Expenses from './pages/Expenses.jsx';
import Directory from './pages/Directory.jsx';
import Settings from './pages/Settings.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Auth from './pages/Auth.jsx';

const VIEWS = ['panel', 'facturas', 'recibos', 'gastos', 'directorio', 'configuracion'];

const NAV_ITEMS = [
  { id: 'panel', label: 'Panel general', icon: LayoutDashboard },
  { id: 'facturas', label: 'Facturas', icon: FileText },
  { id: 'recibos', label: 'Recibos por honorarios', icon: ReceiptText },
  { id: 'gastos', label: 'Gastos', icon: Wallet },
];

const ORG_ITEMS = [
  { id: 'directorio', label: 'Directorio', icon: Users },
  { id: 'configuracion', label: 'Configuración', icon: Settings2 },
];

function CompanySwitcher({ companies, activeCompany, onSelect, onManage, onAddClient, onAddCompany }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className="company-switcher" ref={rootRef}>
      <button
        type="button"
        className="company-switch"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="company-avatar" style={{ backgroundColor: activeCompany.color || '#14263D' }} aria-hidden="true">
          {initialsOf(activeCompany.tradeName || activeCompany.legalName)}
        </span>
        <span className="company-switch-copy">
          <strong>{activeCompany.tradeName || activeCompany.legalName}</strong>
          <small>RUC {activeCompany.ruc}</small>
        </span>
        <ChevronDown size={16} className={cx('company-chevron', open && 'is-open')} aria-hidden="true" />
      </button>

      {open && (
        <div className="company-menu" role="menu" aria-label="Cambiar de empresa">
          <span className="company-menu-label">Tus empresas</span>
          {companies.map((company) => {
            const active = company.id === activeCompany.id;
            return (
              <button
                key={company.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={cx('company-option', active && 'is-active')}
                onClick={() => {
                  onSelect(company.id);
                  setOpen(false);
                }}
              >
                <span className="company-avatar sm" style={{ backgroundColor: company.color || '#14263D' }} aria-hidden="true">
                  {initialsOf(company.tradeName || company.legalName)}
                </span>
                <span className="company-option-copy">
                  <strong>{company.tradeName || company.legalName}</strong>
                  <small>RUC {company.ruc}</small>
                </span>
                {active && <Check size={16} className="company-check" aria-hidden="true" />}
              </button>
            );
          })}
          <div className="company-menu-divider" />
          <span className="company-menu-label">Agregar</span>
          <button
            type="button"
            role="menuitem"
            className="company-manage"
            onClick={() => {
              setOpen(false);
              onAddClient();
            }}
          >
            <UserPlus size={16} aria-hidden="true" />
            Nuevo cliente
          </button>
          <button
            type="button"
            role="menuitem"
            className="company-manage"
            onClick={() => {
              setOpen(false);
              onAddCompany();
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Nueva empresa
          </button>
          <div className="company-menu-divider" />
          <button
            type="button"
            role="menuitem"
            className="company-manage"
            onClick={() => {
              setOpen(false);
              onManage();
            }}
          >
            <Building2 size={16} aria-hidden="true" />
            Administrar empresas
          </button>
        </div>
      )}
    </div>
  );
}

function BootScreen({ error, onRetry }) {
  return (
    <div className="boot-screen">
      <div className="boot-card">
        <span className="brand-mark brand-mark-light">C<i>.</i></span>
        <strong>Cierre</strong>
        {error ? (
          <>
            <p>No se pudo abrir tu libro.</p>
            <span className="boot-error">{error}</span>
            <button type="button" className="btn btn-primary" onClick={onRetry}>Reintentar</button>
          </>
        ) : (
          <>
            <p>Abriendo tu libro contable…</p>
            <Spinner size={20} />
          </>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState('');
  const [route, setRoute] = useState({ view: 'panel', action: null, nonce: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const restoreSpace = useCallback((book) => {
    let stored = null;
    try {
      stored = JSON.parse(window.localStorage.getItem(`cierre.space.${book.user.id}`) || 'null');
    } catch {
      stored = null;
    }
    const companyId = book.companies.some((company) => company.id === stored?.companyId)
      ? stored.companyId
      : (book.companies[0]?.id || '');
    setActiveCompanyId(companyId);
    setRoute({
      view: VIEWS.includes(stored?.view) ? stored.view : 'panel',
      action: null,
      nonce: Date.now(),
    });
  }, []);

  const loadInitial = useCallback(async () => {
    setLoadError('');
    try {
      const book = await api.bootstrap();
      setData(book);
      setAuthRequired(false);
      restoreSpace(book);
    } catch (error) {
      if (error.status === 401) {
        setAuthRequired(true);
        setLoadError('');
        return;
      }
      setLoadError(error.message);
    }
  }, [restoreSpace]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const refresh = useCallback(async () => {
    const book = await api.bootstrap();
    setData(book);
    return book;
  }, []);

  useEffect(() => {
    if (!data) return;
    if (!data.companies.some((company) => company.id === activeCompanyId)) {
      setActiveCompanyId(data.companies[0]?.id || '');
    }
  }, [data, activeCompanyId]);

  // Guarda en este navegador la empresa y la sección abiertas, separadas por cuenta.
  useEffect(() => {
    const userId = data?.user?.id;
    if (!userId) return;
    if (!VIEWS.includes(route.view)) return;
    try {
      window.localStorage.setItem(
        `cierre.space.${userId}`,
        JSON.stringify({ companyId: activeCompanyId, view: route.view }),
      );
    } catch {
      // El libro sigue funcionando aunque el navegador no permita guardar la preferencia.
    }
  }, [data?.user?.id, activeCompanyId, route.view]);

  useEffect(() => {
    const onUnauthorized = () => {
      setData(null);
      setActiveCompanyId('');
      setRoute({ view: 'panel', action: null, nonce: Date.now() });
      setSidebarOpen(false);
      setGuideOpen(false);
      setAuthRequired(true);
    };
    window.addEventListener('cierre:unauthorized', onUnauthorized);
    return () => window.removeEventListener('cierre:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.view, route.nonce]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
  }, []);

  const selectCompany = useCallback((companyId) => {
    setActiveCompanyId(companyId);
  }, []);

  const handleAuthed = useCallback(async (book) => {
    setData(book);
    setAuthRequired(false);
    setLoadError('');
    restoreSpace(book);
  }, [restoreSpace]);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // La sesión local se cierra igual.
    }
    setData(null);
    setActiveCompanyId('');
    setRoute({ view: 'panel', action: null, nonce: Date.now() });
    setSidebarOpen(false);
    setGuideOpen(false);
    setToast(null);
    setAuthRequired(true);
  }, []);

  const navigate = useCallback((view, action = null) => {
    setRoute((previous) => ({ view, action, nonce: previous.nonce + 1 }));
    setSidebarOpen(false);
  }, []);

  const clearAction = useCallback(() => {
    setRoute((previous) => (previous.action ? { ...previous, action: null } : previous));
  }, []);

  const handleOnboardingCreated = async (company) => {
    await refresh();
    selectCompany(company.id);
    setRoute({ view: 'panel', action: null, nonce: Date.now() });
    notify('Empresa creada. Tu libro está listo.');
  };

  const handleLoadDemo = async () => {
    const book = await api.reset('demo');
    setData(book);
    const first = book.companies[0];
    if (first) setActiveCompanyId(first.id);
    setRoute({ view: 'panel', action: null, nonce: Date.now() });
    notify('Datos de ejemplo cargados en tu cuenta. Explora con calma.');
  };

  const handleResetBook = async () => {
    const book = await api.reset('empty');
    setActiveCompanyId('');
    setData(book);
    setRoute({ view: 'panel', action: null, nonce: Date.now() });
    setGuideOpen(false);
  };

  if (!data) {
    if (authRequired) {
      return (
        <>
          <Auth onAuthed={handleAuthed} />
          <Toast toast={toast} onClose={() => setToast(null)} />
        </>
      );
    }
    return <BootScreen error={loadError} onRetry={loadInitial} />;
  }

  if (data.companies.length === 0) {
    return (
      <>
        <Onboarding onCreated={handleOnboardingCreated} onLoadDemo={handleLoadDemo} />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  const activeCompany = data.companies.find((company) => company.id === activeCompanyId) || data.companies[0];
  const pendingInvoices = data.invoices.filter(
    (invoice) => invoice.companyId === activeCompany.id && invoice.sunatStatus === 'pendiente',
  ).length;
  const pendingReceipts = data.receipts.filter(
    (receipt) => receipt.companyId === activeCompany.id && receipt.sunatStatus === 'pendiente',
  ).length;

  const badgeFor = (view) => {
    if (view === 'facturas') return pendingInvoices;
    if (view === 'recibos') return pendingReceipts;
    return 0;
  };

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-label="Cerrar menú"
        />
      )}

      <aside className={cx('sidebar', sidebarOpen && 'is-open')}>
        <div className="sidebar-top">
          <button type="button" className="brand" onClick={() => navigate('panel')} aria-label="Ir al panel general">
            <span className="brand-mark brand-mark-light">C<i>.</i></span>
            <span className="brand-copy">
              <strong>Cierre</strong>
              <small>contabilidad · perú</small>
            </span>
          </button>
          <button
            type="button"
            className="icon-btn sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Navegación principal">
          <span className="nav-label">Libro</span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route.view === item.id;
            const count = badgeFor(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={cx('nav-item', active && 'is-active')}
                onClick={() => navigate(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
                {count > 0 && <span className="nav-count" aria-label={`${count} pendientes`}>{count}</span>}
              </button>
            );
          })}

          <span className="nav-label nav-label-second">Organización</span>
          {ORG_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route.view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cx('nav-item', active && 'is-active')}
                onClick={() => navigate(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          {data.user && (
            <div className="sidebar-user">
              <span className="sidebar-user-avatar" aria-hidden="true">{initialsOf(data.user.name)}</span>
              <div className="sidebar-user-copy">
                <strong>{data.user.name}</strong>
                <small>{data.user.email}</small>
              </div>
              <button
                type="button"
                className="sidebar-logout"
                onClick={handleLogout}
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
          <div className="sidebar-card">
            <span className="sidebar-card-icon" aria-hidden="true"><ShieldCheck size={18} /></span>
            <strong>Modo preparación</strong>
            <p>Descargas PDF y XML listos para tu PSE, OSE o SUNAT. El envío oficial lo haces tú.</p>
            <button type="button" className="sidebar-card-link" onClick={() => setGuideOpen(true)}>
              Ver guía SUNAT
            </button>
          </div>
          <p className="sidebar-foot">Hecho para contadores del Perú.</p>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu size={20} />
            </button>
            <span className="topbar-note">
              <span className="live-dot" aria-hidden="true" />
              Tu libro guardado · {formatDateLong(todayISO())}
            </span>
          </div>
          <div className="topbar-right">
            <CompanySwitcher
              companies={data.companies}
              activeCompany={activeCompany}
              onSelect={selectCompany}
              onManage={() => navigate('configuracion')}
              onAddClient={() => navigate('directorio', { type: 'new-client' })}
              onAddCompany={() => navigate('configuracion', { type: 'new-company' })}
            />
            <button type="button" className="btn btn-soft topbar-guide" onClick={() => setGuideOpen(true)}>
              <BookOpen size={16} />
              <span>Guía SUNAT</span>
            </button>
          </div>
        </header>

        <main className="page">
          {route.view === 'panel' && (
            <Dashboard
              data={data}
              company={activeCompany}
              onNavigate={navigate}
              onOpenGuide={() => setGuideOpen(true)}
            />
          )}
          {route.view === 'facturas' && (
            <Invoices
              data={data}
              company={activeCompany}
              onRefresh={refresh}
              notify={notify}
              route={route}
              onActionConsumed={clearAction}
              onOpenGuide={() => setGuideOpen(true)}
            />
          )}
          {route.view === 'recibos' && (
            <Receipts
              data={data}
              company={activeCompany}
              onRefresh={refresh}
              notify={notify}
              route={route}
              onActionConsumed={clearAction}
              onNavigate={navigate}
              onSelectCompany={selectCompany}
            />
          )}
          {route.view === 'gastos' && (
            <Expenses
              data={data}
              company={activeCompany}
              onRefresh={refresh}
              notify={notify}
              route={route}
              onActionConsumed={clearAction}
            />
          )}
          {route.view === 'directorio' && (
            <Directory
              data={data}
              company={activeCompany}
              onRefresh={refresh}
              notify={notify}
              route={route}
              onActionConsumed={clearAction}
              onOpenGuide={() => setGuideOpen(true)}
            />
          )}
          {route.view === 'configuracion' && (
            <Settings
              data={data}
              activeCompany={activeCompany}
              onSelectCompany={selectCompany}
              onRefresh={refresh}
              notify={notify}
              onResetBook={handleResetBook}
              onOpenGuide={() => setGuideOpen(true)}
              route={route}
              onActionConsumed={clearAction}
            />
          )}
        </main>
      </div>

      <GuideDrawer open={guideOpen} onClose={() => setGuideOpen(false)} />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
