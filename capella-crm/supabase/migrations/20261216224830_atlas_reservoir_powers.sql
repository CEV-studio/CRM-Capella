-- Un seul aller-retour pour les puissances. Le code métier décompose ensuite
-- chaque valeur multisite et compte une seule fois chaque puissance par fiche.
create function public.atlas_reservoir_powers()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if public.is_admin() is not true then
    raise exception 'Accès réservoir refusé' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(groupes), '[]'::jsonb)
    from (
      select puissance, count(*) as total
      from public.reservoir_disponible
      where assigned_to is null and deleted_at is null
      group by puissance
    ) groupes
  );
end;
$$;
revoke all on function public.atlas_reservoir_powers() from public, anon;
grant execute on function public.atlas_reservoir_powers() to authenticated;
