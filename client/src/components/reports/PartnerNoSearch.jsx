import { Link } from 'react-router-dom';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { MESSAGES } from '@/lib/messages';

export function PartnerNoSearch() {
  return (
    <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-card">
      <p className="mb-6 text-navy-800">{MESSAGES.M93}</p>
      <Link to="/reports" className={buttonClasses({ variant: 'primary' })}>
        {MESSAGES.GO_TO_REPORTS}
      </Link>
    </div>
  );
}
