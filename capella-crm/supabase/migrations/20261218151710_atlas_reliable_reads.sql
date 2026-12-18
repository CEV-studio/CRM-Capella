-- Per-user access checks are invariant within each statement. Leave every
-- row-dependent condition, role and restrictive/permissive mode unchanged.
do $$
declare p record; a text; b text; proc record;
begin
 for p in select * from pg_policies where schemaname='public' and
   ((tablename='affaires' and policyname in ('permissions_read','permissions_insert','permissions_update','permissions_delete'))
    or (tablename='prospect_notes' and policyname like 'prospect_notes_%_own')
    or (tablename='quality_reviews' and policyname in ('quality_insert','quality_read'))
    or (tablename='quality_incidents' and policyname in ('quality_incidents_create','quality_incidents_read')))
 loop
  a:=replace(p.qual,'auth.uid()','(select auth.uid())');
  b:=replace(p.with_check,'auth.uid()','(select auth.uid())');
  execute format('alter policy %I on public.%I%s%s',p.policyname,p.tablename,
    coalesce(' using ('||a||')',''),coalesce(' with check ('||b||')',''));
 end loop;
 -- Trigger functions never require direct RPC access. Existing authenticated
 -- callers keep execute on helpers used in policies and on business RPCs.
 for proc in select oid::regprocedure sig,prorettype='trigger'::regtype is_trigger,proname
   from pg_proc where pronamespace='public'::regnamespace
   and (prosecdef or proname in ('mark_prospect_client_stage','normalize_digits','normalize_phone',
    'set_prospect_stage_entered_at','test_rls','tg_email_signatures_updated_at','tg_email_updated_at','tg_prospect_ref','tg_set_updated_at'))
 loop
  if proc.proname in ('mark_prospect_client_stage','normalize_digits','normalize_phone','set_prospect_stage_entered_at',
    'test_rls','tg_email_signatures_updated_at','tg_email_updated_at','tg_prospect_ref','tg_set_updated_at') then
    execute format('alter function %s set search_path=pg_catalog,public,pg_temp',proc.sig);
  end if;
  if proc.is_trigger or proc.proname='test_rls' then
    execute format('revoke execute on function %s from public,anon,authenticated',proc.sig);
  elsif proc.proname in ('can_manage','can_view_all','is_active_user','is_admin','pj_visible','storage_pj_autorise') then
    execute format('revoke execute on function %s from public,anon',proc.sig);
    execute format('grant execute on function %s to authenticated,service_role',proc.sig);
  end if;
 end loop;
end $$;

create index if not exists atlas_visit_latest on public.field_visits(author_id,prospect_id,created_at desc,id);
create index if not exists atlas_last_acd on public.acd_requests(prospect_id,submitted_at desc,id);
create index if not exists atlas_last_offer on public.pieces_jointes(affaire_id,created_at desc,id) where type='Offre';
create index if not exists atlas_team_events on public.calendar_events(profile_id,prospect_id,start_at,id) where status='confirmed';
create index if not exists atlas_notify_unread on public.crm_notifications(recipient_id) where read_at is null;

