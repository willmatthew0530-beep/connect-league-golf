import Link from "next/link";
import { ArrowRight, BarChart3, CalendarDays, Camera, CheckCircle2, ListOrdered, Network, PencilLine } from "lucide-react";
import { Card } from "@/components/ui";
import { getCurrentSeason, getPlayers, getViewer } from "@/lib/data/league";

export const metadata = { title: "Welcome" };

const GUIDE = [
  {
    icon: CalendarDays, title: "See your upcoming matches", href: "/matches", link: "Open matches",
    steps: ["Your next match is at the top of the Home tab, with the date, tee time, course and opponent.", "The Matches tab lists the whole season. Tap “My team” to see only yours, or switch to the calendar view."],
  },
  {
    icon: ListOrdered, title: "Check the standings", href: "/standings", link: "Open standings",
    steps: ["Standings shows every team's wins, losses, ties and points.", "Teams level on points are separated by the league's tiebreakers, starting with head-to-head. Every team makes the playoffs, seeded 1 to 4 from the final standings."],
  },
  {
    icon: PencilLine, title: "Keep score on match day", href: "/matches", link: "Open matches",
    steps: ["On match day, tap Begin match (on Home or Matches). After each hole, set your team's scramble score with − and +, then tap the gold Enter button in the middle. Made a mistake? Tap Edit on that hole.", "One partner keeps score for your team; the other team enters theirs, and you both see the card update live. Handicap strokes show as dots on the holes where they apply."],
  },
  {
    icon: CheckCircle2, title: "End the match", href: "/matches", link: "Open matches",
    steps: ["The End match button sits under hole 9 and unlocks once all nine of your holes are entered. Tapping it locks your team's scores for good.", "When both teams have ended the match, the result is final and the standings update. If something looks wrong before then, fix it with Edit, or tell the commissioner."],
  },
  {
    icon: Camera, title: "Post in the Clubhouse", href: "/clubhouse", link: "Open the Clubhouse",
    steps: ["The Clubhouse is the league's photo feed. Tap “Share a photo or a highlight”, add a photo or just write what happened, and tag the match if you like.", "Like other teams' posts, or filter the feed to one team. Only league members can see it."],
  },
  {
    icon: BarChart3, title: "View player statistics", href: "/stats", link: "Open stats",
    steps: ["Stats shows scoring averages, birdies, pars and records for every team and player.", "Tap any player's name for their profile, handicap history and season results."],
  },
  {
    icon: Network, title: "Follow the playoff bracket", href: "/playoffs", link: "Open playoffs",
    steps: ["After the regular season, all 4 teams make the playoffs. Semifinals are seed 1 v 4 and 2 v 3; the winners play for the championship and the losers play for third.", "A playoff match tied after nine goes to sudden-death holes. Winners move on automatically."],
  },
] as const;

export default async function WelcomePage() {
  const [viewer, players, season] = await Promise.all([getViewer(), getPlayers(), getCurrentSeason()]);
  const me = viewer?.playerId ? players.find((p) => p.id === viewer.playerId) : undefined;
  const partner = me?.team ? players.find((p) => p.id !== me.id && p.team?.id === me.team?.id) : undefined;
  const first = me?.firstName ?? viewer?.name.split(" ")[0];

  return (
    <div className="mx-auto max-w-3xl">
      <section className="mb-5 rounded-2xl bg-forest-900 px-5 py-6 text-white sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-500">Connect League Golf</p>
        <h1 className="mt-2 font-display text-3xl">Welcome{first ? `, ${first}` : ""}</h1>
        <p className="mt-2 text-forest-100/85">
          {me?.team
            ? <>You&apos;re on <span className="font-semibold text-white">{me.team.name}</span>{partner ? <> with {partner.firstName} {partner.lastName}</> : null}{season ? ` for ${season.name}` : ""}. </>
            : null}
          Here&apos;s how to use the league app. It takes two minutes, and you can come back to it any time from More &gt; How it works.
        </p>
      </section>

      <ol className="space-y-3">
        {GUIDE.map(({ icon: Icon, title, steps, href, link }, i) => (
          <li key={title}>
            <Card>
              <div className="flex gap-4 px-4 py-4 sm:px-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest-50 text-forest-700"><Icon className="size-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg text-forest-900"><span className="tabular mr-1.5 text-muted">{i + 1}.</span>{title}</h2>
                  <ul className="mt-1.5 space-y-1 text-sm text-ink">
                    {steps.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                  <Link href={href} className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-forest-700 hover:underline">{link}<ArrowRight className="size-4" aria-hidden /></Link>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ol>

      <p className="mt-5 text-sm text-muted">
        Your email address is never shown to other players. You can add a photo and choose which notifications you get in <Link href="/settings" className="font-medium text-forest-700 underline">Settings</Link>.
      </p>
      <Link href="/" className="mt-5 flex min-h-12 w-full items-center justify-center rounded-lg bg-forest-700 text-base font-semibold text-white hover:bg-forest-900">Go to the league</Link>
    </div>
  );
}
