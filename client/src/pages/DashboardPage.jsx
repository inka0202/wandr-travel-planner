import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { useFetch } from '@/hooks/useFetch';
import { useOnline } from '@/hooks/useOnline';
import { listTrips } from '@/api/trips';
import { deleteFolder } from '@/api/folders';
import { loadFolders, loadTrips } from '@/api/offline';
import { formatDateTime } from '@/lib/dates';
import { useAuth } from '@/contexts/AuthContext';
import TripCard from '@/components/trips/TripCard';
import { DraftBanner } from '@/components/trips/DraftBanner';
import { DowngradeBanner } from '@/components/billing/DowngradeBanner';
import { FolderSection } from '@/components/folders/FolderSection';
import { FolderNameDialog } from '@/components/folders/FolderNameDialog';
import { MoveToFolderDialog } from '@/components/folders/MoveToFolderDialog';
import { NewFolderButton } from '@/components/folders/NewFolderButton';
import { CompareButton } from '@/components/compare/CompareButton';
import { SelectionBar } from '@/components/compare/SelectionBar';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { Toast } from '@/components/ui/Toast';
import { groupTrips, readCollapsed, UNSORTED_KEY, writeCollapsed } from '@/lib/folders';
import { errorMessage, MESSAGES } from '@/lib/messages';
import { selectionFrom } from '@/lib/compare';

const noFolders = async () => [];