-- Contacts and global counters are computed in one snapshot. Only the current
-- page crosses the network. A detail view loads history separately on demand.
create function private.atlas_visits_page(p_page int,p_status text,p_search text,p_contact uuid,p_home boolean)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null or not public.is_active_user() or not(public.is_admin() or private.has_permission('terrain'))
  then raise exception 'Accès Terrain requis' using errcode='42501';end if;
 with latest as (
   select distinct on (v.prospect_id) v.prospect_id,v.outcome,
    count(*) over (partition by v.prospect_id)::int as visits
   from public.field_visits v where v.author_id=uid
   order by v.prospect_id,v.created_at desc,v.id
 ), contacts as materialized (
   select p.id,p.raison_sociale,p.mail,p.next_action,p.next_action_date,l.visits,
    p.stage in ('Rappels','NRP','Demande de facture') as open,
    case when p.stage in ('Rappels','NRP','Demande de facture') then l.outcome else p.stage::text end as outcome
   from latest l join public.prospects p on p.id=l.prospect_id
   where p.assigned_to=uid and p.deleted_at is null
 ), filtered as materialized (
   select * from contacts where (not p_home or open)
   and (p_contact is null or id=p_contact)
   and (coalesce(p_status,'')='' or outcome=p_status
     or (open and p_status='_late' and next_action_date<(now() at time zone 'Europe/Paris')::date)
     or (open and p_status='_due' and (next_action_date is null or next_action_date<=(now() at time zone 'Europe/Paris')::date))
     or (open and p_status='_future' and next_action_date>(now() at time zone 'Europe/Paris')::date))
   and (coalesce(p_search,'')='' or strpos(lower(concat_ws(' ',raison_sociale,mail)),lower(p_search))>0)
 ), stats as (
   select count(*) as total,count(*) filter(where outcome='À contacter') as fresh,
    count(*) filter(where open) as active,
    count(*) filter(where open and (next_action_date is null or next_action_date<=(now() at time zone 'Europe/Paris')::date)) as due,
    count(*) filter(where open and next_action_date<(now() at time zone 'Europe/Paris')::date) as late,
    coalesce(jsonb_agg(distinct outcome),'[]'::jsonb) as statuses from contacts
 ), bounds as (
   select count(*) as matches,greatest(1,ceil(count(*)/25.0)::int) as pages from filtered
 ), pagination as (
   select *,least(greatest(1,p_page),pages) as page from bounds
 ), items as (
   (select * from filtered order by next_action_date nulls last,id limit 25 offset (select (page-1)*25 from pagination))
 ), display as (
   select * from items where not p_home
   union all
   select id,raison_sociale,mail,next_action,next_action_date,visits,open,outcome from (
    select *,row_number() over(partition by coalesce(next_action_date>(now() at time zone 'Europe/Paris')::date,false) order by next_action_date nulls first,id) as pos from filtered where p_home
   ) ranked where pos<=25
 )
 select to_jsonb(stats)||to_jsonb(pagination)||jsonb_build_object('items',
  coalesce((select jsonb_agg(display order by next_action_date nulls first,id) from display),'[]'::jsonb))
 into result from stats,pagination;
 return result;
end $$;
create function public.atlas_visits_page(p_page int,p_status text,p_search text,p_contact uuid,p_home boolean)
 returns jsonb language sql stable security invoker set search_path='' as $$
 select private.atlas_visits_page(p_page,p_status,p_search,p_contact,p_home);
$$;
revoke all on function private.atlas_visits_page(int,text,text,uuid,boolean),public.atlas_visits_page(int,text,text,uuid,boolean) from public,anon;
grant execute on function private.atlas_visits_page(int,text,text,uuid,boolean),public.atlas_visits_page(int,text,text,uuid,boolean) to authenticated;

-- A user may keep a role while losing another. Classification must still
-- exclude the other channel without granting read access to its dossiers.
create function private.atlas_channels() returns table(lead uuid,channel text)
 language sql stable security definer set search_path='' as $$
 with actor as (
   select id,permissions && array['administration','crm_gestion','crm_lecture_globale']::text[] as supervisor
   from public.profiles where id=auth.uid() and is_active and permissions && array['administration','terrain','crm']::text[]
 )
 select distinct v.prospect_id,'terrain' from public.field_visits v join actor on v.author_id=actor.id or actor.supervisor
 union all
 select d.prospect_id,'partner' from public.partner_dossiers d join actor on d.owner_id=actor.id or actor.supervisor
$$;
revoke all on function private.atlas_channels() from public,anon;
grant execute on function private.atlas_channels() to authenticated;

create function public.atlas_roster(p_group int,p_page int,p_search text) returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
 global_view boolean:=public.is_admin() or private.has_permission('crm_gestion') or private.has_permission('crm_lecture_globale');
 term text:=translate(lower(btrim(left(coalesce(p_search,''),160))),'àâäçéèêëîïôöùûüÿ','aaaceeeeiioouuuy');
