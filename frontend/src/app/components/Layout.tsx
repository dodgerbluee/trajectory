import { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useHomeTabRequest } from '@/contexts/HomeTabRequestContext';
import { useIsMobile, useScrollRestoration } from '@shared/hooks';
import { VersionFooter } from '@features/theme';
import { IllnessNotification } from '@features/illnesses';
import OnboardingOverlay from '@features/onboarding/components/OnboardingOverlay';
import LogoMark from '@shared/components/LogoMark';
import BottomTabBar from './BottomTabBar';
import MoreMenuSheet from './MoreMenuSheet';
import Sidebar from './Sidebar';
import OfflineIndicator from '@shared/components/OfflineIndicator';
import UpdateToast from '@shared/components/UpdateToast';
import styles from './Layout.module.css';

interface LayoutProps {
  children: ReactNode;
}

function Layout({ children }: LayoutProps) {
  const navigate = useNavigate();
  const homeTabRequest = useHomeTabRequest();
  const isMobile = useIsMobile();
  useScrollRestoration();

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    homeTabRequest?.requestFamilyTab();
    navigate('/', { state: { tab: 'family' } });
  };

  return (
    <div className={isMobile ? styles.containerMobile : styles.container}>
      <OfflineIndicator />
      <UpdateToast />
      <OnboardingOverlay />
      {isMobile ? (
        <header className={styles.header}>
          <Link to="/" className={styles.headerBrand} onClick={handleLogoClick}>
            <LogoMark size={24} />
            Trajectory
          </Link>
          <div className={styles.headerActions}>
            <IllnessNotification />
            <MoreMenuSheet />
          </div>
        </header>
      ) : (
        <Sidebar />
      )}

      <div className={styles.content}>
        <main className={styles.main}>{children}</main>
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
