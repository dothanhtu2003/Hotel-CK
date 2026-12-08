import { LanguageSwitcher } from "./i18n/language-switcher";
import { t as tr, useLocale } from "./i18n";
import { Trans } from "react-i18next";
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './features/auth/auth-context';
import { homeForRole, type Role } from './features/auth/contracts';
import { PublicLayout } from './layouts/public-layout';
import { WorkspaceLayout } from './layouts/workspace-layout';
import { GuestPortalLayout } from './layouts/guest-portal-layout';
import { RoomsPage, RoomDetailPage } from './pages/room-pages';
import { MyBookingsPage, BookingDetailPage } from './pages/booking-pages';
import { ServicesPage, MyServiceOrdersPage } from './pages/service-pages';
import { BookingBillingPage, InvoicePage } from './pages/billing-pages';
const RevenuePage = lazy(() => import('./pages/revenue-page'));
const AdminRoomsPage = lazy(async () => ({ default: (await import('./pages/admin-pages')).AdminRoomsPage }));
const AdminServicesPage = lazy(async () => ({ default: (await import('./pages/admin-pages')).AdminServicesPage }));
const AdminAccountsPage = lazy(async () => ({ default: (await import('./pages/admin-pages')).AdminAccountsPage }));
const ReceptionDashboard = lazy(async () => ({ default: (await import('./pages/front-desk-pages')).ReceptionDashboard }));
const ReceptionBookingsPage = lazy(async () => ({ default: (await import('./pages/front-desk-pages')).ReceptionBookingsPage }));
const ReceptionBookingDetailPage = lazy(async () => ({ default: (await import('./pages/reception-booking-pages')).ReceptionBookingDetailPage }));
const ReceptionTapeChartPage = lazy(async () => ({ default: (await import('./pages/front-desk-pages')).ReceptionTapeChartPage }));
const ReceptionRoomBoard = lazy(async () => ({ default: (await import('./pages/front-desk-pages')).ReceptionRoomBoard }));
const ReceptionWalkIn = lazy(async () => ({ default: (await import('./pages/front-desk-pages')).ReceptionWalkIn }));
const ReceptionOrdersPage = lazy(async () => ({ default: (await import('./pages/reception-service-pages')).ReceptionOrdersPage }));
const ReceptionOrderDetailPage = lazy(async () => ({ default: (await import('./pages/reception-service-pages')).ReceptionOrderDetailPage }));
const ReceptionBillingPage = lazy(async () => ({ default: (await import('./pages/reception-billing-pages')).ReceptionBillingPage }));
const ReceptionInvoicePage = lazy(async () => ({ default: (await import('./pages/reception-billing-pages')).ReceptionInvoicePage }));
const HousekeepingDashboard = lazy(async () => ({ default: (await import('./pages/housekeeping-pages')).HousekeepingDashboard }));
const HousekeepingBoardPage = lazy(async () => ({ default: (await import('./pages/housekeeping-pages')).HousekeepingBoardPage }));
const HousekeepingTasksPage = lazy(async () => ({ default: (await import('./pages/housekeeping-pages')).HousekeepingTasksPage }));
const HousekeepingTaskDetailPage = lazy(async () => ({ default: (await import('./pages/housekeeping-pages')).HousekeepingTaskDetailPage }));
import { HomePage } from './pages/home-page';
import { LoginPage, RegisterPage } from './pages/auth-pages';
import { ProfilePage, EditProfilePage } from './pages/profile-pages';
import { ComingSoonPage } from './pages/workspace-pages';
import { NotFoundPage } from './pages/not-found-page';
import { LinkButton, LoadingState } from './components/ui';

