-- Connect League Golf: read-only views
-- security_invoker makes each view apply the caller's own RLS permissions.

-- Career totals for each player across every season.
create view public.player_career_stats
with (security_invoker = true)
as
select
  p.id as player_id,
  p.first_name,
  p.last_name,
  p.current_handicap_index,
  count(s.season_id)::int                          as seasons_played,
  coalesce(sum(s.rounds_played), 0)::int           as rounds_played,
  min(s.lowest_score)                              as lowest_score,
  case when sum(s.rounds_played) > 0
       then round(sum(s.average_score * s.rounds_played) / sum(s.rounds_played), 2)
  end                                              as average_score,
  coalesce(sum(s.birdies), 0)::int                 as birdies,
  coalesce(sum(s.pars), 0)::int                    as pars,
  coalesce(sum(s.wins), 0)::int                    as wins,
  coalesce(sum(s.losses), 0)::int                  as losses,
  coalesce(sum(s.ties), 0)::int                    as ties
from public.players p
left join public.player_statistics s on s.player_id = p.id
group by p.id;

grant select on public.player_career_stats to authenticated;
