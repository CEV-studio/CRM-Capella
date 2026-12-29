-- This tracks an action already performed on the supplier portal.
-- It never sends mail, changes the sales stage or republishes a quote.
create table public.atlas_quote_followup (
 affaire_id uuid primary key references public.affaires(id) on delete cascade,
 state text not null check (state in ('review','new','waiting')),
 revision integer not null default 1 check (revision>0),
 changed_at timestamptz not null default now(),
 changed_by uuid references public.profiles(id) on delete set null
);
alter table public.atlas_quote_followup enable row level security;
revoke all on public.atlas_quote_followup from public,anon,authenticated;
grant select on public.atlas_quote_followup to authenticated;
create index atlas_quote_followup_actor on public.atlas_quote_followup(changed_by);
create policy atlas_followup_adv_read on public.atlas_quote_followup for select to authenticated
 using ((select public.is_active_user()) and ((select public.is_admin()) or (select private.has_permission('adv'))));

-- Existing files without a comparative have no reliable supplier event.
-- New quotes with no tracking row enter the new requests queue.
insert into public.atlas_quote_followup(affaire_id,state)
 select a.id,'review' from public.affaires a
 where a.deleted_at is null and a.stage in ('Demande de cotation','Comparatif','RDV')
 and not exists(select from public.pieces_jointes p where p.affaire_id=a.id and p.type='Offre');

