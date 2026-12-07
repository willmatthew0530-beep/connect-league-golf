import Link from "next/link";

export default function Home() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium uppercase tracking-widest text-gold-500">Hidden Lake Golf Club</p>
        <h1 className="font-display text-4xl text-forest-900">Connect League Golf</h1>
        <p className="max-w-prose text-muted">
          Eight teams, sixteen players, 2v2 scramble match play. Standings, schedules and scorecards are on
          the way.
        </p>
      </div>
      <Link
        href="/status"
        className="inline-block rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-900"
      >
        Check database connection
      </Link>
    </section>
  );
}