function TripGrid({ trips, onDeleted, onMove, offline, selectFor, savedIds }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {trips.map((trip) => (
        <TripCard
          key={trip._id}
          trip={trip}
          onDeleted={onDeleted}
          onMove={onMove}
          offline={offline}
          select={selectFor?.(trip)}
          unavailable={Boolean(savedIds && !savedIds.has(trip._id))}
        />
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { user, plan } = useAuth();
  const foldersOn = Boolean(plan?.limits.folders);
  const online = useOnline();

  // A plan change (upgrade, downgrade) reloads both, so folders come and go without a logout.
  const userId = user?._id;
  const { data, isLoading, error, refetch } = useFetch(
    () => loadTrips(userId),
    [foldersOn, userId],
  );
  const folderFetch = useFetch(foldersOn ? () => loadFolders(userId) : noFolders, [
    foldersOn,
    userId,
  ]);
  const refetchFolders = folderFetch.refetch;
  const [trips, setTrips] = useState([]);
  const [folders, setFolders] = useState([]);

  useEffect(() => {
    if (data) setTrips(data.trips);
  }, [data]);
  const savedAt = data?.savedAt ?? null;
  const savedIds = data?.savedIds ?? null;
  useEffect(() => {
    if (folderFetch.data) setFolders(folderFetch.data);
  }, [folderFetch.data]);

  // Chat counters update when the tab comes back, without the loading skeleton.
  useEffect(() => {
    let ignore = false;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      listTrips()
        .then((fresh) => !ignore && setTrips(fresh))
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ignore = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const location = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState(location.state?.toast ?? null);
  const hideToast = useCallback(() => setToast(null), []);

  // Shown once: a reload or Back must not bring it back.
  useEffect(() => {
    if (location.state?.toast) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const handleDeleted = useCallback((id) => {
    setTrips((current) => current.filter((t) => t._id !== id));
    setToast(MESSAGES.TRIP_DELETED);
  }, []);

  const [collapsed, setCollapsed] = useState(() => readCollapsed(user?._id));
  const toggle = (key) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeCollapsed(user?._id, next);
      return next;
    });

  // null or { kind: 'create' | 'rename' | 'move' | 'delete', folder?, trip?, count? }
  const [dialog, setDialog] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const closeDialog = useCallback(() => setDialog(null), []);
  const openMove = useCallback((trip) => setDialog({ kind: 'move', trip }), []);

  const reload = useCallback(
    (message) => {
      setDialog(null);
      setToast(message);
      refetch();
      refetchFolders();
    },
    [refetch, refetchFolders],
  );

  const created = (folder) => {
    setFolders((current) => [...current, folder]);
    setDialog(null);
    setToast(MESSAGES.FOLDER_CREATED);
  };

  const renamed = (folder) => {
    setFolders((current) => current.map((f) => (f._id === folder._id ? folder : f)));
    setDialog(null);
    setToast(MESSAGES.FOLDER_RENAMED);
  };

  const moved = (tripId, folderId) => {
    setTrips((current) => current.map((t) => (t._id === tripId ? { ...t, folderId } : t)));
    setDialog(null);
    setToast(MESSAGES.TRIP_MOVED);
  };

  const removeFolder = async (folder) => {
    setDeleting(true);
    try {
      await deleteFolder(folder._id);
      setFolders((current) => current.filter((f) => f._id !== folder._id));
      setTrips((current) =>
        current.map((t) => (t.folderId === folder._id ? { ...t, folderId: null } : t)),
      );
      setDialog(null);
      setToast(MESSAGES.FOLDER_DELETED);
    } catch (err) {
      reload(errorMessage(err, { on: 'folders' }));
    } finally {
      setDeleting(false);
    }
  };

  const askDelete = (folder, count) => {
    if (count === 0) removeFolder(folder);
    else setDialog({ kind: 'delete', folder, count });
  };

  const ready = !isLoading && !error;

  const [params] = useSearchParams();
  const compareRange = plan?.limits.compare ?? null;
  const maxHintId = useId();
  const selected =
    compareRange && ready
      ? selectionFrom(
          params,
          trips.map((t) => t._id),
        )
      : null;
  // Plain commas in the address (setSearchParams would write %2C).
  const pick = (ids) => navigate(`?select=1&trips=${ids.join(',')}`, { replace: true });
  const toggleSelected = (id) =>
    pick(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const selectFor =
    selected &&
    ((trip) => {
      const checked = selected.includes(trip._id);
      return {
        checked,
        disabled: !checked && selected.length >= compareRange.max,
        describedBy: maxHintId,
        onToggle: () => toggleSelected(trip._id),
      };
    });
  const showSections = foldersOn && folders.length > 0;
  const { sections, unsorted } = groupTrips(trips, showSections ? folders : []);
  const offline = !online || Boolean(savedAt);
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) {
      refetch();
      refetchFolders();
    }
    wasOnline.current = online;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  return (
    <div className={selected ? 'container pb-36 pt-10' : 'container py-10'}>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl text-navy-900 sm:text-4xl">Your trips</h1>
        {/* Top-aligned: the hint under Compare must not lift it above the other buttons. */}
        <div className="flex flex-wrap items-start gap-3">
          {!selected && (
            <CompareButton
              tripCount={ready ? trips.length : 0}
              onStart={() => navigate('?select=1')}
              disabled={offline}
            />
          )}
          <NewFolderButton onCreate={() => setDialog({ kind: 'create' })} disabled={offline} />
          <Link to="/" className={buttonClasses({ variant: 'primary', className: 'min-h-11' })}>
            <Plus size={16} /> New trip
          </Link>
        </div>
      </div>
      {savedAt && (
        <p className="-mt-6 mb-6 text-sm text-navy-700">
          {MESSAGES.SAVED_ON_DEVICE(formatDateTime(savedAt))}
        </p>
      )}
      {foldersOn && offline && (
        <p role="status" className="-mt-4 mb-6 text-sm text-navy-700">
          {MESSAGES.OFFLINE}
        </p>
      )}
      <DowngradeBanner className="mb-8" />
      <DraftBanner className="mb-8" />

      {isLoading && (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-white shadow-card" />
          ))}
        </div>
      )}

      {error && (
        <div className="py-12 text-center">
          <p className="mb-4 text-red-700">{MESSAGES.TRIPS_LOAD_FAILED}</p>
          <Button variant="secondary" onClick={refetch}>
            {MESSAGES.TRY_AGAIN}
          </Button>
        </div>
      )}

      {ready && trips.length === 0 && !showSections && (
        <div className="mx-auto max-w-md py-16 text-center">
          <h2 className="mb-2 font-serif text-xl text-navy-900">No trips yet</h2>
          <p className="mb-6 text-navy-500">
            Start by searching for a destination — you can save trips you like and come back to them
            anytime.
          </p>
          <Link to="/" className={buttonClasses({ variant: 'primary' })}>
            Plan your first trip
          </Link>
        </div>
      )}

      {ready && !showSections && trips.length > 0 && (
        <TripGrid
          trips={trips}
          onDeleted={handleDeleted}
          onMove={foldersOn ? openMove : undefined}
          offline={offline}
          selectFor={selectFor}
          savedIds={savedIds}
        />
      )}

      {ready && showSections && (
        <>
          {sections.map(({ folder, trips: inFolder }) => (
            <FolderSection
              key={folder._id}
              title={folder.name}
              count={inFolder.length}
              collapsed={collapsed.has(folder._id)}
              onToggle={() => toggle(folder._id)}
              menuItems={[
                {
                  label: MESSAGES.RENAME,
                  onSelect: () => setDialog({ kind: 'rename', folder }),
                  disabled: offline,
                },
                {
                  label: MESSAGES.DELETE_FOLDER,
                  onSelect: () => askDelete(folder, inFolder.length),
                  disabled: offline || deleting,
                  danger: true,
                },
              ]}
            >
              {inFolder.length ? (
                <TripGrid
                  trips={inFolder}
                  onDeleted={handleDeleted}
                  onMove={openMove}
                  offline={offline}
                  selectFor={selectFor}
                  savedIds={savedIds}
                />
              ) : (
                <p className="text-navy-500">{MESSAGES.FOLDER_EMPTY}</p>
              )}
            </FolderSection>
          ))}
          {unsorted.length > 0 && (
            <FolderSection
              title={MESSAGES.UNSORTED}
              count={unsorted.length}
              collapsed={collapsed.has(UNSORTED_KEY)}
              onToggle={() => toggle(UNSORTED_KEY)}
            >
              <TripGrid
                trips={unsorted}
                onDeleted={handleDeleted}
                onMove={openMove}
                offline={offline}
                selectFor={selectFor}
                savedIds={savedIds}
              />
            </FolderSection>
          )}
        </>
      )}

      {(dialog?.kind === 'create' || dialog?.kind === 'rename') && (
        <FolderNameDialog
          folder={dialog.folder}
          onClose={closeDialog}
          onSaved={dialog.kind === 'create' ? created : renamed}
          onGone={reload}
        />
      )}
      {dialog?.kind === 'move' && (
        <MoveToFolderDialog
          trip={dialog.trip}
          folders={folders}
          onClose={closeDialog}
          onMoved={moved}
          onFolderCreated={(folder) => setFolders((current) => [...current, folder])}
          onGone={reload}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={MESSAGES.DELETE_FOLDER_TITLE}
        text={dialog?.kind === 'delete' ? MESSAGES.M76(dialog.count) : ''}
        confirmLabel={MESSAGES.DELETE_FOLDER}
        cancelLabel={MESSAGES.CANCEL}
        onConfirm={() => removeFolder(dialog.folder)}
        onCancel={closeDialog}
        busy={deleting || offline}
      />
      {selected && (
        <SelectionBar
          count={selected.length}
          range={compareRange}
          maxHintId={maxHintId}
          onCompare={() => navigate(`/compare?trips=${selected.join(',')}`)}
          onCancel={() => navigate('/trips', { replace: true })}
        />
      )}
      <Toast message={toast} onDone={hideToast} />
    </div>
  );
}
