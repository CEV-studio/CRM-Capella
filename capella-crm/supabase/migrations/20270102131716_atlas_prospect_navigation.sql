-- Navigation dans les deux sens, y compris les fiches du même import.
-- Les index par propriétaire ou réservés aux fiches sans attribution ne
-- couvrent pas la navigation globale. Les politiques RLS restent inchangées.
create index if not exists idx_prospects_live_navigation
  on public.prospects (created_at, id) where deleted_at is null;
