import { createBrowserRouter, Navigate } from 'react-router-dom';
import RootLayout from '@/components/layout/RootLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import HomePage from '@/pages/HomePage';
import NotFoundPage from '@/pages/NotFoundPage';
import ErrorPage from '@/pages/ErrorPage';

// Every page but Home loads when first opened.
const page =
  (load, name = 'default') =>
  async () => ({ Component: (await load())[name] });

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    // The layout itself failed: no navbar, so the error page brings its own <main>.
    errorElement: <ErrorPage standalone />,
    children: [
      {
        // A page failed: the error shows inside the layout, navbar and footer stay.
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', lazy: page(() => import('@/pages/LoginPage')) },
          { path: 'register', lazy: page(() => import('@/pages/RegisterPage')) },
          {
            path: 'register-partner',
            lazy: page(() => import('@/pages/RegisterPartnerPage')),
          },
          { path: 'search', lazy: page(() => import('@/pages/SearchResultsPage')) },
          { path: 'verify-email', lazy: page(() => import('@/pages/VerifyEmailPage')) },
          { path: 'privacy', lazy: page(() => import('@/pages/PrivacyPage')) },
          { path: 'forgot-password', lazy: page(() => import('@/pages/ForgotPasswordPage')) },
          { path: 'reset-password', lazy: page(() => import('@/pages/ResetPasswordPage')) },
          { path: 'plus', lazy: page(() => import('@/pages/PlusPage')) },
          {
            path: 'billing/cancelled',
            lazy: page(() => import('@/pages/BillingSuccessPage'), 'BillingCancelled'),
          },
          { path: 'shared/:token', lazy: page(() => import('@/pages/SharedTripPage')) },
          {
            element: <ProtectedRoute />,
            children: [
              { path: 'trips', lazy: page(() => import('@/pages/DashboardPage')) },
              { path: 'trips/:id', lazy: page(() => import('@/pages/TripPage')) },
              {
                path: 'compare',
                lazy: page(() => import('@/pages/ComparePage')),
              },
              { path: 'account', lazy: page(() => import('@/pages/AccountPage')) },
              { path: 'reports', lazy: page(() => import('@/pages/ReportsPage')) },
              { path: 'billing', lazy: page(() => import('@/pages/BillingPage')) },
              { path: 'billing/success', lazy: page(() => import('@/pages/BillingSuccessPage')) },
              { path: 'profile', element: <Navigate to="/account" replace /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