begin
 if uid is null or not public.is_active_user() or not (public.is_admin() or private.has_permission('crm')) then
  raise exception 'Accès Vente requis' using errcode='42501';end if;
 with selected as materialized (
  select p.id,p.next_action_date,
   case when p.stage='NRP' then 3 when p.stage='Demande de facture' then 4 when p.stage='DDF trop éloignée' then 5
    when p.stage='Rappels' then case when p.next_action_date is null then 1 else 2 end else 6 end category
   from public.prospects p where p.assigned_to is not null and (global_view or p.assigned_to=uid)
    and p.deleted_at is null and p.became_client_at is null and p.entered_conversion_at is null
    and p.stage in ('NRP','Rappels','Demande de facture','DDF trop éloignée','KO','Numéro KO','Pas intéressé')
    and not exists(select from private.atlas_channels() ch where ch.lead=p.id)
    and (term='' or strpos(translate(lower(concat_ws(' ',p.raison_sociale,p.prenom,p.nom,p.mail,p.ville,p.tel_mobile,p.tel_fixe,p.ref)),
        'àâäçéèêëîïôöùûüÿ','aaaceeeeiioouuuy'),term)>0)
 ), numbers as (
  select array[count(*) filter(where category<5),count(*) filter(where category=1),count(*) filter(where category=2),
     count(*) filter(where category=3),count(*) filter(where category=4),count(*) filter(where category=5),count(*) filter(where category=6)] as counts,
    count(*) filter(where category<5 and next_action_date<=(now() at time zone 'Europe/Paris')::date) as due
   from selected
 ), bounds as (
  select counts,due,greatest(1,least(p_page,ceil(counts[p_group+1]/100.0)::int)) as page from numbers
 ), slice as (
  select id from selected where (p_group=0 and category<5) or category=p_group order by next_action_date nulls last,id
   limit 100 offset (select (page-1)*100 from bounds)
 ), items as (
  select p.id,p.ref,p.raison_sociale,p.prenom,p.nom,p.mail,p.tel_mobile,p.tel_fixe,p.ville,p.pdl,p.pce,p.car_electricite,
    p.car_gaz,p.stage,p.next_action,p.next_action_date,p.date_fin_contrat,split_part(p.notes,chr(10),1) as notes,p.updated_at
  from public.prospects p join slice using(id)
 )
 select to_jsonb(bounds)||jsonb_build_object('items',coalesce((select jsonb_agg(items order by next_action_date nulls last,id) from items),'[]'))
 into result from bounds;
 return result;
end $$;
revoke all on function public.atlas_roster(int,int,text) from public,anon;
grant execute on function public.atlas_roster(int,int,text) to authenticated;

-- One consistent RLS-protected read for the pipeline. Keep all deals needed
-- for totals and search, but only the last offer, ACD and next appointment.
create function public.atlas_pipeline(p_scope text) returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null or p_scope is null or p_scope not in ('crm','adv','terrain') or not public.is_active_user()
    or not (public.is_admin() or private.has_permission(p_scope))
 then raise exception 'Accès refusé' using errcode='42501';end if;
 with visits as materialized (
  select lead as prospect_id from private.atlas_channels() where p_scope='crm' and channel='terrain'
  union all select distinct prospect_id from public.field_visits where author_id=uid and p_scope='terrain'
 ), partners as materialized (
  select lead as prospect_id from private.atlas_channels() where p_scope='crm' and channel='partner'
 ), deals as materialized (
  select a.id,a.prospect_id,a.commercial_id,a.ref,a.raison_sociale,a.nom,a.prenom,a.mail,a.telephone,a.type_energie,a.stage,a.car_mwh,a.date_relance,a.date_echeance,a.date_entree,a.date_signature,a.fournisseur,a.ko_reason,a.notes,a.siren from public.affaires a
  where a.deleted_at is null and (p_scope='adv' or
    (a.commercial_id=uid and ((a.prospect_id in(select prospect_id from visits) and p_scope='terrain') or
      (p_scope='crm' and (a.prospect_id is null or (a.prospect_id not in(select prospect_id from visits)
       and a.prospect_id not in(select prospect_id from partners)))))))
 ), requests as materialized (
   select r.id,r.prospect_id,r.requested_by,r.status,r.raison_sociale,r.company_city,r.submitted_at,r.siret,r.signatory_first_name,r.signatory_last_name,r.signatory_email,r.signatory_phone,r.notes from public.acd_requests r
   where p_scope='adv' or (
     (r.requested_by=uid or r.prospect_id in(select prospect_id from deals)
       or exists(select from public.prospects p where p.id=r.prospect_id and p.assigned_to=uid and p.deleted_at is null))
     and ((p_scope='terrain' and r.prospect_id in(select prospect_id from visits))
       or (p_scope='crm' and r.prospect_id not in(select prospect_id from visits) and r.prospect_id not in(select prospect_id from partners))))
 ), ids as (
   select prospect_id from requests union select prospect_id from deals
 ), relevant as (
   select p.id,p.ref,p.assigned_to,p.ville,p.car_electricite,p.car_gaz,p.pce,p.pdl,p.next_action,p.next_action_date,p.date_fin_contrat from public.prospects p join ids on ids.prospect_id=p.id where p.deleted_at is null
 ), waiting as (
   select p.id,p.raison_sociale,p.prenom,p.nom,p.ref,p.ville,p.stage,p.next_action,p.next_action_date,p.date_fin_contrat,p.mail,p.tel_mobile,p.tel_fixe,p.created_at from public.prospects p where p_scope='crm' and p.assigned_to=uid
    and p.stage='DDF trop éloignée' and p.deleted_at is null and p.entered_conversion_at is null
    and p.id not in(select prospect_id from visits) and p.id not in(select prospect_id from partners)
 ), upcoming as (
   select distinct on(e.prospect_id) e.prospect_id,e.start_at,e.kind from public.calendar_events e join ids on ids.prospect_id=e.prospect_id
   where p_scope<>'adv' and e.profile_id=uid and e.status='confirmed' and e.end_at>=now()
   order by e.prospect_id,e.start_at,e.id
 ), offers as (
   select distinct on (j.affaire_id) j.id,j.affaire_id,j.file_name,j.created_at from public.pieces_jointes j join deals on deals.id=j.affaire_id
   where j.type='Offre' order by j.affaire_id,j.created_at desc,j.id
 ), heads as (
   select distinct on (prospect_id) * from requests where p_scope<>'adv' order by prospect_id,submitted_at desc,id
 )
 select jsonb_build_object(
   'requests',coalesce(case when p_scope='adv' then (select jsonb_agg(r order by r.submitted_at desc,r.id) from requests r)
          else (select jsonb_agg(r order by r.submitted_at desc,r.id) from heads r) end,'[]'),
   'affaires',coalesce((select jsonb_agg(d order by d.date_entree desc,d.id) from deals d),'[]'),
   'sleeping',coalesce((select jsonb_agg(w order by w.id) from waiting w),'[]'),
   'leads',coalesce((select jsonb_agg(r) from relevant r),'[]'),
   'appointments',coalesce((select jsonb_agg(e) from upcoming e),'[]'),
   'files',coalesce((select jsonb_agg(j) from offers j),'[]')
 ) into result;
 return result;
