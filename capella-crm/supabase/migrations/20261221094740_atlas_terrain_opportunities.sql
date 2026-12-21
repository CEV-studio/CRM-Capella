-- Une opportunité peut être déclarée directement, sans inventer une visite physique.
create table public.terrain_opportunities (
 prospect_id uuid primary key references public.prospects(id) on delete cascade,
 owner_id uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create index terrain_opportunities_owner on public.terrain_opportunities(owner_id,prospect_id);
alter table public.terrain_opportunities enable row level security;
revoke all on public.terrain_opportunities from public,anon,authenticated;
grant select on public.terrain_opportunities to authenticated;
grant select,insert,update on public.terrain_opportunities to service_role;
create policy terrain_personal on public.terrain_opportunities for select to authenticated using (
 owner_id=(select auth.uid()) and ((select public.is_admin()) or (select private.has_permission('terrain')))
 and exists(select 1 from public.prospects p where p.id=terrain_opportunities.prospect_id and p.assigned_to=(select auth.uid()) and p.deleted_at is null)
);

create view public.terrain_origins with (security_invoker=true) as
 select prospect_id,author_id from public.field_visits
 union select prospect_id,owner_id from public.terrain_opportunities;
revoke all on public.terrain_origins from public,anon,authenticated;
grant select on public.terrain_origins to authenticated,service_role;

-- Préserver l’ancien dossier et ses clés pour l’audit. Seule l’affectation explicite retire le dossier du portail.
alter table public.partner_dossiers add column terrain_at timestamptz;
create policy partner_channel on public.partner_dossiers as restrictive for all to authenticated
 using (terrain_at is null) with check (terrain_at is null);

-- La commande historique est SECURITY DEFINER. Faire le même contrôle après son verrou de ligne.
do $patch$
declare
 src text:=pg_get_functiondef('private.partner_command(text,uuid,jsonb)'::regprocedure);
 needle text:='select * into d from public.partner_dossiers where id=p_id for update;';
begin
 if strpos(src,needle)=0 then raise exception 'Version inattendue de partner_command';end if;
 execute replace(src,needle,needle||$guard$
 if found and d.terrain_at is not null then raise exception 'Dossier introuvable' using errcode='42501';end if;$guard$);
end $patch$;

CREATE OR REPLACE FUNCTION private.partner_acd_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare did uuid;
begin
  if new.status is distinct from old.status
     and new.status in ('a_traiter','en_cours','envoyee','terminee','annulee') then
    update public.partner_dossiers
    set acd_status = case
      when new.status = 'envoyee' then 'envoyee'
      when new.status = 'terminee' then 'signee'
      when new.status = 'annulee' then 'annulee'
      else 'en_preparation'
    end
    where acd_request_id = new.id and terrain_at is null
    returning id into did;

    if did is not null and new.status = 'terminee' then
      perform private.partner_notify(did,'ACD signée','Vous pouvez maintenant demander une cotation.',false);
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.terrain_owned(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select private.has_permission('terrain') and exists(
 select 1 from public.terrain_origins v join public.prospects p on p.id=v.prospect_id
 where v.author_id=auth.uid() and p.assigned_to=auth.uid() and p.deleted_at is null and v.prospect_id=pid);
$function$
;

CREATE OR REPLACE FUNCTION private.atlas_channels()
 RETURNS TABLE(lead uuid, channel text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with actor as (
   select id,permissions && array['administration','crm_gestion','crm_lecture_globale']::text[] as supervisor
   from public.profiles where id=auth.uid() and is_active and permissions && array['administration','terrain','crm']::text[]
 )
 select distinct v.prospect_id,'terrain' from public.terrain_origins v join actor on v.author_id=actor.id or actor.supervisor
 union all
 select d.prospect_id,'partner' from public.partner_dossiers d join actor on d.owner_id=actor.id or actor.supervisor
 where d.terrain_at is null
$function$
;

CREATE OR REPLACE FUNCTION private.atlas_terrain_total()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(sum(a.commission*p.commission_rate),0)
 from public.affaires a join public.profiles p on p.id=a.commercial_id
 where a.commercial_id=auth.uid() and a.stage='Signé' and a.deleted_at is null
 and (public.is_admin() or private.has_permission('terrain'))
 and exists(select 1 from public.terrain_origins v join public.prospects l on l.id=v.prospect_id where l.deleted_at is null and l.assigned_to=auth.uid() and v.author_id=auth.uid() and v.prospect_id=a.prospect_id);
$function$
;

CREATE OR REPLACE FUNCTION public.atlas_pipeline(p_scope text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null or p_scope is null or p_scope not in ('crm','adv','terrain') or not public.is_active_user()
    or not (public.is_admin() or private.has_permission(p_scope))
 then raise exception 'Accès refusé' using errcode='42501';end if;
 with visits as materialized (
  select lead as prospect_id from private.atlas_channels() where p_scope='crm' and channel='terrain'
  union all select s.prospect_id from public.terrain_origins s join public.prospects p on p.id=s.prospect_id
  where s.author_id=uid and p.assigned_to=uid and p.deleted_at is null and p_scope='terrain'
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
end $function$
;

-- Appliquer aux factures Terrain le même périmètre temporaire que pour un envoi d’ACD apporteur.
-- Les règles d’upload, de lecture et de suppression contrôlent aussi le propriétaire de l’objet.
create or replace function private.pending_partner_invoice(path text) returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and (private.has_permission('apporteur') or private.has_permission('terrain') or public.is_admin()) and
   case when path ~ '^prospects/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/acd/[a-f0-9-]{36}[.](pdf|jpg|png)$'
    then not exists(select from public.prospects p where p.id=split_part(path,'/',2)::uuid)
    else false end;
$$;
alter policy permissions_storage on storage.objects using (((select public.is_active_user()) and ((select public.is_admin()) or (select private.has_permission('crm')) or (select private.has_permission('apporteur')) or (select private.has_permission('adv'))))
 or (bucket_id='pieces-jointes' and (
   (split_part(name,'/',1)='prospects' and exists(select from public.prospects p where p.id::text=split_part(objects.name,'/',2) and private.terrain_owned(p.id)))
   or (split_part(name,'/',1)='affaires' and exists(select from public.affaires a where a.id::text=split_part(objects.name,'/',2) and a.commercial_id=auth.uid() and private.terrain_owned(a.prospect_id)))
   or (owner_id=(select auth.uid())::text and private.pending_partner_invoice(name))))) with check (((select public.is_active_user()) and ((select public.is_admin()) or (select private.has_permission('crm')) or (select private.has_permission('apporteur')) or (select private.has_permission('adv'))))
 or (bucket_id='pieces-jointes' and (
   (split_part(name,'/',1)='prospects' and exists(select from public.prospects p where p.id::text=split_part(objects.name,'/',2) and private.terrain_owned(p.id)))
   or (split_part(name,'/',1)='affaires' and exists(select from public.affaires a where a.id::text=split_part(objects.name,'/',2) and a.commercial_id=auth.uid() and private.terrain_owned(a.prospect_id)))
   or (owner_id=(select auth.uid())::text and private.pending_partner_invoice(name)))));

-- Une seule transaction pour la création complète. Aucun dossier apporteur ni brouillon intermédiaire.
create function private.terrain_submit(p_id uuid,p_data jsonb) returns uuid
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); payload jsonb; m jsonb; invoice jsonb; file_data jsonb;
 rid uuid; first_pdl text; first_pce text; expiry date; pos integer:=0;
begin
 if uid is null or not public.is_active_user() or not(public.is_admin() or private.has_permission('terrain'))
  then raise exception 'Accès Terrain requis' using errcode='42501';end if;
 if p_id is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Demande invalide';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 if exists(select 1 from public.terrain_opportunities t join public.prospects p on p.id=t.prospect_id
  where t.owner_id=uid and p.id=p_id and p.assigned_to=uid and p.deleted_at is null) then return p_id;end if;
 if exists(select from public.prospects where id=p_id) then raise exception 'Demande invalide';end if;
 if jsonb_typeof(p_data->'invoices') is distinct from 'array' or jsonb_array_length(p_data->'invoices') not between 1 and 20
  then raise exception 'Ajoutez de 1 à 20 factures';end if;
 perform pg_advisory_xact_lock(hashtext(uid::text),hashtext(lower(btrim(p_data->>'signatory_email'))));
 perform pg_advisory_xact_lock(hashtext(uid::text),hashtext(p_data->>'siret'));
 if exists(select from public.terrain_origins t join public.prospects p on p.id=t.prospect_id
   join public.acd_requests r on r.prospect_id=p.id
   where t.author_id=uid and p.assigned_to=uid and p.deleted_at is null and r.siret=p_data->>'siret'
    and r.status in ('a_traiter','en_cours','envoyee','terminee') and p.stage not in ('Signé','KO')
    and exists(select from public.acd_request_meters cm join jsonb_array_elements(p_data->'meters') x
      on x->>'identifier'=cm.identifier and x->>'energy_type'=cm.energy_type where cm.request_id=r.id))
  then raise exception 'Une opportunité existe déjà pour ce SIRET et ce compteur. Ouvrez-la dans Opportunités.';end if;
 if exists(select from public.field_visits v join public.prospects p on p.id=v.prospect_id
   where v.author_id=uid and p.assigned_to=uid and p.deleted_at is null and p.stage in ('Rappels','NRP','Demande de facture')
   and lower(trim(p.mail))=lower(trim(p_data->>'signatory_email')) and (p.siren is null or p.siren=left(p_data->>'siret',9)))
  then raise exception 'Cette adresse figure déjà dans Mes visites. Ouvrez la visite et demandez l’ACD depuis sa fiche.';end if;
  payload:=p_data-'invoices';
  if exists(select 1 from unnest(array['raison_sociale','siret','company_address','company_postal_code','company_city','signatory_first_name','signatory_last_name','signatory_email','signatory_phone','signatory_role']) k where length(trim(coalesce(payload->>k,'')))=0) then raise exception 'Complétez toutes les informations obligatoires'; end if;
  if payload->>'siret' !~ '^[0-9]{14}$' or payload->>'company_postal_code' !~ '^[0-9]{5}$' or payload->>'signatory_email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'SIRET, code postal ou email invalide'; end if;
  if coalesce(payload->>'signatory_capacity','') not in ('representant_legal','mandataire') then raise exception 'Qualité du signataire invalide'; end if;
  if jsonb_typeof(payload->'meters') is distinct from 'array' or jsonb_array_length(payload->'meters')=0 then raise exception 'Ajoutez un compteur'; end if;
  if exists(select from jsonb_array_elements(payload->'meters') x group by x->>'energy_type',x->>'identifier' having count(*)>1) then raise exception 'Compteur en double';end if;
  for m in select * from jsonb_array_elements(payload->'meters') loop
   if coalesce(m->>'energy_type','') not in ('electricite','gaz') or coalesce(m->>'identifier','') !~ '^[0-9]{14}$' or coalesce(m->>'contract_expiry','')='' or coalesce(m->>'address','')='' or coalesce(m->>'postal_code','') !~ '^[0-9]{5}$' or coalesce(m->>'city','')='' then raise exception 'Compteur incomplet'; end if;
   perform (m->>'contract_expiry')::date;
  end loop;

   insert into public.prospects(id,raison_sociale,siren,assigned_to,created_by)
   values(p_id,payload->>'raison_sociale',left(payload->>'siret',9),uid,uid);
  insert into public.terrain_opportunities(prospect_id,owner_id) values(p_id,uid);
  for invoice in select * from jsonb_array_elements(p_data->'invoices') loop
   select o.metadata into file_data from storage.objects o
    where o.bucket_id='pieces-jointes' and o.name=invoice->>'path' and o.owner_id=uid::text
      and o.name ~ ('^prospects/'||p_id::text||'/acd/[a-f0-9-]{36}[.](pdf|jpg|png)$')
    for share;
   if not found or coalesce(file_data->>'mimetype','') not in ('application/pdf','image/png','image/jpeg')
    or coalesce((file_data->>'size')::bigint,0) not between 1 and 10485760
    or nullif(trim(invoice->>'name'),'') is null
    or exists(select from public.pieces_jointes where bucket_path=invoice->>'path')
    then raise exception 'Facture absente, invalide ou déjà utilisée.';end if;
   insert into public.pieces_jointes(type,prospect_id,bucket_path,file_name,mime,taille,uploaded_by)
   values('Facture',p_id,invoice->>'path',invoice->>'name',file_data->>'mimetype',(file_data->>'size')::bigint,uid);
  end loop;
  if not exists(select 1 from public.pieces_jointes where prospect_id=p_id and type='Facture') then raise exception 'Ajoutez au moins une facture'; end if;
  insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role,notes)
  values(p_id,uid,payload->>'raison_sociale',left(payload->>'siret',9),payload->>'siret',payload->>'company_address',payload->>'company_postal_code',payload->>'company_city',payload->>'signatory_first_name',payload->>'signatory_last_name',payload->>'signatory_email',payload->>'signatory_phone',payload->>'signatory_capacity',payload->>'signatory_role',payload->>'notes') returning id into rid;
  for m in select * from jsonb_array_elements(payload->'meters') loop
   insert into public.acd_request_meters(request_id,position,energy_type,identifier,contract_expiry,address,postal_code,city) values(rid,pos,m->>'energy_type',m->>'identifier',(m->>'contract_expiry')::date,m->>'address',m->>'postal_code',m->>'city');
   pos:=pos+1;
   insert into public.prospect_compteurs(prospect_id,entreprise_id,type_energie,numero,siret,date_echeance,adresse,code_postal,ville)
   select p_id,p.entreprise_id,m->>'energy_type',m->>'identifier',payload->>'siret',(m->>'contract_expiry')::date,m->>'address',m->>'postal_code',m->>'city' from public.prospects p where p.id=p_id;
  end loop;
  select min(x->>'identifier') filter(where x->>'energy_type'='electricite'), min(x->>'identifier') filter(where x->>'energy_type'='gaz'), min((x->>'contract_expiry')::date) into first_pdl,first_pce,expiry from jsonb_array_elements(payload->'meters') x;
  update public.prospects set raison_sociale=payload->>'raison_sociale',siren=left(payload->>'siret',9),nom=payload->>'signatory_last_name',prenom=payload->>'signatory_first_name',mail=lower(btrim(payload->>'signatory_email')),adresse_entreprise=payload->>'company_address',ville=payload->>'company_city',tel_mobile=payload->>'signatory_phone',code_postal=payload->>'company_postal_code',pdl=first_pdl,pce=first_pce,date_fin_contrat=expiry,stage='Demande ACD' where id=p_id;
  update public.entreprises set raison_sociale=payload->>'raison_sociale',siren=left(payload->>'siret',9),adresse=payload->>'company_address',code_postal=payload->>'company_postal_code',ville=payload->>'company_city' where id=(select entreprise_id from public.prospects where id=p_id);
 return p_id;
end $$;
create function public.terrain_submit(p_id uuid,p_data jsonb) returns uuid
 language sql security invoker set search_path='' as $$select private.terrain_submit(p_id,p_data)$$;
revoke all on function private.terrain_submit(uuid,jsonb),public.terrain_submit(uuid,jsonb) from public,anon;
grant execute on function private.terrain_submit(uuid,jsonb),public.terrain_submit(uuid,jsonb) to authenticated;

-- Opération interne uniquement, sous le rôle de migration. La preuve du rattachement
-- est conservée et l’ACD en attente garde son identifiant et sa file de traitement.
create function private.move_pending_opportunity(p_dossier uuid,p_owner uuid,p_request uuid)
 returns uuid language plpgsql security invoker set search_path='' as $$
declare pid uuid; original timestamptz;
begin
 select d.prospect_id,d.created_at into strict pid,original
 from public.partner_dossiers d join public.profiles u on u.id=d.owner_id
 join public.prospects p on p.id=d.prospect_id
 join public.acd_requests r on r.id=d.acd_request_id and r.prospect_id=p.id
 where d.id=p_dossier and d.owner_id=p_owner and p.assigned_to=p_owner and r.requested_by=p_owner and r.id=p_request
  and u.is_active and 'terrain'=any(u.permissions) and p.deleted_at is null and d.terrain_at is null
  and d.acd_status='en_preparation' and r.status in ('a_traiter','en_cours') and p.stage='Demande ACD'
 for update of d,p,r;
 if exists(select from public.partner_quotes where dossier_id=p_dossier)
  or exists(select from public.partner_messages where dossier_id=p_dossier)
  or exists(select from public.affaires where prospect_id=pid)
  or exists(select from public.acd_requests where prospect_id=pid and id<>p_request)
  or exists(select from public.terrain_origins where prospect_id=pid)
  then raise exception 'Le dossier a évolué. Réexaminer ce transfert.';end if;
 insert into public.terrain_opportunities(prospect_id,owner_id,created_at) values(pid,p_owner,original);
 update public.partner_dossiers set terrain_at=now() where id=p_dossier;
 update public.crm_notifications set href=case when recipient_id=p_owner
    then '/prospection/terrain?vue=fiche&retour=opportunites&id='||pid
    else '/admin/acd?fiche='||p_request end
  where dossier_id=p_dossier and (href like '/partenaires/%' or href='/admin/acd');
 return pid;
end $$;
revoke all on function private.move_pending_opportunity(uuid,uuid,uuid) from public,anon,authenticated,service_role;
