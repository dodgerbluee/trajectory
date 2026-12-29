import { LuCalendarDays, LuHouse, LuThermometer, LuTrendingUp } from 'react-icons/lu';

/** The four main pages, in the order the sidebar and the bottom bar show them. */
export const VIEWS = [
  { to: '/', label: 'Home', Icon: LuHouse },
  { to: '/visits', label: 'Visits', Icon: LuCalendarDays },
  { to: '/illnesses', label: 'Illness', Icon: LuThermometer },
  { to: '/trends', label: 'Trends', Icon: LuTrendingUp },
] as const;

export function activeView(pathname: string): string | null {
  if (pathname === '/') return '/';
  return VIEWS.find((v) => v.to !== '/' && pathname.startsWith(v.to))?.to ?? null;
}