end $$;
revoke all on function public.atlas_pipeline(text) from public,anon;
grant execute on function public.atlas_pipeline(text) to authenticated;

-- Aggregated health indicators. No names, URLs, query strings, stack traces
-- or client payloads. Application writes only, service key stays server-side.
create table public.atlas_health (
 day date not null default current_date, area text not null, metric text not null,
 build text not null, count bigint not null default 1, total_ms bigint not null default 0,
 max_ms int not null default 0, last_at timestamptz not null default now(),
 primary key(day,area,metric,build)
);
alter table public.atlas_health enable row level security;
revoke all on public.atlas_health from public,anon,authenticated;
grant select,insert,update,delete on public.atlas_health to service_role;
create function public.atlas_sample(p_area text,p_metric text,p_build text,p_ms int) returns void
 language sql security invoker set search_path='' as $$
 insert into public.atlas_health as h(area,metric,build,total_ms,max_ms)
 values(left(p_area,28),left(p_metric,32),left(p_build,12),p_ms,p_ms)
 on conflict (day,area,metric,build) do update set count=h.count+1,total_ms=h.total_ms+excluded.total_ms,
  max_ms=greatest(h.max_ms,excluded.max_ms),last_at=now();
 delete from public.atlas_health where day<current_date-30;
$$;
revoke all on function public.atlas_sample(text,text,text,int) from public,anon,authenticated;
grant execute on function public.atlas_sample(text,text,text,int) to service_role;

-- Opt-in browser subscriptions, no direct API access from clients.
create table public.atlas_devices(
 endpoint text primary key, profile_id uuid not null references public.profiles(id) on delete cascade,
 keys jsonb not null, registered_at timestamptz not null default now()
);
create index atlas_devices_profile on public.atlas_devices(profile_id);
alter table public.atlas_devices enable row level security;
revoke all on public.atlas_devices from public,anon,authenticated;
grant select,insert,update,delete on public.atlas_devices to service_role;

create table public.atlas_push_identity (
 singleton boolean primary key default true check(singleton),
 public_key text not null, private_key text not null
);
alter table public.atlas_push_identity enable row level security;
revoke all on public.atlas_push_identity from public,anon,authenticated;
grant select,insert on public.atlas_push_identity to service_role;
alter table public.crm_notifications add column push_claimed_at timestamptz;
