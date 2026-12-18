-- Les modèles actifs sont disponibles avec les deux applications commerciales.
alter policy permissions_read on public.email_templates using (
  (select public.is_admin()) or (select private.has_permission('email')) or
  (is_active and ((select private.has_permission('crm')) or (select private.has_permission('terrain'))))
);

insert into public.email_templates(name,subject,body,sort_order,is_active)
select t.name,t.subject,t.body,t.ord,true from (values
 ('Après ma visite','Suite à ma visite',E'Bonjour {{contact|}},\n\nMerci pour votre accueil. Je reste à votre disposition pour étudier les contrats d’énergie de {{entreprise|votre entreprise}}. Quel serait le meilleur moment pour en discuter ?\n\nBien cordialement,\n{{commercial}}',10),
 ('Demande de facture','Votre étude énergétique',E'Bonjour {{contact|}},\n\nPour préparer votre étude, pourriez-vous me transmettre votre dernière facture complète d’électricité ou de gaz ?\n\nMerci pour votre aide,\n{{commercial}}',20),
 ('Proposition de rendez-vous','Notre prochain rendez-vous',E'Bonjour {{contact|}},\n\nÀ la suite de mon passage, quel créneau vous conviendrait pour échanger sur les besoins de {{entreprise|votre entreprise}} ?\n\nBien cordialement,\n{{commercial}}',30)
) as t(name,subject,body,ord)
where not exists(select 1 from public.email_templates e where lower(btrim(e.name))=lower(t.name));

-- Le lot mémorise uniquement les destinataires et l'état de chaque tentative.
create table public.terrain_mail_items (
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null,owner_id uuid not null references public.profiles(id) on delete cascade,
 prospect_id uuid not null references public.prospects(id) on delete cascade,
 recipient text not null check(recipient=lower(btrim(recipient)) and length(recipient) between 3 and 254),
 state text not null default 'ready' check(state in ('ready','sending','sent','failed','uncertain')),
 created_at timestamptz not null default now(),attempt_at timestamptz,sent_at timestamptz,
 unique(batch_id,recipient),unique(batch_id,prospect_id)
);
create index terrain_mail_owner on public.terrain_mail_items(owner_id,created_at desc);
create index terrain_mail_prospect on public.terrain_mail_items(prospect_id,owner_id,sent_at desc);
create unique index terrain_mail_in_flight on public.terrain_mail_items(owner_id,recipient) where state='sending';
alter table public.terrain_mail_items enable row level security;
revoke all on public.terrain_mail_items from anon,public,authenticated;
grant select on public.terrain_mail_items to authenticated;
grant select,insert,update on public.terrain_mail_items to service_role;
create policy terrain_mail_own on public.terrain_mail_items for select to authenticated using (
 owner_id=(select auth.uid()) and ((select public.is_admin()) or (select private.has_permission('terrain')))
 and exists(select 1 from public.prospects p where p.id=terrain_mail_items.prospect_id and p.assigned_to=(select auth.uid()) and p.deleted_at is null)
);

-- Réutiliser la vérification et le verrou anti-doublon d'atlas_visit, dans la même transaction.
create function private.terrain_mail_import(p_rows jsonb,p_day date,p_note text,p_action text,p_due date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); lot uuid:=gen_random_uuid(); rec jsonb; addr text; pid uuid; n int:=0;
begin
 if uid is null or not public.is_active_user() or not(public.is_admin() or private.has_permission('terrain')) then raise exception 'Accès Terrain requis';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Lot invalide';end if;
 for rec in select value from jsonb_array_elements(p_rows) order by lower(btrim(value->>'email')) loop
  addr:=lower(btrim(rec->>'email'));
  if private.atlas_visit(array[addr],null,p_day,'À contacter',p_note,p_action,p_due)<>1 then continue;end if;
  update public.prospects p set
   raison_sociale=nullif(left(btrim(rec->>'company'),200),''),
   prenom=nullif(left(btrim(rec->>'first'),120),''),nom=nullif(left(btrim(rec->>'last'),120),''),
   ville=nullif(left(btrim(rec->>'city'),120),''),tel_mobile=nullif(left(btrim(rec->>'phone'),50),'')
   where p.assigned_to=uid and p.created_by=uid and p.mail=addr and p.deleted_at is null returning id into strict pid;
  insert into public.terrain_mail_items(batch_id,owner_id,prospect_id,recipient) values(lot,uid,pid,addr);
  n:=n+1;
 end loop;
 return jsonb_build_object('count',n,'batch',case when n>0 then lot end);
end $$;
create function public.terrain_mail_import(p_rows jsonb,p_day date,p_note text,p_action text,p_due date)
returns jsonb language sql security invoker set search_path='' as $$
 select private.terrain_mail_import(p_rows,p_day,p_note,p_action,p_due)
$$;
revoke all on function private.terrain_mail_import(jsonb,date,text,text,date),public.terrain_mail_import(jsonb,date,text,text,date) from public,anon;
grant execute on function private.terrain_mail_import(jsonb,date,text,text,date),public.terrain_mail_import(jsonb,date,text,text,date) to authenticated;

-- L'acceptation SMTP est définitive même si le rappel a été modifié entre-temps.
create function public.terrain_mail_sent(p_item uuid,p_owner uuid,p_version timestamptz,p_due date,p_action text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare item public.terrain_mail_items%rowtype;
begin
 update public.terrain_mail_items set state='sent',sent_at=now()
 where id=p_item and owner_id=p_owner and state='sending' returning * into strict item;
 begin
  update public.prospects p set next_action=p_action,next_action_date=p_due
   where p.id=item.prospect_id and p.assigned_to=item.owner_id and p.updated_at=p_version and p.deleted_at is null
    and lower(btrim(p.mail))=item.recipient and p.stage in ('Rappels','NRP','Demande de facture');
  return found;
 exception when others then return false;end;
end $$;
revoke all on function public.terrain_mail_sent(uuid,uuid,timestamptz,date,text) from public,anon,authenticated;
grant execute on function public.terrain_mail_sent(uuid,uuid,timestamptz,date,text) to service_role;

-- Un e-mail n'incrémente pas le nombre de visites physiques.
create or replace function private.atlas_visits_page(p_page int,p_status text,p_search text,p_contact uuid,p_home boolean)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null or not public.is_active_user() or not(public.is_admin() or private.has_permission('terrain'))
  then raise exception 'Accès Terrain requis' using errcode='42501';end if;
 with latest as (
   select distinct on (v.prospect_id) v.prospect_id,v.outcome,v.created_at,
    count(*) over (partition by v.prospect_id)::int as visits
   from public.field_visits v where v.author_id=uid
   order by v.prospect_id,v.created_at desc,v.id
 ), contacts as materialized (
   select p.id,p.raison_sociale,p.mail,p.next_action,p.next_action_date,l.visits,
    p.stage in ('Rappels','NRP','Demande de facture') as open,
    case when p.stage in ('Rappels','NRP','Demande de facture') then
      case when l.outcome='À contacter' and exists(
        select 1 from public.terrain_mail_items i where i.owner_id=uid and i.prospect_id=p.id and i.sent_at>=l.created_at
      ) then 'Mail envoyé' else l.outcome end else p.stage::text end as outcome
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
