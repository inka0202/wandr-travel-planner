import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import SearchBar from '@/components/search/SearchBar';
import { DraftBanner } from '@/components/trips/DraftBanner';
import { PartnerNoSearch } from '@/components/reports/PartnerNoSearch';

export default function HomePage() {
  // Set by the delete-account dialog.
  const notice = useLocation().state?.notice;
  const partner = useAuth().user?.accountType === 'partner';

  return (
    <>
      {notice && (
        <div className="container pt-6">
          <p
            role="status"
            className="rounded-lg border border-navy-200 bg-white p-4 text-navy-800 shadow-soft"
          >
            {notice}
          </p>
        </div>
      )}
      <div className="container">
        <DraftBanner className="mx-auto mt-6 max-w-4xl" />
      </div>
      {/* Hero */}
      <section className="container py-16 sm:py-24">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <h1 className="mb-4 font-serif text-4xl leading-tight text-navy-900 sm:text-6xl">
            Plan your next escape.
          </h1>
          <p className="text-lg text-navy-600">
            See the weather, discover what&apos;s nearby, and save the trips you&apos;ll actually
            take.
          </p>
        </div>
        <div className="mx-auto max-w-4xl">
          {partner ? <PartnerNoSearch /> : <SearchBar variant="hero" />}
        </div>
      </section>

      {/* Feature explainer */}
      <section className="container py-16">
        <div className="grid gap-8 text-center sm:grid-cols-3">
          <Feature
            title="Live weather"
            body="Current conditions and a 7-day forecast for any destination."
          />
          <Feature
            title="Nearby attractions"
            body="Hand-picked sights mapped to where you'll actually be."
          />
          <Feature
            title="Save your trips"
            body="Build a collection. Come back to your plans anytime."
          />
        </div>
      </section>
    </>
  );
}

function Feature({ title, body }) {
  return (
    <div>
      <h3 className="mb-2 font-serif text-xl text-navy-900">{title}</h3>
      <p className="text-navy-600">{body}</p>
    </div>
  );
}
