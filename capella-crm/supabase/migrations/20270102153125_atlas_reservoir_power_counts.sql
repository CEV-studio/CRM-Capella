-- Aggregate only. Keep reservoir_disponible as the authority for listing and assignment.
-- The equivalence test in tests/atlas-sql-speed.mjs covers its exclusion rules.
create or replace function public.atlas_reservoir_powers()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if public.is_admin() is not true then
    raise exception 'Accès réservoir refusé' using errcode = '42501';
  end if;
  return (
    with signed as materialized (
      select prospect_id, siren, pdl_elec, pce_gaz
      from public.affaires
      where deleted_at is null and stage = 'Signé'
    ), reserved as materialized (
      select p.siren_norm, p.pdl_norm, p.pce_norm
      from public.prospects p
      where p.deleted_at is null
        and (p.assigned_to is not null or p.became_client_at is not null
          or p.entered_conversion_at is not null
          or exists (select from signed s where s.prospect_id = p.id))
      union all
      select siren, pdl_elec, pce_gaz from signed
    ), grouped as (
      -- A candidate cannot be one of the reserved prospects itself.
      -- Keep the three identifiers separate, including the 14-character rule.
      select p.puissance, count(*) as total
      from public.prospects p
      where p.deleted_at is null and p.assigned_to is null
        and p.became_client_at is null and p.entered_conversion_at is null
        and not exists (select from signed s where s.prospect_id = p.id)
        and not exists (select from reserved r where length(p.siren_norm) = 14 and p.siren_norm = r.siren_norm)
        and not exists (select from reserved r where length(p.pdl_norm) = 14 and p.pdl_norm = r.pdl_norm)
        and not exists (select from reserved r where length(p.pce_norm) = 14 and p.pce_norm = r.pce_norm)
      group by p.puissance
    )
    select coalesce(jsonb_agg(grouped), '[]'::jsonb) from grouped
  );
end;
$$;
revoke all on function public.atlas_reservoir_powers() from public, anon;
grant execute on function public.atlas_reservoir_powers() to authenticated;
