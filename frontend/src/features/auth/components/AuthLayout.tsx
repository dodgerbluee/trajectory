import type { ReactNode } from 'react';
import LogoMark from '@shared/components/LogoMark';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import styles from './AuthLayout.module.css';

interface AuthLayoutProps {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}

/** Every page you see before signing in: the brand on the left, one task on the right. */
function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  usePageTitle(title);
  return (
    <div className={styles.root}>
      <div className={styles.brand}>
        <div className={styles.name}>
          <LogoMark size={30} />
          Trajectory
        </div>
        <GrowthArt />
        <p className={styles.tagline}>Every checkup, fever and inch, in one place.</p>
      </div>
      <main className={styles.main}>
        <div className={styles.content}>
          <h1>{title}</h1>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

/** Years before today that each made-up child was born. */
const BORN = [11, 9, 8, 5, 2];
const SPAN = 11.2;

/** Inches at an age: quick for two years, then steady. */
const heightAt = (age: number) => 20 + 12.5 * (1 - Math.exp(-1.4 * age)) + 2.5 * age;
const x = (yearsAgo: number) => 12 + (1 - yearsAgo / SPAN) * 420;
const y = (inches: number) => 250 - (inches - 18) * 5.4;

function GrowthArt() {
  return (
    <svg viewBox="0 0 460 270" className={styles.art} aria-hidden="true">
      {[24, 36, 48, 60].map((inches) => (
        <line key={inches} x1="0" x2="440" y1={y(inches)} y2={y(inches)} className={styles.grid} />
      ))}
      {BORN.map((years) => {
        const ages = Array.from({ length: 41 }, (_, i) => (years * i) / 40);
        const d = ages.map((a) => `${x(years - a).toFixed(1)} ${y(heightAt(a)).toFixed(1)}`).join('L');
        return (
          <g key={years}>
            <path d={`M${d}`} className={styles.line} />
            <circle cx={x(0)} cy={y(heightAt(years))} r="5" className={styles.dot} />
          </g>
        );
      })}
    </svg>
  );
}

export default AuthLayout;
