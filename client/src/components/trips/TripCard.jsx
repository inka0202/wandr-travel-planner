import { Link } from 'react-router-dom';
import { MapPin, Calendar } from 'lucide-react';
import { useCallback, useState } from 'react';
import clsx from 'clsx';
import DeleteTripDialog from '@/components/trips/DeleteTripDialog';
import { Menu } from '@/components/ui/Menu';
import { fmtRange } from '@/lib/dates';
import { MESSAGES } from '@/lib/messages';
import { roleLabel } from '@/lib/sharing';
import { unreadLabel } from '@/lib/chat';
import { useAuth } from '@/contexts/AuthContext';

// onMove only when the page offers folders; select only while picking trips to compare.
// unavailable: offline and no copy on this device.
export default function TripCard({ trip, onDeleted, onMove, offline, select, unavailable }) {
  const [confirming, setConfirming] = useState(false);
  const { plan } = useAuth();
  const maxUnread = plan?.fixed.chatUnreadMax;
  const handleDeleted = useCallback(() => onDeleted?.(trip._id), [onDeleted, trip._id]);
  const isOwner = trip.role === 'owner';
  const menuItems = [
    onMove && { label: MESSAGES.MOVE_TO_FOLDER, onSelect: () => onMove(trip), disabled: offline },
    isOwner && {
      label: MESSAGES.DELETE_TRIP,
      onSelect: () => setConfirming(true),
      disabled: offline,
      danger: true,
    },
  ].filter(Boolean);

  return (
    <article
      className={clsx(
        'flex flex-col rounded-2xl bg-white shadow-card',
        unavailable && 'opacity-60',
        select?.checked && 'ring-2 ring-orange-600',
      )}
    >
      {/* Visual band — gradient placeholder */}
      <div className="relative h-32 overflow-hidden rounded-t-2xl bg-gradient-to-br from-navy-700 to-navy-900">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,_rgba(230,126,34,0.4),_transparent_60%)]" />
        {select && (
          <label className="absolute left-1 top-1 z-10 flex h-11 w-11 items-center justify-center">
            <input
              type="checkbox"
              className="size-5 rounded border-navy-300 text-orange-600 focus:ring-orange-600"
              aria-label={trip.title || trip.destination.name}
              aria-describedby={select.disabled ? select.describedBy : undefined}
              checked={select.checked}
              disabled={select.disabled}
              onChange={select.onToggle}
            />
          </label>
        )}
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
          {unavailable ? (
            <p className="text-sm text-navy-700">{MESSAGES.M82a}</p>
          ) : (
            <Link
              to={`/trips/${trip._id}`}
              className="text-sm font-medium text-orange-700 hover:text-orange-800"
            >
              View trip →
            </Link>
          )}
          {menuItems.length > 0 && (
            <Menu label={MESSAGES.TRIP_ACTIONS} items={menuItems} className="-mr-2" />
          )}
        </div>
      </div>
      {isOwner && (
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
