import React, { Suspense, lazy, useEffect, useMemo } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import Header from "../components/Header";
import Footer from "../components/Footer";
import ErrorBoundary from "../components/ErrorBoundary";
import { AppProvider, useApp } from "./app/AppContext";
import { PageMeta } from "./app/usePageMeta";
import { STUDENT_SECTIONS } from "./app/views";
import { LoadingPanel } from "./ui";
import HomePage from "./pages/HomePage";
import { initAnalytics, syncAnalyticsRoute } from "./marketing/analytics";
import { auth } from "../services/firebase";

export type { View } from "./app/views";

const Contact = lazy(() => import("../components/Contact"));
const PrivacyPolicy = lazy(() => import("../components/PrivacyPolicy"));
const DeleteAccount = lazy(() => import("../components/DeleteAccount"));
const TermsOfService = lazy(() => import("../components/TermsOfService"));
const RefundPolicy = lazy(() => import("../components/RefundPolicy"));
const Curriculums = lazy(() => import("../components/Curriculums"));
const CourseDetail = lazy(() => import("../components/CourseDetail"));
const PaymentPageView = lazy(() => import("./features/join/PaymentPage"));
const AdminLogin = lazy(() => import("../components/AdminLogin"));
const AdminDashboard = lazy(() => import("./features/admin/AdminArea"));
const LoginPage = lazy(() => import("./features/join/LoginPage"));
const StudentDashboard = lazy(() => import("./features/learn/StudentArea"));
const CreateAccountPage = lazy(() => import("./features/join/CreateAccountPage"));
const DetailsPage = lazy(() => import("./features/join/DetailsPage"));
const VerifyEmailView = lazy(() => import("./features/join/VerifyEmailPage"));
const NotFound = lazy(() => import("./pages/NotFound"));
const WorkRedirect: React.FC = () => {
  const { slug = "" } = useParams();
  return <Navigate to={`/portfolio/${encodeURIComponent(slug)}`} replace />;
};
const PortfolioPage = lazy(() => import("./pages/PortfolioPage"));
const ProjectPage = lazy(() => import("./pages/ProjectPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const HirePage = lazy(() => import("./pages/HirePage"));

/**
 * Scrolls to #anchors (e.g. /#about, /hire#enquire) once the target exists,
 * and keeps it aligned while late content (courses, images) settles, unless
 * the visitor starts scrolling themselves.
 */
const useScrollToHash = () => {
  // `key` changes on every navigation, so clicking /hire#enquire again while
  // already there (or a package's ?need= link) still scrolls to the form.
  const { pathname, search, hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    const offset = () => (window.innerWidth >= 1024 ? 76 : 64);
    const timers: number[] = [];
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    const align = (smooth: boolean) => {
      if (cancelled) return;
      const el = document.getElementById(id);
      if (!el) return false;
      const top = el.getBoundingClientRect().top + window.scrollY - offset();
      if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
      return true;
    };
    let tries = 0;
    const first = () => {
      if (align(false)) {
        // Re-align while lazy content changes the layout above the target.
        [250, 600, 1100, 1800].forEach((ms) => timers.push(window.setTimeout(() => align(false), ms)));
      } else if (tries++ < 25) timers.push(window.setTimeout(first, 100));
    };
    timers.push(window.setTimeout(first, 60));
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((e) => window.addEventListener(e, cancel, { passive: true }));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      events.forEach((e) => window.removeEventListener(e, cancel));
    };
  }, [pathname, search, hash, key]);
};

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

/** Waits for Firebase Auth before rendering a private page. */
const AuthReady: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isLoadingAuth } = useApp();
  if (isLoadingAuth) return <LoadingPanel label="Signing you in" />;
  return <>{children}</>;
};

/** Student pages: show the login form in place until the student signs in. */
const RequireStudent: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isStudentLoggedIn, navigateTo, loginStudent, loginStudentWithGoogle } =
    useApp();
  return (
    <AuthReady>
      {isStudentLoggedIn ? (
        children
      ) : (
        <LoginPage
          onNavigate={navigateTo}
          onLogin={loginStudent}
          onGoogleAuth={loginStudentWithGoogle}
        />
      )}
    </AuthReady>
  );
};

/** Admin pages: show the admin login in place until an admin signs in. */
const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAdminLoggedIn, navigateTo, loginAdmin } = useApp();
  return (
    <AuthReady>
      {isAdminLoggedIn ? (
        children
      ) : (
        <AdminLogin onNavigate={navigateTo} onLogin={loginAdmin} />
      )}
    </AuthReady>
  );
};

// ---------------------------------------------------------------------------
// Route elements that need app state
// ---------------------------------------------------------------------------

