import { Link } from 'react-router-dom';
import { MapPin, Calendar, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import DeleteTripDialog from '@/components/trips/DeleteTripDialog';
import { fmtRange } from '@/lib/dates';
import { MESSAGES } from '@/lib/messages';
import { roleLabel } from '@/lib/sharing';
import { unreadLabel } from '@/lib/chat';
import { useAuth } from '@/contexts/AuthContext';

export default function TripCard({ trip, onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const { plan } = useAuth();
  const maxUnread = plan?.fixed.chatUnreadMax;
  const handleDeleted = useCallback(() => onDeleted?.(trip._id), [onDeleted, trip._id]);

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-card">
      {/* Visual band — gradient placeholder */}
      <div className="relative h-32 bg-gradient-to-br from-navy-700 to-navy-900">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,_rgba(230,126,34,0.4),_transparent_60%)]" />
        <div className="relative flex h-full items-end p-4">
          <h3 className="font-serif text-2xl leading-tight text-cream">{trip.destination.name}</h3>
        </div>
        <div className="absolute right-3 top-3 flex gap-1.5">
          {trip.unread > 0 && maxUnread && (
            <span className="rounded-full bg-cream px-2 py-0.5 text-xs font-semibold text-navy-900">
              {MESSAGES.CHAT_NEW_BADGE(unreadLabel(trip.unread, maxUnread))}
            </span>
          )}
          {trip.isNew && (
            <span className="rounded-full bg-orange-500 px-2 py-0.5 text-xs font-semibold text-navy-900">
              {MESSAGES.NEW_BADGE}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        {trip.role !== 'owner' && (
          <p className="truncate text-xs font-medium text-navy-700">
            {MESSAGES.SHARED_BY(trip.ownerName || MESSAGES.OWNER_NO_NAME)} · {roleLabel(trip.role)}
          </p>
        )}
        {trip.destination.country && (
          <p className="flex items-center gap-1 text-xs text-navy-500">
            <MapPin size={12} /> {trip.destination.country}
          </p>
        )}
        <p className="flex items-center gap-1 text-sm text-navy-700">
          <Calendar size={14} className="text-navy-400" />
          {fmtRange(trip.startDate, trip.endDate)}
        </p>
        <p className="text-xs text-navy-500">
          {trip.savedAttractions?.length || 0} saved attraction
          {trip.savedAttractions?.length === 1 ? '' : 's'}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <Link
            to={`/trips/${trip._id}`}
            className="text-sm font-medium text-orange-700 hover:text-orange-800"
          >
            View trip →
          </Link>
          {trip.role === 'owner' && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label={MESSAGES.DELETE_TRIP}
              className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-navy-400 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>
      {trip.role === 'owner' && (
        <DeleteTripDialog
          trip={trip}
          open={confirming}
          onClose={() => setConfirming(false)}
          onDeleted={handleDeleted}
        />
      )}
    </article>
  );
}
