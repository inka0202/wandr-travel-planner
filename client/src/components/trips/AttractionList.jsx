import { RatingControls } from '@/components/ratings/RatingControls';
import { MESSAGES } from '@/lib/messages';

export function AttractionList({ attractions }) {
  return (
    <section>
      <h2 className="mb-3 font-serif text-2xl text-navy-900">Attractions ({attractions.length})</h2>
      {attractions.length === 0 ? (
        <p className="text-navy-500">{MESSAGES.NO_ATTRACTIONS_YET}</p>
      ) : (
        <ol className="space-y-3">
          {attractions.map((a, i) => (
            <li key={a.xid} className="flex gap-3 rounded-xl bg-white p-4 shadow-soft">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-navy-900"
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <h3 className="font-serif text-lg text-navy-900">{a.name}</h3>
                {a.kind && <p className="text-sm capitalize text-navy-500">{a.kind}</p>}
                <RatingControls attraction={a} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