create function private.atlas_track_quote(p_deal uuid,p_state text,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare rev integer; prev text;
begin
 if auth.uid() is null or not public.is_active_user() or not (public.is_admin() or private.has_permission('adv')) then
  raise exception 'Accès refusé' using errcode='42501';
 end if;
 if p_state is null or p_state not in ('new','waiting') or p_revision is null then
  raise exception 'État de cotation invalide';
 end if;
 perform 1 from public.affaires a where a.id=p_deal and a.deleted_at is null
  and a.stage in ('Demande de cotation','Comparatif','RDV') for update;
 if not found or exists(select from public.pieces_jointes p where p.affaire_id=p_deal and p.type='Offre') then
  raise exception 'Cotation indisponible ou comparatif déjà transmis';
 end if;
 select revision,state into rev,prev from public.atlas_quote_followup where affaire_id=p_deal;
 if coalesce(rev,0)<>p_revision then
  raise exception 'Le suivi a changé' using errcode='40001';
 end if;
 if coalesce(prev,'new')=p_state then return coalesce(rev,0); end if;
 insert into public.atlas_quote_followup(affaire_id,state,changed_by) values (p_deal,p_state,auth.uid())
 on conflict (affaire_id) do update set state=excluded.state,changed_at=now(),changed_by=auth.uid(),
  revision=public.atlas_quote_followup.revision+1
 returning revision into rev;
 return rev;
end $$;
revoke all on function private.atlas_track_quote(uuid,text,integer) from public,anon;
grant execute on function private.atlas_track_quote(uuid,text,integer) to authenticated;
create function public.atlas_track_quote(p_deal uuid,p_state text,p_revision integer)
returns integer language sql security invoker set search_path='' as $$
 select private.atlas_track_quote(p_deal,p_state,p_revision)
$$;
revoke all on function public.atlas_track_quote(uuid,text,integer) from public,anon;
grant execute on function public.atlas_track_quote(uuid,text,integer) to authenticated;

-- Keep the admin drill-down consistent with the ADV queue, including PDF precedence.
create or replace function public.atlas_team_overview(
 p_channel text default '',p_owner uuid default null,p_bucket text default '',
 p_search text default '',p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.is_active_user() or not public.is_admin() then
   raise exception 'Accès refusé' using errcode='42501';
 end if;
 with channels as materialized (
  select lead,case when bool_or(channel='terrain') then 'terrain' else 'apporteur' end channel
  from private.atlas_channels() group by lead
 ), latest as (
  select distinct on (prospect_id) prospect_id,status,id,requested_by,submitted_at
  from public.acd_requests order by prospect_id,submitted_at desc,id
 ), records as (
  select coalesce(a.id,p.id) id,a.id deal,p.id lead,d.id partner,
   coalesce(c.channel,case when d.terrain_at is not null then 'terrain' when d.id is not null then 'apporteur' else 'crm' end) channel,
   coalesce(a.commercial_id,d.owner_id,p.assigned_to,r.requested_by) owner_id,
   coalesce(nullif(trim(a.raison_sociale),''),nullif(trim(p.raison_sociale),''),d.company_name,
     nullif(trim(concat_ws(' ',p.prenom,p.nom)),''),p.mail,p.ref,'Sans nom') company,
   ft.state supplier_state,coalesce(a.ref,p.ref) ref,coalesce(a.stage,p.stage) stage,r.status acd_status,
   case when a.id is null then r.id end acd,
   greatest(a.updated_at,p.updated_at,r.submitted_at) changed,
   coalesce(a.date_relance,p.next_action_date) due,
   exists(select from public.pieces_jointes j where j.affaire_id=a.id and j.type='Offre') pdf
  from (select * from public.prospects where deleted_at is null) p
  full join (select * from public.affaires where deleted_at is null) a on a.prospect_id=p.id
  left join public.atlas_quote_followup ft on ft.affaire_id=a.id
  left join channels c on c.lead=coalesce(a.prospect_id,p.id)
  left join public.partner_dossiers d on d.prospect_id=coalesce(a.prospect_id,p.id)
  left join latest r on r.prospect_id=p.id
  where a.id is not null or p.assigned_to is not null or d.owner_id is not null or r.requested_by is not null
 ), entries as materialized (
  select r.*,u.full_name as person,
   case when stage='KO' then 'ko' when deal is not null then
     case when stage='Signé' then 'signed' when stage='RIB' then 'contract'
          when pdf then 'shared' when supplier_state='waiting' then 'waiting'
          when supplier_state='review' then 'review' else 'quote' end
     when acd_status='terminee' then 'ready'
     when acd_status in ('a_traiter','en_cours','envoyee') then 'acd'
     else 'lead' end bucket
  from records r left join public.profiles u on u.id=r.owner_id
 ), people as (
  select id,full_name from public.profiles
   where archived_at is null and is_active and
    (case when p_channel='' then permissions && array['crm','terrain','apporteur']::text[]
          else p_channel=any(permissions) end)
  union select owner_id,person from entries where p_channel='' or channel=p_channel
 ), team as materialized (
  select * from entries where p_channel='' or channel=p_channel
 ), scores as (
  select p.id,p.full_name,count(t.id) total,
   count(*) filter(where bucket='lead') leads,
   count(*) filter(where bucket in ('acd','ready')) acds,
   count(*) filter(where bucket='quote') quotes,
   count(*) filter(where bucket='waiting') waiting,
   count(*) filter(where bucket='review') review,
   count(*) filter(where bucket='shared') shared,
   count(*) filter(where bucket='contract') contracts,
   count(*) filter(where bucket='signed') signed,
   count(*) filter(where bucket='ko') lost
  from people p left join team t on t.owner_id=p.id
  group by p.id,p.full_name
 ), selection as materialized (
  select * from team where (p_owner is null or owner_id=p_owner)
    and (p_bucket='' or bucket=p_bucket or (p_bucket='acds' and bucket in ('acd','ready')))
    and (p_search='' or strpos(lower(concat_ws(' ',company,ref,person,stage)),lower(left(p_search,100)))>0)
 ), windowed as (
  select id,deal,lead,partner,channel,person,company,ref,stage,acd_status,acd,changed,due,bucket
  from selection order by (bucket='quote') desc,changed desc nulls last,id
  limit 25 offset (greatest(1,least(p_page,100000))-1)*25
 )
 select jsonb_build_object(
   'totals',(select jsonb_build_object('all',count(*),'crm',count(*) filter(where channel='crm'),
     'terrain',count(*) filter(where channel='terrain'),'apporteur',count(*) filter(where channel='apporteur')) from entries),
   'people',coalesce((select jsonb_agg(s order by s.total desc,s.full_name,s.id) from scores s),'[]'),
   'count',(select count(*) from selection),
   'rows',coalesce((select jsonb_agg(w order by (w.bucket='quote') desc,w.changed desc nulls last,w.id) from windowed w),'[]')
 ) into result;
 return result;
end $$;
