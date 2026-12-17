import { useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { updateTrip } from '@/api/trips';
import TripMap from '@/components/map/TripMap';
import AttractionEditList from '@/components/trips/AttractionEditList';
import AddAttractionsPanel from '@/components/trips/AddAttractionsPanel';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField } from '@/components/ui/FormField';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { addDaysISO } from '@/lib/dates';
import { setUnsavedEdits } from '@/lib/unsavedEdits';
import {
  addMany,
  editStateFrom,
  isDirty,
  tripEditReducer,
  updatePayload,
  validateEdit,
} from '@/lib/tripEdit';

const DENIED = new Set(['TRIP_VIEWER_READ_ONLY', 'TRIP_FROZEN', 'TRIP_OVER_FREE_LIMIT']);
const codeOf = (err) => err?.response?.data?.error?.code;

export default function TripEditor({
  trip,
  remoteVersion,
  limits,
  onSaved,
  onCancel,
  onReload,
  onGone,
  onDenied,
  apiRef,
  onDraftXids,
}) {
  const original = useMemo(() => editStateFrom(trip), [trip]);
  const [state, dispatch] = useReducer(tripEditReducer, original);

  // The assistant adds its suggestions to this draft while the trip is being edited.
  const stateRef = useRef(state);
  stateRef.current = state;
  useImperativeHandle(
    apiRef,
    () => ({
      addAttractions: (places) => {
        const result = addMany(stateRef.current, places, limits.attractionsPerTrip);
        if (result.added) dispatch({ type: 'addMany', places, max: limits.attractionsPerTrip });
        return result;
      },
    }),
    [limits.attractionsPerTrip],
  );
  useEffect(() => {
    onDraftXids?.(new Set(state.attractions.map((a) => a.xid)));
  }, [state.attractions, onDraftXids]);
  const dirty = isDirty(state, original);
  // Holds back the new-version prompt.
  useEffect(() => {
    setUnsavedEdits(dirty);
    return () => setUnsavedEdits(false);
  }, [dirty]);
  const errors = validateEdit(state, original, limits);
  const hasErrors = Object.keys(errors).length > 0;

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [confirm, setConfirm] = useState(null);

  // Read by the blocker at navigation time; `leaving` lets our own redirects through.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !leaving.current && dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (field) => (event) => dispatch({ type: 'set', field, value: event.target.value });

  const save = async () => {
    if (saving) return;
    if (!navigator.onLine) {
      setSaveError(MESSAGES.M49a);
      return;
    }
    setSaving(true);
    setSaveError(null);
    setConflict(false);
    try {
      const saved = await updateTrip(trip._id, updatePayload(state, trip.version));
      leaving.current = true;
      onSaved(saved);
    } catch (err) {
      const code = codeOf(err);
      if (code === 'TRIP_NOT_FOUND') {
        leaving.current = true;
        onGone();
        return;
      }
      if (DENIED.has(code)) {
        onDenied();
        return;
      }
      setConflict(code === 'TRIP_VERSION_CONFLICT');
      setSaveError(errorMessage(err, { on: 'editTrip' }));
    } finally {
      setSaving(false);
    }
  };

  const confirmIfDirty = (then) => (dirty ? setConfirm(() => then) : then());

  const notesLength = state.notes.trim().length;
  const showCounter = notesLength >= limits.tripNotesMaxChars * 0.9;

  return (
    <div className="container grid grid-cols-1 gap-6 pb-28 pt-8 lg:grid-cols-[1fr_1.2fr] lg:pb-8">
      <div className="order-2 space-y-6 lg:order-1">
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-navy-100 bg-white px-4 py-3 shadow-lift lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 flex-1 lg:flex-none"
            onClick={() => confirmIfDirty(onCancel)}
            disabled={saving}
          >
            {MESSAGES.CANCEL}
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1 lg:flex-none"
            onClick={save}
            disabled={!dirty || hasErrors || saving}
          >
            {saving ? 'Saving…' : MESSAGES.SAVE_CHANGES}
          </Button>
        </div>

        {remoteVersion > trip.version && !conflict && !saving && (
          <div
            role="status"
            className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-navy-800"
          >
            <p>{MESSAGES.M47}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2 min-h-11"
              onClick={() => confirmIfDirty(onReload)}
            >
              {MESSAGES.RELOAD}
            </Button>
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <p>{saveError}</p>
            {conflict && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-2 min-h-11"
                onClick={() => confirmIfDirty(onReload)}
              >
                {MESSAGES.RELOAD}
              </Button>
            )}
          </div>
        )}

        <FormField
          label="Title"
          name="trip-title"
          placeholder="Trip title"
          value={state.title}
          onChange={set('title')}
          error={errors.title}
        />

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-navy-700">Dates</legend>
          <div className="grid grid-cols-2 gap-3">
            <FormField
              label="Start"
              name="trip-start"
              type="date"
              value={state.startDate ?? ''}
              onChange={set('startDate')}
              aria-describedby={errors.dates ? 'trip-dates-error' : undefined}
            />
            <FormField
              label="End"
              name="trip-end"
              type="date"
              value={state.endDate ?? ''}
              min={state.startDate || undefined}
              max={
                state.startDate
                  ? addDaysISO(state.startDate, limits.tripMaxDays - 1) || undefined
                  : undefined
              }
              onChange={set('endDate')}
              aria-describedby={errors.dates ? 'trip-dates-error' : undefined}
            />
          </div>
          {errors.dates && (
            <p id="trip-dates-error" role="alert" className="text-sm text-red-600">
              {errors.dates}
            </p>
          )}
        </fieldset>

        <div>
          <p className="text-sm font-medium text-navy-700">Destination</p>
          <p className="flex items-center gap-2 text-navy-900">
            <Lock size={14} aria-hidden="true" className="text-navy-400" />
            {trip.destination.name}
            {trip.destination.country && `, ${trip.destination.country}`}
          </p>
          <p className="text-xs text-navy-500">{MESSAGES.DESTINATION_LOCKED}</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="trip-notes" className="block text-sm font-medium text-navy-700">
            Notes
          </label>
          <textarea
            id="trip-notes"
            rows={4}
            placeholder="Add notes for this trip"
            value={state.notes}
            onChange={set('notes')}
            aria-invalid={!!errors.notes}
            aria-describedby={errors.notes ? 'trip-notes-error' : undefined}
            className="block w-full rounded-lg border-navy-200 shadow-soft focus:border-orange-600 focus:ring-orange-600"
          />
          {showCounter && (
            <p className="text-right text-xs text-navy-500">
              {notesLength}/{limits.tripNotesMaxChars.toLocaleString('en-US')}
            </p>
          )}
          {errors.notes && (
            <p id="trip-notes-error" role="alert" className="text-sm text-red-600">
              {errors.notes}
            </p>
          )}
        </div>

        <section className="space-y-3">
          <h2 className="font-serif text-2xl text-navy-900">
            Attractions ({state.attractions.length})
          </h2>
          <AttractionEditList
            attractions={state.attractions}
            onMove={(from, to) => dispatch({ type: 'move', from, to })}
            onRemove={(xid) => dispatch({ type: 'remove', xid })}
          />
          <AddAttractionsPanel
            destination={trip.destination}
            start={state.startDate}
            end={state.endDate}
            datesValid={!errors.dates && !errors.datesMissing}
            draft={state.attractions}
            max={limits.attractionsPerTrip}
            onAdd={(attraction) =>
              dispatch({ type: 'add', attraction, max: limits.attractionsPerTrip })
            }
          />
        </section>
      </div>

      <div className="order-1 lg:order-2">
        <div className="h-[40vh] lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
          <TripMap
            center={[trip.destination.latitude, trip.destination.longitude]}
            attractions={state.attractions}
            numbered
          />
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={MESSAGES.DISCARD_TITLE}
        text={MESSAGES.M48}
        confirmLabel={MESSAGES.DISCARD}
        cancelLabel={MESSAGES.KEEP_EDITING}
        onConfirm={() => {
          const then = confirm;
          setConfirm(null);
          then();
        }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={MESSAGES.LEAVE_TITLE}
        text={MESSAGES.M48a}
        confirmLabel={MESSAGES.LEAVE}
        cancelLabel={MESSAGES.KEEP_EDITING}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </div>
  );
}
