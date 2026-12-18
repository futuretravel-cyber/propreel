import { useEffect } from 'react';

/**
 * Turns on the Quiet Studio light palette for dashboard pages.
 * Adds .qs-dash-light to <html> while the dashboard is mounted and removes it
 * on exit, so public pages (home, contact, etc.) keep their own colours.
 * dashboard-light.css holds all the scoped colour rules.
 */
export function useQuietDashboardTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('qs-dash-light');
    return () => root.classList.remove('qs-dash-light');
  }, []);
}
