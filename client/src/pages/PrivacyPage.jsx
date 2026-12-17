import { MESSAGES } from '@/lib/messages';

const LAST_UPDATED = 'December 14, 2026';

function Section({ title, children }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 font-serif text-2xl text-navy-900">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

// Draft for review. Plain page: no login, and never the terms modal.
export default function PrivacyPage() {
  return (
    <article className="container max-w-3xl py-12 text-navy-700">
      <h1 className="mb-2 font-serif text-4xl text-navy-900">{MESSAGES.PRIVACY_POLICY}</h1>
      <p className="mb-10 text-sm text-navy-500">Last updated: {LAST_UPDATED}</p>

      <Section title="Who runs Wandr">
        <p>
          Wandr is a student engineering project at WAB Wrocław. It is not a registered business.
        </p>
      </Section>

      <Section title="What we store and why">
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Your account:</strong> email address, display name, a hash of your password
            (never the password itself), your plan and whether your email is confirmed. We need
            these to run your account.
          </li>
          <li>
            <strong>Your trips:</strong> trips, folders, saved attractions and notes. This is the
            service itself.
          </li>
          <li>
            <strong>Ratings and reviews</strong> you write. Other users see them.
          </li>
          <li>
            <strong>Group chat and AI assistant messages</strong> in your trips.
          </li>
          <li>
            <strong>Daily search counters:</strong> your user ID, or for guests a keyed hash of the
            IP address (never the IP itself), with the place and dates searched. They keep the daily
            limits fair.
          </li>
          <li>
            <strong>An anonymous search log:</strong> destination, search date and travel dates,
            with no user ID and no IP address. We use it for trend reports.
          </li>
          <li>
            <strong>Abuse protection:</strong> short-lived counters per hashed IP address that stop
            too many requests in a short time.
          </li>
          <li>
            <strong>Server logs</strong> for fixing problems.
          </li>
          <li>
            <strong>Forecast alerts:</strong> your browser&apos;s push subscription, if you allow
            notifications.
          </li>
          <li>
            <strong>Billing:</strong> Stripe customer and subscription IDs and your plan history,
            and for partners their placement payments and refunds. We never see or store card
            details.
          </li>
        </ul>
        <p>
          We use your data to provide the service you signed up for. Search counters, abuse
          protection and server logs rely on our legitimate interest in keeping Wandr fair and
          working. Push notifications rely on the permission you give in your browser.
        </p>
      </Section>

      <Section title="Who else receives data">
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Vercel</strong> (hosts this website) and <strong>Render</strong> (hosts our
            server): your IP address and request data while serving pages and the API.
          </li>
          <li>
            <strong>MongoDB Atlas:</strong> our database, so everything we store.
          </li>
          <li>
            <strong>Open-Meteo:</strong> your browser asks it for the forecast directly, so it
            receives your IP address and the destination&apos;s coordinates. Our server also sends
            it the place names you search for, with no data about you. Open-Meteo deletes its logs
            after 90 days.
          </li>
          <li>
            <strong>OpenStreetMap</strong> map servers: your IP address and the map area you view.
          </li>
          <li>
            <strong>OpenTripMap:</strong> coordinates only, with no data about you.
          </li>
          <li>
            <strong>Google Gemini:</strong> for the AI assistant, the trip&apos;s destination, dates
            and forecast, and the text of your messages to the assistant.
          </li>
          <li>
            <strong>Brevo</strong> sends our emails: your email address and the email&apos;s
            content. Links in our emails go through a Brevo redirect address before they open Wandr.
          </li>
          <li>
            <strong>Stripe</strong> handles payments on its own page, where you enter your payment
            details.
          </li>
          <li>
            <strong>GitHub Actions</strong> runs the daily forecast alert job: trip locations only,
            with no data about you.
          </li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <ul className="list-disc space-y-2 pl-6">
          <li>Your account, ratings and billing records: until you delete your account.</li>
          <li>Trips, folders and notes: until you delete them or your account.</li>
          <li>
            Chat and AI assistant messages: as long as the trip exists. If you delete your account,
            your chat messages in other people&apos;s trips stay, shown as &ldquo;Deleted
            user&rdquo;.
          </li>
          <li>Daily search counters: deleted automatically at the next midnight, Warsaw time.</li>
          <li>The anonymous search log: 30 days, then only daily counts per city.</li>
          <li>Abuse-protection counters: at most one hour.</li>
          <li>Server logs: Render keeps them for 7 days.</li>
          <li>
            Your push subscription: until none of your trips has forecast alerts on, you log out on
            that device, or you delete your account.
          </li>
          <li>Trips saved on your device: until you log out, or until your browser clears them.</li>
        </ul>
      </Section>

      <Section title="Cookies and device storage">
        <p>
          Wandr sets no cookies and uses no analytics, advertising or tracking, so there is no
          cookie banner. Your browser keeps only what Wandr needs to work: your login token, an
          unsaved trip draft if you aren&apos;t logged in, and the app&apos;s offline cache: the app
          itself, and copies of up to 10 trips you&apos;ve opened, so you can read them without a
          connection. Logging out deletes these copies. When you pay, Stripe sets its own cookies on
          its payment page, under Stripe&apos;s privacy policy.
        </p>
      </Section>

      <Section title="Email">
        <p>
          We send only the emails you need: confirming your address, resetting your password, and
          notices you turn on, such as trip sharing and forecast alerts. Brevo counts how many
          emails are opened and how many links are clicked in total only. These counts are never
          linked to you.
        </p>
      </Section>

      <Section title="AI assistant">
        <p>
          The AI assistant is powered by Google Gemini. What you write to it is sent to Google,
          together with the trip&apos;s destination, dates and forecast. Don&apos;t share personal
          details with the assistant.
        </p>
      </Section>

      <Section title="Minimum age">
        <p>
          You must be at least 18 to use Wandr. The AI assistant uses Google Gemini, and
          Google&apos;s terms don&apos;t allow apps for people under 18.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You can delete your account and all its data at any time on your account page (
          <strong>Delete account</strong>). While Wandr is a student project there is no contact
          address for privacy requests.
        </p>
      </Section>
    </article>
  );
}