function RoleGuard({ role }: { role: Role }) {
  useLocale();
  const { user } = useAuth(), location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.role !== role && !(role === 'RECEPTIONIST' && user.role === 'ADMIN')) return <main className="access-denied"><LanguageSwitcher /><p className="eyebrow">{tr("common:app.403AccessDenied")}</p><h1><Trans ns="common" i18nKey="app.thisSpaceIsForAnotherRole" components={{ part0: <br />, part1: <em /> }} /></h1><p>{tr("common:app.yourAccountDoesNotHaveAccessToThisArea")}</p><LinkButton to={homeForRole[user.role]}>{tr("common:app.goToYourWorkspace")}</LinkButton></main>;
  return <Outlet />;
}
function RouteEffects() {
  const locale = useLocale();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  useEffect(() => { const title = pathname === '/login' ? tr("common:publicLayout.signIn") : pathname === '/register' ? tr("common:authPages.createAccount") : pathname.includes('/profile') ? tr("common:guestPortalLayout.myProfile") : pathname === '/' ? tr("common:metadata.home") : tr("common:metadata.workspace"); document.title = `${title} · An Nhiên Hotel`; document.documentElement.lang = locale; document.querySelector('meta[name="description"]')?.setAttribute('content', tr("common:metadata.description")); }, [pathname, locale]);
  return null;
}
function HomeEntry() {
  useLocale();
  const { user } = useAuth();
  if (user && user.role !== 'GUEST') return <Navigate to={homeForRole[user.role]} replace />;
  return <HomePage />;
}
export function App() {
  useLocale();
  const staffRoles: Role[] = ['RECEPTIONIST', 'ADMIN', 'HOUSEKEEPING'];

  return (
    <BrowserRouter>
      <RouteEffects />
      <Suspense fallback={<LoadingState />}>
        <Routes>
          {/* Public Website */}
          <Route element={<PublicLayout />}>
            <Route index element={<HomeEntry />} />
            <Route path="rooms" element={<RoomsPage />} />
            <Route path="rooms/:id" element={<RoomDetailPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Auth Pages */}
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />

          {/* Dedicated Guest Portal */}
          <Route element={<RoleGuard role="GUEST" />}>
            <Route path={homeForRole.GUEST} element={<GuestPortalLayout />}>
              <Route index element={<Navigate to="/" replace />} />
              <Route path="bookings" element={<MyBookingsPage />} />
              <Route path="bookings/:id" element={<BookingDetailPage />} />
              <Route path="bookings/:id/billing" element={<BookingBillingPage />} />
              <Route path="services" element={<ServicesPage />} />
              <Route path="service-orders" element={<MyServiceOrdersPage />} />
              <Route path="billing" element={<MyBookingsPage billing />} />
              <Route path="invoices/:id" element={<InvoicePage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="profile/edit" element={<EditProfilePage />} />
              <Route path=":feature" element={<ComingSoonPage />} />
            </Route>
          </Route>

          {/* Staff Workspace (Reception, Housekeeping, Admin) */}
          {staffRoles.map((role) => {
            const home = homeForRole[role];
            return (
              <Route key={role} element={<RoleGuard role={role} />}>
                <Route path={home} element={<WorkspaceLayout />}>
                  <Route
                    index
                    element={
                      role === 'RECEPTIONIST' || role === 'ADMIN' ? (
                        <ReceptionDashboard />
                      ) : (
                        <HousekeepingDashboard />
                      )
                    }
                  />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="profile/edit" element={<EditProfilePage />} />
                  {role === 'ADMIN' && (
                    <>
                      <Route path="room-catalog" element={<AdminRoomsPage />} />
                      <Route path="service-prices" element={<AdminServicesPage />} />
                      <Route path="accounts" element={<AdminAccountsPage />} />
                    </>
                  )}
                  {(role === 'RECEPTIONIST' || role === 'ADMIN') && (
                    <>
                      <Route path="bookings" element={<ReceptionBookingsPage />} />
                      <Route path="rooms" element={<ReceptionRoomBoard />} />
                      <Route path="tape-chart" element={<ReceptionTapeChartPage />} />
                      <Route path="walk-in" element={<ReceptionWalkIn />} />
                      <Route path="bookings/:id" element={<ReceptionBookingDetailPage />} />
                      <Route path="bookings/:id/billing" element={<ReceptionBillingPage />} />
                      <Route path="service-orders" element={<ReceptionOrdersPage />} />
                      <Route path="service-orders/:id" element={<ReceptionOrderDetailPage />} />
                      <Route path="billing" element={<ReceptionBookingsPage billing />} />
                      <Route path="revenue" element={<RevenuePage />} />
                      <Route path="invoices/:id" element={<ReceptionInvoicePage />} />
                      <Route path="housekeeping" element={<HousekeepingBoardPage />} />
                      <Route path="housekeeping/tasks" element={<HousekeepingTasksPage />} />
                      <Route path="housekeeping/tasks/:id" element={<HousekeepingTaskDetailPage />} />
                    </>
                  )}
                  {role === 'HOUSEKEEPING' && (
                    <>
                      <Route path="board" element={<HousekeepingBoardPage />} />
                      <Route path="tasks" element={<HousekeepingTasksPage />} />
                      <Route path="tasks/:id" element={<HousekeepingTaskDetailPage />} />
                    </>
                  )}
                  <Route path=":feature" element={<ComingSoonPage />} />
                </Route>
              </Route>
            );
          })}
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
