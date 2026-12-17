import { Link, Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import VerifyBanner from './VerifyBanner';
import OfflineBanner from './OfflineBanner';
import UpdatePrompt from './UpdatePrompt';
import TermsModal from '@/components/auth/TermsModal';
import PaymentFailedBanner from '@/components/billing/PaymentFailedBanner';
import CheckoutCancelledToast from '@/components/billing/CheckoutCancelledToast';
import { UpgradeProvider } from '@/contexts/UpgradeContext';
import { MESSAGES } from '@/lib/messages';

export default function RootLayout() {
  return (
    <UpgradeProvider>
      <div className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-navy-800 focus:shadow-card"
        >
          Skip to main content
        </a>
        <Navbar />
        <OfflineBanner />
        <VerifyBanner />
        <PaymentFailedBanner />
        <TermsModal />
        <CheckoutCancelledToast />
        <UpdatePrompt />
        <main id="main" className="flex-1">
          <Outlet />
        </main>
        <footer className="border-t border-navy-100 bg-navy-900 py-8 text-center text-sm text-navy-300">
          <div className="container space-y-2">
            <p>© {new Date().getFullYear()} Wandr. All rights reserved.</p>
            <Link to="/privacy" className="underline hover:text-white">
              {MESSAGES.PRIVACY_POLICY}
            </Link>
          </div>
        </footer>
      </div>
    </UpgradeProvider>
  );
}
