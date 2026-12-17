import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { MESSAGES } from '@/lib/messages';
import { InstallButton } from '@/components/install/InstallButton';

export default function Navbar() {
  const { user, plan, isLoading, logout } = useAuth();
  const partner = user?.accountType === 'partner';
  const showPlus = !isLoading && (!user || plan?.key === 'free');
  const linkClass = ({ isActive }) =>
    `text-sm font-medium ${isActive ? 'text-orange-700' : 'text-navy-600 hover:text-navy-900'}`;
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-navy-100 bg-cream/90 backdrop-blur">
      <nav className="container flex h-16 items-center justify-between gap-3">
        <Link to="/" className="font-serif text-xl text-navy-900 sm:text-2xl">
          Wandr
        </Link>

        <div className="flex items-center gap-2 whitespace-nowrap sm:gap-4">
          <InstallButton compact />
          {showPlus && (
            // Too wide next to the account links on phones: there the Account page offers it.
            <NavLink
              to="/plus"
              className={({ isActive }) =>
                `${user ? 'hidden sm:inline' : ''} text-sm font-medium ${isActive ? 'text-orange-700' : 'text-navy-600 hover:text-navy-900'}`
              }
            >
              {MESSAGES.PLUS_TITLE}
            </NavLink>
          )}
          {!isLoading && user && (
            <>
              {partner ? (
                <NavLink to="/reports" className={linkClass}>
                  {MESSAGES.REPORTS}
                </NavLink>
              ) : (
                <NavLink to="/trips" className={linkClass}>
                  My trips
                </NavLink>
              )}
              <NavLink
                to="/account"
                className={({ isActive }) =>
                  `max-w-[8rem] truncate sm:max-w-[14rem] ${linkClass({ isActive })}`
                }
              >
                {(partner ? user.organisationName : user.displayName) || MESSAGES.ACCOUNT_TITLE}
              </NavLink>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                Log out
              </Button>
            </>
          )}

          {!isLoading && !user && (
            <>
              <Link to="/login" className="text-sm font-medium text-navy-600 hover:text-navy-900">
                Log in
              </Link>
              <Link to="/register" className={buttonClasses({ size: 'sm' })}>
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
