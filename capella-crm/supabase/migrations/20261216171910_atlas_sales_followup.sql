-- N'agit que sur les nouvelles demandes commerciales. Aucun recalcul de l'historique.
create function private.atlas_require_acd() returns trigger
 language plpgsql security invoker set search_path='' as $$
begin
 if current_user='authenticated' and not exists(
   select 1 from public.acd_requests a where a.prospect_id=new.prospect_id and a.status='terminee'
 ) then
  raise exception 'Une ACD signée est obligatoire avant la demande de cotation.';
 end if;
 return new;
end;
$$;
create trigger atlas_quote_acd before insert on public.affaires
 for each row execute function private.atlas_require_acd();

-- Historique terrain lié aux fiches CRM. La relance reste celle de la fiche.
create table public.field_visits(
 id uuid primary key default gen_random_uuid(),
 prospect_id uuid not null references public.prospects(id) on delete cascade,
 author_id uuid not null default auth.uid() references public.profiles(id),
 visited_on date not null,
 outcome text not null check(outcome in ('À contacter','Contacté','Rappel','Rendez-vous','Sans réponse','KO')),
 note text not null default '' check(length(note)<=1500),
 created_at timestamptz not null default now()
);
create index field_visits_prospect on public.field_visits(prospect_id);
create index field_visits_author on public.field_visits(author_id,created_at desc);
alter table public.field_visits enable row level security;
revoke all on public.field_visits from public,anon,authenticated;
grant select,insert on public.field_visits to authenticated;
create policy visits_visible on public.field_visits for select to authenticated using(
 (select public.is_admin()) or (author_id=(select auth.uid()) and (select private.has_permission('crm'))
 and exists(select 1 from public.prospects p where p.id=prospect_id and p.assigned_to=(select auth.uid()) and p.deleted_at is null)));
create policy visits_create on public.field_visits for insert to authenticated with check(
 author_id=(select auth.uid()) and ((select public.is_admin()) or (select private.has_permission('crm')))
 and exists(select 1 from public.prospects p where p.id=prospect_id and p.assigned_to=(select auth.uid()) and p.deleted_at is null));

create function public.atlas_visit(p_emails text[],p_prospect uuid,p_day date,p_outcome text,p_note text,p_action text,p_due date)
returns integer language plpgsql security invoker set search_path='' as $$
declare address text; pid uuid; n integer:=0;
begin
 if auth.uid() is null or not (public.is_admin() or private.has_permission('crm')) then raise exception 'Accès refusé';end if;
 if p_day is null or p_day>(now() at time zone 'Europe/Paris')::date then raise exception 'Date de visite invalide';end if;
 if p_outcome='KO' then
  if nullif(trim(p_note),'') is null then raise exception 'Motif obligatoire';end if;
  p_action:=null;p_due:=null;
 elsif nullif(trim(p_action),'') is null or p_due is null then raise exception 'Prochaine action et date obligatoires';
 end if;
 if p_prospect is null then
  if coalesce(cardinality(p_emails),0) not between 1 and 100 or p_outcome<>'À contacter' then raise exception 'Lot invalide';end if;
  for address in select distinct lower(trim(value)) from unnest(p_emails) t(value) order by 1 loop
   if address is null or length(address)>254 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'Adresse invalide';end if;
   perform pg_advisory_xact_lock(hashtext(auth.uid()::text),hashtext(address));
   if exists(select 1 from public.prospects where deleted_at is null and lower(trim(mail))=address) then continue;end if;
   insert into public.prospects(mail,stage,assigned_to,created_by,next_action,next_action_date)
    values(address,'Rappels',auth.uid(),auth.uid(),p_action,p_due) returning id into pid;
   insert into public.field_visits(prospect_id,visited_on,outcome,note) values(pid,p_day,p_outcome,p_note);
   n:=n+1;
  end loop;
 else
  update public.prospects set next_action=p_action,next_action_date=p_due,
   stage=case when p_outcome='KO' then 'KO' else stage end,
   ko_reason=case when p_outcome='KO' then p_note else ko_reason end
   where id=p_prospect and assigned_to=auth.uid() and deleted_at is null and stage in ('Rappels','NRP','Demande de facture')
   returning id into pid;
  if pid is null then raise exception 'Fiche indisponible ou déjà dans le pipeline';end if;
  insert into public.field_visits(prospect_id,visited_on,outcome,note) values(pid,p_day,p_outcome,p_note);
  n:=1;
 end if;
 return n;
end;
$$;
revoke all on function public.atlas_visit(text[],uuid,date,text,text,text,date) from public,anon;
grant execute on function public.atlas_visit(text[],uuid,date,text,text,text,date) to authenticated;

-- L'ADV constate la signature. Le commercial déclenche ensuite la cotation.
CREATE OR REPLACE FUNCTION private.adv_acd_status(p_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.acd_requests; p public.prospects;
begin
 if not private.can_process_adv() then raise exception 'Accès ADV refusé' using errcode='42501'; end if;
 if p_status is null or p_status not in ('a_traiter','en_cours','envoyee','terminee','annulee') then raise exception 'Statut invalide'; end if;
 select * into r from public.acd_requests where id=p_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 select * into p from public.prospects where id=r.prospect_id and deleted_at is null for update;
 if not found then raise exception 'Prospect introuvable'; end if;
 update public.acd_requests set status=p_status,processed_by=auth.uid(),processed_at=case when p_status in ('terminee','annulee') then now() else null end where id=p_id;
end $function$;