const StudentLoginPage = () => {
  const { navigateTo, loginStudent, loginStudentWithGoogle } = useApp();
  return (
    <LoginPage
      onNavigate={navigateTo}
      onLogin={loginStudent}
      onGoogleAuth={loginStudentWithGoogle}
    />
  );
};

const VerifyEmailPage = () => {
  const {
    isLoadingAuth,
    verificationState,
    navigateTo,
    refreshVerifiedSession,
    resendVerificationEmail,
    logoutPendingVerification,
  } = useApp();
  if (!verificationState) {
    // Just after sign-up, Firebase reports the new (unverified) user a
    // moment before the app records it. Wait instead of flashing the login.
    const pending = auth.currentUser && !auth.currentUser.emailVerified;
    if (isLoadingAuth || pending) return <LoadingPanel label="Loading" />;
    return <StudentLoginPage />;
  }
  return (
    <VerifyEmailView
      role={verificationState.role}
      email={verificationState.email}
      onNavigate={navigateTo}
      onRefresh={refreshVerifiedSession}
      onResend={resendVerificationEmail}
      onLogout={logoutPendingVerification}
    />
  );
};

const PaymentPage = () => {
  const { activeRegistration, studentProfile, selectedPath, navigateTo, completePayment } =
    useApp();
  // After a page refresh on /student/payment there is no hand-off data yet,
  // so build the checkout from the signed-in student's profile.
  const paymentUserData: any = useMemo(
    () =>
      activeRegistration ||
      (studentProfile
        ? studentProfile.status === "Complete"
          ? {
              ...studentProfile,
              isTopUp: true,
              originalWeeks: Number(studentProfile.weeksToCommit || 0),
              weeksToCommit: 1,
              reference: studentProfile.pendingPayment?.reference,
            }
          : {
              ...studentProfile,
              isTopUp: false,
              reference: studentProfile.pendingPayment?.reference,
            }
        : null),
    [activeRegistration, studentProfile],
  );

  return (
    <PaymentPageView
      onNavigate={navigateTo}
      selectedPath={paymentUserData?.path || selectedPath}
      userData={paymentUserData}
      onPaymentSuccess={completePayment}
    />
  );
};

const StudentDashboardPage = () => {
  const { studentProfile, navigateTo, logoutStudent, isDark, toggleTheme } = useApp();
  return (
    <StudentDashboard
      profile={studentProfile}
      onNavigate={navigateTo}
      onLogout={logoutStudent}
      isDark={isDark}
      onToggleTheme={toggleTheme}
    />
  );
};

const AdminDashboardPage = () => {
  const { navigateTo, logoutAdmin, adminSessionRemainingMs, isDark, toggleTheme } = useApp();
  return (
    <AdminDashboard
      onNavigate={navigateTo}
      onLogout={logoutAdmin}
      sessionRemainingMs={adminSessionRemainingMs}
      isDark={isDark}
      onToggleTheme={toggleTheme}
    />
  );
};

// ---------------------------------------------------------------------------
// Layout + routes
// ---------------------------------------------------------------------------

