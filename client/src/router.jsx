import { createBrowserRouter, Navigate } from 'react-router-dom';
import RootLayout from '@/components/layout/RootLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import HomePage from '@/pages/HomePage';
import LoginPage from '@/pages/LoginPage';
import RegisterPage from '@/pages/RegisterPage';
import SearchResultsPage from '@/pages/SearchResultsPage';
import DashboardPage from '@/pages/DashboardPage';
import TripPage from '@/pages/TripPage';
import AccountPage from '@/pages/AccountPage';
import VerifyEmailPage from '@/pages/VerifyEmailPage';
import PrivacyPage from '@/pages/PrivacyPage';
import ForgotPasswordPage from '@/pages/ForgotPasswordPage';
import ResetPasswordPage from '@/pages/ResetPasswordPage';
import NotFoundPage from '@/pages/NotFoundPage';
import PlusPage from '@/pages/PlusPage';
import BillingPage from '@/pages/BillingPage';
import BillingSuccessPage, { BillingCancelled } from '@/pages/BillingSuccessPage';
import ErrorPage from '@/pages/ErrorPage';
import SharedTripPage from '@/pages/SharedTripPage';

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
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'search', element: <SearchResultsPage /> },
          { path: 'verify-email', element: <VerifyEmailPage /> },
          { path: 'privacy', element: <PrivacyPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'plus', element: <PlusPage /> },
          { path: 'billing/cancelled', element: <BillingCancelled /> },
          { path: 'shared/:token', element: <SharedTripPage /> },
          {
            element: <ProtectedRoute />,
            children: [
              { path: 'trips', element: <DashboardPage /> },
              { path: 'trips/:id', element: <TripPage /> },
              {
                path: 'compare',
                lazy: async () => ({ Component: (await import('@/pages/ComparePage')).default }),
              },
              { path: 'account', element: <AccountPage /> },
              { path: 'billing', element: <BillingPage /> },
              { path: 'billing/success', element: <BillingSuccessPage /> },
              { path: 'profile', element: <Navigate to="/account" replace /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
