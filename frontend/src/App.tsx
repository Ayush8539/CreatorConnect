import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";

import { AuthSessionSkeleton, GuestOnly, RequireAuth, useAuthStore } from "@/features/auth";
import { LandingPage } from "@/pages/LandingPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { CookieNotice } from "@/shared/components/CookieNotice";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { GlobalCommandPalette } from "@/shared/components/GlobalCommandPalette";
import { NetworkStatusBanner } from "@/shared/components/NetworkStatusBanner";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { Spinner } from "@/shared/components/ui/Feedback";
import { RootLayout } from "@/shared/layouts/RootLayout";
import { queryClient } from "@/shared/lib/queryClient";

const DesignSystemPage = lazy(() => import("@/pages/DesignSystemPage"));
const FoundationStatusPage = lazy(() =>
  import("@/pages/FoundationStatusPage").then((m) => ({ default: m.FoundationStatusPage })),
);
const LoginPage = lazy(() => import("@/pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/pages/auth/ResetPasswordPage"));
const VerifyEmailPage = lazy(() => import("@/pages/auth/VerifyEmailPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const SecuritySettingsPage = lazy(() => import("@/pages/SecuritySettingsPage"));
const OnboardingPage = lazy(() => import("@/pages/OnboardingPage"));
const ProfileSettingsPage = lazy(() => import("@/pages/ProfileSettingsPage"));
const PublicProfilePage = lazy(() => import("@/pages/PublicProfilePage"));
const PeopleDirectoryPage = lazy(() => import("@/pages/PeopleDirectoryPage"));
const MyProjectsPage = lazy(() => import("@/pages/MyProjectsPage"));
const ExploreProjectsPage = lazy(() => import("@/pages/ExploreProjectsPage"));
const SavedProjectsPage = lazy(() => import("@/pages/SavedProjectsPage"));
const ProjectWizardPage = lazy(() => import("@/pages/ProjectWizardPage"));
const ProjectDetailPage = lazy(() => import("@/pages/ProjectDetailPage"));
const ProjectManagePage = lazy(() => import("@/pages/ProjectManagePage"));
const ProjectApplicationsManagePage = lazy(() => import("@/pages/ProjectApplicationsManagePage"));
const MyApplicationsPage = lazy(() => import("@/pages/MyApplicationsPage"));
const InvitationsPage = lazy(() => import("@/pages/InvitationsPage"));
const WorkspacePage = lazy(() => import("@/pages/WorkspacePage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const NotificationPreferencesPage = lazy(() => import("@/pages/NotificationPreferencesPage"));
const AdminPage = lazy(() => import("@/pages/AdminPage"));
const TermsPage = lazy(() => import("@/pages/StaticPages").then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() =>
  import("@/pages/StaticPages").then((m) => ({ default: m.PrivacyPage })),
);
const AboutPage = lazy(() => import("@/pages/StaticPages").then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() =>
  import("@/pages/StaticPages").then((m) => ({ default: m.ContactPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center bg-bg text-text-primary">
      <Spinner size="lg" label="Loading view" />
    </div>
  );
}

function AppRoutes() {
  const status = useAuthStore((s) => s.status);
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  if (status === "loading") {
    return <AuthSessionSkeleton />;
  }

  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/design-system" element={<DesignSystemPage />} />
        <Route path="/projects" element={<ExploreProjectsPage />} />
        <Route path="/people" element={<PeopleDirectoryPage />} />
        <Route path="/u/:username" element={<PublicProfilePage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route element={<RootLayout />}>
          <Route path="/status" element={<FoundationStatusPage />} />
        </Route>

        <Route element={<GuestOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/saved" element={<SavedProjectsPage />} />
          <Route path="/my-projects" element={<MyProjectsPage />} />
          <Route path="/projects/new" element={<ProjectWizardPage />} />
          <Route path="/projects/:id/edit" element={<ProjectWizardPage />} />
          <Route path="/projects/:id/manage" element={<ProjectManagePage />} />
          <Route path="/projects/:id/applications" element={<ProjectApplicationsManagePage />} />
          <Route path="/applications" element={<MyApplicationsPage />} />
          <Route path="/invitations" element={<InvitationsPage />} />
          <Route path="/workspace/:projectId" element={<WorkspacePage />} />
          <Route path="/workspace/:projectId/:tab" element={<WorkspacePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings/notifications" element={<NotificationPreferencesPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/:tab" element={<AdminPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/settings/profile" element={<ProfileSettingsPage />} />
          <Route path="/settings/security" element={<SecuritySettingsPage />} />
          <Route path="/settings/account" element={<SecuritySettingsPage />} />
          <Route path="/settings/sessions" element={<SecuritySettingsPage />} />
        </Route>

        <Route path="/projects/:slug" element={<ProjectDetailPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <NetworkStatusBanner />
            <AppRoutes />
            <GlobalCommandPalette />
            <CookieNotice />
          </BrowserRouter>
          <Toaster richColors position="bottom-right" />
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
