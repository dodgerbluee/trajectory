import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LuSearch } from 'react-icons/lu';
import { HealthDataProvider, useHealthData } from '@/contexts/HealthDataContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useIsMobile, useScrollRestoration } from '@shared/hooks';
import { VersionFooter } from '@features/theme';
import OnboardingOverlay from '@features/onboarding/components/OnboardingOverlay';
import LogoMark from '@shared/components/LogoMark';
import OfflineIndicator from '@shared/components/OfflineIndicator';
import PullToRefresh from '@shared/components/PullToRefresh';
import UpdateToast from '@shared/components/UpdateToast';
import AccountMenu from './AccountMenu';
import BottomTabBar from './BottomTabBar';
import SearchDialog from './SearchDialog';
import Sidebar from './Sidebar';
import { VIEWS } from './views';
import styles from './Layout.module.css';

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);

interface LayoutProps {
  children: ReactNode;
}

function Layout({ children }: LayoutProps) {
  return (
    <HealthDataProvider>
      <Shell>{children}</Shell>
    </HealthDataProvider>
  );
}

function Shell({ children }: LayoutProps) {
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const { reload } = useHealthData();
  const { contributor } = usePreferences();
  const [searching, setSearching] = useState(false);
  useScrollRestoration();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={isMobile ? styles.containerMobile : styles.container}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <OfflineIndicator />
      <UpdateToast />
      <OnboardingOverlay />
      <SearchDialog open={searching} onOpenChange={setSearching} />
      {isMobile ? (
        <header className={styles.header}>
          <Link to="/" className={styles.headerBrand}>
            <LogoMark size={24} gold={contributor} />
            Trajectory
          </Link>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.headerButton}
              aria-label="Search"
              onClick={() => setSearching(true)}
            >
              <LuSearch aria-hidden="true" />
            </button>
            <AccountMenu compact />
          </div>
        </header>
      ) : (
        <Sidebar />
      )}

      <div className={styles.content}>
        {!isMobile && (
          <header className={styles.topBar}>
            <button type="button" className={styles.search} onClick={() => setSearching(true)}>
              <LuSearch aria-hidden="true" />
              Search
              <kbd className={styles.shortcut}>{IS_MAC ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
          </header>
        )}
        <main id="main" tabIndex={-1} className={styles.main}>
          {/* Same wrapper at every width, so rotating a phone keeps a half-filled form. */}
          <PullToRefresh
            onRefresh={reload}
            disabled={!isMobile || !VIEWS.some((v) => v.to === pathname)}
          >
            {children}
          </PullToRefresh>
        </main>
        {!isMobile && (
          <div className={styles.footerWrapper}>
            <VersionFooter />
          </div>
        )}
      </div>

      {isMobile && <BottomTabBar />}
    </div>
  );
}

export default Layout;
