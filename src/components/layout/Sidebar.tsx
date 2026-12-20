'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import api from '@/lib/api';
import Image from 'next/image';
import { clearCurrentUserCache, fetchCurrentUser } from '@/lib/current-user';
import { User } from '@/types';
import s from './Sidebar.module.scss';

type PermissionKey =
  | 'canViewDashboard'
  | 'canManageProducts'
  | 'canManageProductSales'
  | 'canManageLeads'
  | 'canManageProspects'
  | 'canManageSales'
  | 'canManageWebsiteOrders'
  | 'canManageExpenses'
  | 'canManageUsers';

// `permission` is optional: an item without one is visible to every
// signed-in user (e.g. the personal work log).
const allNavItems = [
  { label: 'Dashboard', href: '/dashboard', icon: <DashboardIcon />, permission: 'canViewDashboard' },
  { label: 'Nav AI', href: '/nav-ai', icon: <IconShell><path d="M10 4Q11 13 19 14Q11 15 10 23Q9 15 1 14Q9 13 10 4ZM19 1V9M15 5H23"/></IconShell> },
  { label: 'Analytics', href: '/analytics', icon: <AnalyticsIcon />, permission: 'canViewDashboard' },
  { label: 'Products', href: '/products', icon: <ProductsIcon />, permission: 'canManageProducts' },
  { label: 'Product Sales', href: '/product-sales', icon: <ProductSalesIcon />, permission: 'canManageProductSales' },
  { label: 'Leads', href: '/leads', icon: <LeadsIcon />, permission: 'canManageLeads' },
  { label: 'Prospects', href: '/prospects', icon: <ProspectsIcon />, permission: 'canManageProspects' },
  { label: 'Patients', href: '/patients', icon: <PatientsIcon />, permission: 'canManageSales' },
  { label: 'Sales', href: '/sales', icon: <SalesIcon />, permission: 'canManageSales' },
  { label: 'Website Orders', href: '/website-orders', icon: <OrdersIcon />, permission: 'canManageWebsiteOrders' },
  { label: 'Expenses', href: '/expenses', icon: <ExpensesIcon />, permission: 'canManageExpenses' },
  { label: 'Daily Report', href: '/daily-report', icon: <DailyReportIcon />, permission: 'canViewDashboard' },
  { label: 'Work Log', href: '/work-log', icon: <WorkLogIcon /> },
  { label: 'Users', href: '/users', icon: <UsersIcon />, permission: 'canManageUsers' },
] satisfies Array<{
  label: string;
  href: string;
  icon: ReactNode;
  permission?: PermissionKey;
}>;

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    fetchCurrentUser().then(setUser).catch(() => {});
  }, []);

  const navItems = allNavItems.filter((item) => {
    if (!user) return false;
    if (item.href === '/nav-ai') return user.role === 'SUPER_ADMIN' || user.canManageProducts || user.canManageSales || user.canManageExpenses;
    if (!item.permission) return true;
    if (item.permission === 'canManageUsers') return user.role === 'SUPER_ADMIN';
    if (user.role === 'SUPER_ADMIN') return true;
    return user[item.permission] === true;
  });

  const handleLogout = async () => {
    clearCurrentUserCache();
    try {
      await api.post('/auth/logout');
    } catch {
      // If the backend is unreachable, still complete the local logout flow.
    } finally {
      // The httpOnly cookie is cleared by the backend's /auth/logout response.
      router.push('/login?force=1');
    }
  };

  return (
    <aside className={s.sidebar}>
      <div className={s.brand}>
        <span className={s.mark}><Image src="/brand-logo.png" alt="" width={105} height={77} priority /></span>Nav Healing Herbs
      </div>

      <nav className={s.nav} aria-label="Admin modules">
        {!user ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={s.navSkeleton} />
          ))
        ) : (
          navItems.map((item) => {
            const isActive = item.href === '/dashboard'
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + '/');

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onMouseEnter={() => router.prefetch(item.href)}
                onFocus={() => router.prefetch(item.href)}
                aria-current={isActive ? 'page' : undefined}
                className={`${s.navItem} ${isActive ? s.navItemActive : ''}`}
                onClick={onNavigate}
              >
                <span className={s.icon}>{item.icon}</span>
                {item.label}
              </Link>
            );
          })
        )}
      </nav>

      <div className={s.footer}>
        <button onClick={handleLogout} className={s.logoutBtn}>
          <IconShell><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></IconShell>
          Logout
        </button>
      </div>
    </aside>
  );
}

function IconShell({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function DashboardIcon() {
  return (
    <IconShell>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </IconShell>
  );
}

function DailyReportIcon() {
  return (
    <IconShell>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M3.5 9h17" />
      <path d="M8 4v3" />
      <path d="M16 4v3" />
      <path d="M7.5 13h4" />
      <path d="M7.5 16.5h7" />
    </IconShell>
  );
}

function AnalyticsIcon() {
  return (
    <IconShell>
      <path d="M4 20V10" />
      <path d="M10 20V4" />
      <path d="M16 20v-7" />
      <path d="M22 20H2" />
    </IconShell>
  );
}

function ProductsIcon() {
  return (
    <IconShell>
      <path d="M5 8.5 12 4l7 4.5" />
      <path d="M5 8.5V16l7 4 7-4V8.5" />
      <path d="M12 12 19 8.5" />
      <path d="M12 12 5 8.5" />
      <path d="M12 12v8" />
    </IconShell>
  );
}

function LeadsIcon() {
  return (
    <IconShell>
      <path d="M6 5h12" />
      <path d="M6 10h12" />
      <path d="M6 15h7" />
      <path d="M6 19h4" />
    </IconShell>
  );
}

function ProspectsIcon() {
  return (
    <IconShell>
      <path d="M4 5h11" />
      <path d="M4 10h8" />
      <path d="M4 15h6" />
      <path d="M15 13l2.5 2.5L22 11" />
    </IconShell>
  );
}

function SalesIcon() {
  return (
    <IconShell>
      <path d="M4 7h16" />
      <path d="M4 12h10" />
      <path d="M4 17h16" />
      <circle cx="18" cy="12" r="2.5" />
    </IconShell>
  );
}

function PatientsIcon() {
  return (
    <IconShell>
      <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M4 19a5 5 0 0 1 10 0" />
      <path d="M16.5 8.5h4" />
      <path d="M18.5 6.5v4" />
    </IconShell>
  );
}

function ProductSalesIcon() {
  return (
    <IconShell>
      <path d="M7 7h10" />
      <path d="M7 12h6" />
      <path d="M7 17h10" />
      <path d="M17 10v6" />
      <path d="M14 13h6" />
    </IconShell>
  );
}

function ExpensesIcon() {
  return (
    <IconShell>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <path d="M7 15h4" />
      <circle cx="17" cy="15" r="1" />
    </IconShell>
  );
}

function WorkLogIcon() {
  return (
    <IconShell>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 9h5" />
      <path d="M8 13h8" />
      <path d="M8 17h4" />
      <path d="M16 7v4" />
    </IconShell>
  );
}

function UsersIcon() {
  return (
    <IconShell>
      <path d="M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </IconShell>
  );
}

function OrdersIcon() {
  return (
    <IconShell>
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </IconShell>
  );
}
