-- Derived queues. No dates are invented and no notifications are re-sent.
-- Calendar arithmetic handles short months. A renewed meter replaces its former deadline.
create function public.atlas_follow_up(p_terrain boolean,p_view text,p_page integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 actor uuid:=auth.uid();
 supervisor boolean:=public.is_admin() or private.has_permission('crm_gestion') or private.has_permission('crm_lecture_globale');
 today date:=(now() at time zone 'Europe/Paris')::date;
 result jsonb;
begin
 if actor is null or p_terrain is null or not public.is_active_user() or not (public.is_admin()
  or private.has_permission(case when p_terrain then 'terrain' else 'crm' end)) then raise insufficient_privilege; end if;
 with channels as materialized (select * from private.atlas_channels()),
 leads as materialized (
  select p.id,p.stage,p.assigned_to,p.next_action,p.next_action_date,p.date_fin_contrat,p.entered_conversion_at,
    a.full_name as owner
  from public.prospects p join public.profiles a on p.assigned_to=a.id and a.is_active and a.archived_at is null
  where p.deleted_at is null and (p.assigned_to=actor or (not p_terrain and supervisor))
   and case when p_terrain then exists(select from channels c where c.lead=p.id and c.channel='terrain')
    else not exists(select from channels c where c.lead=p.id) end
 ), pending as (
  select p.id,p.stage,p.next_action_date is null and nullif(btrim(p.next_action),'') is null as missing
  from leads p where p.entered_conversion_at is null and p.stage in ('Rappels','NRP','Demande de facture')
   and (p.next_action_date is null or nullif(btrim(p.next_action),'') is null)
   and not exists(select from public.calendar_events e where e.prospect_id=p.id and e.profile_id=p.assigned_to
        and e.status='confirmed' and e.end_at>=now())
 ), meters as materialized (
  select m.prospect_id id,m.numero,m.type_energie,coalesce((
    select max(c.date_fin) from public.contrats_energie c where c.compteur_id=m.id
    and c.statut='signe' and c.archived_at is null
  ),m.date_echeance) as ends
  from public.prospect_compteurs m join leads l on l.id=m.prospect_id
  where m.archived_at is null
 ), deadlines as (
  select * from meters where ends is not null
  union all
  select l.id,null,null,l.date_fin_contrat from leads l where l.date_fin_contrat is not null
   and not exists(select from meters m where m.id=l.id and m.ends is not null)
 ), alerts as (
  select m.id,min(ends) as nearest,jsonb_agg(jsonb_build_object('number',numero,'energy',type_energie,
    'end',ends,'since',(ends-interval '8 months')::date) order by ends,numero) as meters
  from deadlines m join leads l on l.id=m.id
  where l.stage not in ('KO','Numéro KO','Pas intéressé') and ends>=today and (ends-interval '8 months')::date<=today
  group by m.id
 ), work as materialized (
  select l.id,l.stage,l.owner,l.next_action,l.next_action_date,p.missing,a.nearest,a.meters
  from leads l left join pending p using(id) left join alerts a using(id)
  where p.id is not null or a.id is not null
 ), selected as (
  select * from work where case p_view when 'echeances' then nearest is not null
    when 'rappels' then missing and stage='Rappels' else missing is not null end
 ), numbers as (
  select count(*) filter(where missing is not null) as planning,count(*) filter(where missing and stage='Rappels') as reminders,
   count(*) filter(where nearest is not null) as renewals,(select count(*) from selected) as total from work
 ), bounds as (
  select *,greatest(1,least(p_page,ceil(total/40.0)::int)) as page from numbers
 ), items as (
  select s.*,coalesce(nullif(p.raison_sociale,''),p.mail,p.ref,'Fiche à compléter') as name
  from (select * from selected order by missing desc nulls last,nearest,id
     limit case when p_view='summary' then 0 else 40 end offset (select (page-1)*40 from bounds)) s
  join public.prospects p using(id)
 )
 select to_jsonb(bounds)||jsonb_build_object('items',coalesce(
   (select jsonb_agg(items order by missing desc nulls last,nearest,id) from items),'[]')) into result from bounds;
 return result;
end $$;
revoke all on function public.atlas_follow_up(boolean,text,integer) from public,anon,service_role;
grant execute on function public.atlas_follow_up(boolean,text,integer) to authenticated;