const AppShell: React.FC = () => {
  const location = useLocation();
  const {
    currentView,
    navigateTo,
    isDark,
    toggleTheme,
    isStudentLoggedIn,
    isAdminLoggedIn,
  } = useApp();

  const privateMeta = { noindex: true };
  useScrollToHash();
  useEffect(() => initAnalytics(), []);
  useEffect(() => syncAnalyticsRoute(location.pathname), [location.pathname]);
  // Signed-in admins get a full-screen app layout without the site chrome.
  const isAdminApp =
    isAdminLoggedIn &&
    location.pathname.startsWith("/admin") &&
    !location.pathname.startsWith("/admin/login");
  // Sign-up, checkout and the student area have their own slim header.
  const isStudentApp =
    location.pathname === "/register" || location.pathname.startsWith("/student");
  const hideSiteChrome = isAdminApp || isStudentApp;

  return (
    <div className="flex min-h-screen flex-col bg-white transition-colors dark:bg-slate-950">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:font-bold focus:text-blue-900 focus:shadow-lg"
      >
        Skip to content
      </a>

      {hideSiteChrome ? null : (
        <Header
          currentView={currentView}
          onNavigate={navigateTo}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          isStudentLoggedIn={isStudentLoggedIn}
        />
      )}

      <main id="main" className={hideSiteChrome ? "flex-grow" : "flex-grow pt-16 lg:pt-[76px]"}>
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<LoadingPanel />}>
            <Routes>
              <Route index element={<HomePage />} />

              {/* Public pages */}
              <Route
                path="courses"
                element={
                  <PageMeta
                    title="Courses"
                    description="Choose a learning path: Flutter mobile apps, web development & WordPress, or AI-assisted development. Live cohorts with a mentor."
                  >
                    <Curriculums onNavigate={navigateTo} />
                  </PageMeta>
                }
              />
              <Route
                path="courses/:courseSlug"
                element={<CourseDetail onNavigate={navigateTo} />}
              />
              <Route path="portfolio" element={<PortfolioPage />} />
              <Route path="portfolio/:slug" element={<ProjectPage />} />
              <Route path="about" element={<AboutPage />} />
              {/* Old /work links (shared case studies) go to the portfolio */}
              <Route path="work" element={<Navigate to="/portfolio" replace />} />
              <Route path="work/:slug" element={<WorkRedirect />} />
              <Route path="hire" element={<HirePage />} />
              <Route
                path="contact"
                element={
                  <PageMeta title="Contact" description="Questions about a course, payment or your account? Send us a message.">
                    <Contact />
                  </PageMeta>
                }
              />
              <Route path="privacy" element={<PageMeta title="Privacy Policy"><PrivacyPolicy /></PageMeta>} />
              <Route path="delete-account" element={<PageMeta title="Delete your account"><DeleteAccount /></PageMeta>} />
              <Route path="terms" element={<PageMeta title="Terms of Service"><TermsOfService /></PageMeta>} />
              <Route path="refund" element={<PageMeta title="Refund Policy"><RefundPolicy /></PageMeta>} />

              {/* Legacy course URLs */}
              <Route path="path-flutter" element={<Navigate to="/courses/flutter-mobile-app-development" replace />} />
              <Route path="path-web" element={<Navigate to="/courses/web-development-wordpress" replace />} />
              <Route path="path-ai" element={<Navigate to="/courses/ai-assisted-development" replace />} />

              {/* Sign-up and sign-in */}
              <Route
                path="register"
                element={
                  <PageMeta title="Create account" description="Create your CodeWithGideon account and join the next cohort.">
                    <CreateAccountRoute />
                  </PageMeta>
                }
              />
              <Route path="student/login" element={<PageMeta title="Student login" {...privateMeta}><StudentLoginPage /></PageMeta>} />
              <Route path="student/verify-email" element={<PageMeta title="Verify your email" {...privateMeta}><VerifyEmailPage /></PageMeta>} />
              <Route
                path="student/register"
                element={
                  <PageMeta title="Complete registration" {...privateMeta}>
                    <ContinueRegistrationRoute />
                  </PageMeta>
                }
              />

              {/* Student area */}
              <Route
                path="student/payment"
                element={
                  <PageMeta title="Payment" {...privateMeta}>
                    <RequireStudent>
                      <PaymentPage />
                    </RequireStudent>
                  </PageMeta>
                }
              />
              <Route path="student" element={<Navigate to="/student/dashboard" replace />} />
              <Route
                path="student/classes/:sessionId"
                element={
                  <PageMeta title="Class" {...privateMeta}>
                    <RequireStudent>
                      <StudentDashboardPage />
                    </RequireStudent>
                  </PageMeta>
                }
              />
              {STUDENT_SECTIONS.map((section) => (
                <Route
                  key={section}
                  path={`student/${section}`}
                  element={
                    <PageMeta title="My learning" {...privateMeta}>
                      <RequireStudent>
                        <StudentDashboardPage />
                      </RequireStudent>
                    </PageMeta>
                  }
                />
              ))}

              {/* Admin */}
              <Route
                path="admin/login"
                element={
                  <PageMeta title="Admin" {...privateMeta}>
                    <AdminLoginRoute />
                  </PageMeta>
                }
              />
              <Route
                path="admin/*"
                element={
                  <PageMeta title="Admin" {...privateMeta}>
                    <RequireAdmin>
                      <AdminDashboardPage />
                    </RequireAdmin>
                  </PageMeta>
                }
              />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {hideSiteChrome ? null : <Footer onNavigate={navigateTo} isAdminLoggedIn={isAdminLoggedIn} />}
    </div>
  );
};

const CreateAccountRoute = () => {
  const { navigateTo, loginStudentWithGoogle } = useApp();
  return <CreateAccountPage onNavigate={navigateTo} onGoogleAuth={loginStudentWithGoogle} />;
};

const ContinueRegistrationRoute = () => {
  const { navigateTo, selectedPath, loginStudentWithGoogle } = useApp();
  return (
    <DetailsPage
      onNavigate={navigateTo}
      selectedPath={selectedPath}
      onGoogleAuth={loginStudentWithGoogle}
    />
  );
};

const AdminLoginRoute = () => {
  const { navigateTo, loginAdmin } = useApp();
  return <AdminLogin onNavigate={navigateTo} onLogin={loginAdmin} />;
};

const App: React.FC = () => (
  <AppProvider>
    <AppShell />
  </AppProvider>
);

export default App;
