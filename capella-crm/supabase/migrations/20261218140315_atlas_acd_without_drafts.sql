-- Preserve previous data without opening an editable pre-ACD stage.
alter table public.partner_dossiers alter column acd_status drop default,
 drop constraint partner_dossiers_acd_status_check;
update public.partner_dossiers set acd_status='archivee'
 where acd_status='brouillon' and acd_request_id is null;
alter table public.partner_dossiers add constraint partner_dossiers_acd_status_check check (
 (acd_status='archivee' and acd_request_id is null) or
 (acd_status in ('en_preparation','envoyee','signee','annulee') and acd_request_id is not null)
);

create function private.protect_old_partner_entries() returns trigger
 language plpgsql set search_path='' as $$
begin
 if new.acd_status='archivee' then
  raise exception 'Seule une demande d’ACD complète peut être enregistrée.';
 end if;
 return new;
end $$;
revoke all on function private.protect_old_partner_entries() from public, anon, authenticated;
create trigger protect_old_partner_entries before insert or update on public.partner_dossiers
 for each row execute function private.protect_old_partner_entries();

-- The file is uploaded first, under its future prospect UUID. No prospect or
-- dossier is created until all uploads succeed. Existing prospect ACLs take
-- over automatically after commit (including for ADV).
create function private.pending_partner_invoice(path text) returns boolean
 language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and
   (private.has_permission('apporteur') or public.is_admin()) and
   case when path ~ '^prospects/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/acd/[a-f0-9-]{36}[.](pdf|jpg|png)$'
    then not exists(select from public.prospects p where p.id=split_part(path,'/',2)::uuid)
    else false end;
$$;
revoke all on function private.pending_partner_invoice(text) from public, anon;
grant execute on function private.pending_partner_invoice(text) to authenticated;
create policy partner_invoice_upload on storage.objects for insert to authenticated
 with check (bucket_id='pieces-jointes' and owner_id=(select auth.uid())::text and private.pending_partner_invoice(name));
create policy partner_invoice_preview on storage.objects for select to authenticated
 using (bucket_id='pieces-jointes' and owner_id=(select auth.uid())::text and private.pending_partner_invoice(name));
create policy partner_invoice_discard on storage.objects for delete to authenticated
 using (bucket_id='pieces-jointes' and owner_id=(select auth.uid())::text and private.pending_partner_invoice(name));

CREATE OR REPLACE FUNCTION private.partner_command(p_action text, p_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare invoice jsonb; file_data jsonb; me public.profiles; d public.partner_dossiers; q public.partner_quotes; payload jsonb; m jsonb;
 pid uuid; rid uuid; aid uuid; result_id uuid; first_pdl text; first_pce text; expiry date;
begin
 select * into me from public.profiles where id=auth.uid() and is_active;
 if me.id is null or not (me.permissions && array['administration','adv','apporteur']::text[]) then raise exception 'Accès refusé'; end if;
 if not (me.permissions && array['administration','apporteur']::text[]) and p_action not in ('read','quote','documents','message') then raise exception 'Action ADV refusée' using errcode='42501'; end if;
 if p_action in ('submit','resend') and not ('administration'=any(me.permissions)) and (not ('apporteur'=any(me.permissions)) or exists(select 1 from public.partner_dossiers where id=p_id and owner_id<>me.id)) then raise exception 'Accès au dossier personnel refusé' using errcode='42501'; end if;
 if p_action='read' then
  update public.crm_notifications set read_at=now() where id=p_id and recipient_id=me.id;
  return p_id;
 end if;
 if p_action='draft' then raise exception 'Actualisez la page pour transmettre une demande complète.';end if;
 if p_action='submit' then
  if p_id is null then raise exception 'Identifiant obligatoire'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 end if;
 select * into d from public.partner_dossiers where id=p_id for update;
 if not found and p_action='submit' then
  d.id:=p_id;d.owner_id:=me.id;d.prospect_id:=p_id;
 elsif not found or (d.owner_id<>me.id and not (me.permissions && array['administration','adv']::text[])) then
  raise exception 'Dossier introuvable';
 end if;
 result_id:=d.id;
 if d.acd_status='archivee' and p_action<>'submit' then raise exception 'Archive en lecture seule';end if;
 if (p_action='quote' or (p_action='message' and p_data->>'kind'='contrat'))
    and (d.owner_id<>me.id or not (me.permissions && array['administration','apporteur']::text[]))
    then raise exception 'Demande réservée au propriétaire du dossier' using errcode='42501';end if;
 if p_action='submit' then
  if d.owner_id<>me.id then raise exception 'Demande réservée au propriétaire';end if;
  if d.acd_request_id is not null then return d.id; end if;
  payload:=p_data-'invoices';
  if exists(select 1 from unnest(array['raison_sociale','siret','company_address','company_postal_code','company_city','signatory_first_name','signatory_last_name','signatory_email','signatory_phone','signatory_role']) k where length(trim(coalesce(payload->>k,'')))=0) then raise exception 'Complétez toutes les informations obligatoires'; end if;
  if payload->>'siret' !~ '^[0-9]{14}$' or payload->>'company_postal_code' !~ '^[0-9]{5}$' or payload->>'signatory_email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'SIRET, code postal ou email invalide'; end if;
  if coalesce(payload->>'signatory_capacity','') not in ('representant_legal','mandataire') then raise exception 'Qualité du signataire invalide'; end if;
  if jsonb_typeof(payload->'meters') is distinct from 'array' or jsonb_array_length(payload->'meters')=0 then raise exception 'Ajoutez un compteur'; end if;
  for m in select * from jsonb_array_elements(payload->'meters') loop
   if coalesce(m->>'energy_type','') not in ('electricite','gaz') or coalesce(m->>'identifier','') !~ '^[0-9]{14}$' or coalesce(m->>'contract_expiry','')='' or coalesce(m->>'address','')='' or coalesce(m->>'postal_code','') !~ '^[0-9]{5}$' or coalesce(m->>'city','')='' then raise exception 'Compteur incomplet'; end if;
   perform (m->>'contract_expiry')::date;
  end loop;

  if d.acd_status is null then
   insert into public.prospects(id,raison_sociale,siren,assigned_to,created_by)
   values(d.prospect_id,payload->>'raison_sociale',left(payload->>'siret',9),me.id,me.id);
  end if;
  for invoice in select * from jsonb_array_elements(p_data->'invoices') loop
   select o.metadata into file_data from storage.objects o
    where o.bucket_id='pieces-jointes' and o.name=invoice->>'path' and o.owner_id=me.id::text
      and o.name ~ ('^prospects/'||d.prospect_id::text||'/acd/[a-f0-9-]{36}[.](pdf|jpg|png)$')
    for share;
   if not found or coalesce(file_data->>'mimetype','') not in ('application/pdf','image/png','image/jpeg')
    or coalesce((file_data->>'size')::bigint,0) not between 1 and 10485760
    or nullif(trim(invoice->>'name'),'') is null
    or exists(select from public.pieces_jointes where bucket_path=invoice->>'path')
    then raise exception 'Facture absente, invalide ou déjà utilisée.';end if;
   insert into public.pieces_jointes(type,prospect_id,bucket_path,file_name,mime,taille,uploaded_by)
   values('Facture',d.prospect_id,invoice->>'path',invoice->>'name',file_data->>'mimetype',(file_data->>'size')::bigint,me.id);
  end loop;
  if not exists(select 1 from public.pieces_jointes where prospect_id=d.prospect_id and type='Facture') then raise exception 'Ajoutez au moins une facture'; end if;
  insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role,notes)
  values(d.prospect_id,d.owner_id,payload->>'raison_sociale',left(payload->>'siret',9),payload->>'siret',payload->>'company_address',payload->>'company_postal_code',payload->>'company_city',payload->>'signatory_first_name',payload->>'signatory_last_name',payload->>'signatory_email',payload->>'signatory_phone',payload->>'signatory_capacity',payload->>'signatory_role',payload->>'notes') returning id into rid;
  for m in select * from jsonb_array_elements(payload->'meters') loop
   insert into public.acd_request_meters(request_id,energy_type,identifier,contract_expiry,address,postal_code,city) values(rid,m->>'energy_type',m->>'identifier',(m->>'contract_expiry')::date,m->>'address',m->>'postal_code',m->>'city');
   insert into public.prospect_compteurs(prospect_id,entreprise_id,type_energie,numero,siret,date_echeance,adresse,code_postal,ville)
   select d.prospect_id,p.entreprise_id,m->>'energy_type',m->>'identifier',payload->>'siret',(m->>'contract_expiry')::date,m->>'address',m->>'postal_code',m->>'city' from public.prospects p where p.id=d.prospect_id;
  end loop;
  select min(x->>'identifier') filter(where x->>'energy_type'='electricite'), min(x->>'identifier') filter(where x->>'energy_type'='gaz'), min((x->>'contract_expiry')::date) into first_pdl,first_pce,expiry from jsonb_array_elements(payload->'meters') x;
  update public.prospects set raison_sociale=payload->>'raison_sociale',siren=left(payload->>'siret',9),nom=payload->>'signatory_last_name',prenom=payload->>'signatory_first_name',mail=payload->>'signatory_email',tel_mobile=payload->>'signatory_phone',code_postal=payload->>'company_postal_code',pdl=first_pdl,pce=first_pce,date_fin_contrat=expiry,stage='Demande ACD' where id=d.prospect_id;
  update public.entreprises set raison_sociale=payload->>'raison_sociale',siren=left(payload->>'siret',9),adresse=payload->>'company_address',code_postal=payload->>'company_postal_code',ville=payload->>'company_city' where id=(select entreprise_id from public.prospects where id=d.prospect_id);
  if d.acd_status is null then
   insert into public.partner_dossiers(id,owner_id,prospect_id,company_name,siret,details,acd_status,acd_request_id)
   values(d.id,me.id,d.prospect_id,payload->>'raison_sociale',payload->>'siret',payload,'en_preparation',rid);
  else
   update public.partner_dossiers set details=payload,company_name=payload->>'raison_sociale',
    siret=payload->>'siret',acd_status='en_preparation',acd_request_id=rid where id=d.id;
  end if;
  perform private.partner_notify(d.id,'Nouvelle demande d’ACD',payload->>'raison_sociale',true);
 elsif p_action='resend' then
  if d.acd_status<>'envoyee' then raise exception 'Le renvoi concerne uniquement une ACD en attente de signature'; end if;
  if d.last_resend_at>now()-interval '5 minutes' then raise exception 'Une demande de renvoi vient déjà d’être transmise'; end if;
  update public.partner_dossiers set last_resend_at=now() where id=d.id;
  perform private.partner_notify(d.id,'Renvoi d’ACD demandé',d.company_name,true);
 elsif p_action='quote' then
  if d.acd_status<>'signee' then raise exception 'L’ACD doit être signée avant de demander une cotation'; end if;
  select * into q from public.partner_quotes where request_key=(p_data->>'request_key')::uuid;
  if found then
   if q.dossier_id<>d.id then raise exception 'Référence invalide'; end if;
   return q.id;
  end if;
  if nullif(p_data->>'start_date','') is null or nullif(p_data->>'end_date','') is null or nullif(p_data->>'quote_date','') is null or length(trim(coalesce(p_data->>'comment','')))=0 then raise exception 'Dates et commentaire obligatoires'; end if;
  if (p_data->>'end_date')::date<=(p_data->>'start_date')::date then raise exception 'La fin du contrat doit être après son début'; end if;
  if jsonb_typeof(p_data->'meters') is distinct from 'array' or jsonb_array_length(p_data->'meters')=0 then raise exception 'Ajoutez un PDL/PCE'; end if;
  for m in select * from jsonb_array_elements(p_data->'meters') loop
   if coalesce(m->>'energy_type','') not in ('electricite','gaz') or coalesce(m->>'identifier','') !~ '^[0-9]{14}$' then raise exception 'PDL/PCE invalide'; end if;
  end loop;
  select string_agg(x->>'identifier',', ') filter(where x->>'energy_type'='electricite'),string_agg(x->>'identifier',', ') filter(where x->>'energy_type'='gaz') into first_pdl,first_pce from jsonb_array_elements(p_data->'meters') x;
  insert into public.affaires(commercial_id,prospect_id,raison_sociale,siren,nom,prenom,mail,telephone,type_energie,pdl_elec,pce_gaz,date_debut,date_echeance,notes,created_by)
  values(d.owner_id,d.prospect_id,d.company_name,left(d.siret,9),d.details->>'signatory_last_name',d.details->>'signatory_first_name',d.details->>'signatory_email',d.details->>'signatory_phone',case when first_pdl is not null and first_pce is not null then 'Élec+Gaz' when first_pdl is not null then 'Électricité' else 'Gaz' end,first_pdl,first_pce,(p_data->>'start_date')::date,(p_data->>'end_date')::date,p_data->>'comment',me.id) returning id into aid;
  insert into public.partner_quotes(dossier_id,affaire_id,request_key,start_date,end_date,quote_date,meters,is_regie,offer_market,offer_other,comment)
  values(d.id,aid,(p_data->>'request_key')::uuid,(p_data->>'start_date')::date,(p_data->>'end_date')::date,(p_data->>'quote_date')::date,p_data->'meters',coalesce((p_data->>'is_regie')::boolean,false),coalesce((p_data->>'offer_market')::boolean,false),coalesce((p_data->>'offer_other')::boolean,false),p_data->>'comment') returning id into result_id;
  update public.prospects set stage='Demande de cotation' where id=d.prospect_id;
  perform private.partner_notify(d.id,'Nouvelle demande de cotation',d.company_name||' — cotation souhaitée le '||(p_data->>'quote_date'),true);
 elsif p_action='documents' then
  if not (me.permissions && array['administration','adv']::text[]) then raise exception 'Accès administrateur requis'; end if;
  perform private.partner_notify(d.id,'Documents disponibles',d.company_name||' — consultez les nouveaux documents dans votre dossier.',false);
 elsif p_action='message' then
  if coalesce(p_data->>'kind','message') not in ('message','contrat') then raise exception 'Type de message invalide'; end if;
  if nullif(p_data->>'quote_id','') is not null then
   select * into q from public.partner_quotes where id=(p_data->>'quote_id')::uuid and dossier_id=d.id;
   if not found then raise exception 'Cotation introuvable'; end if;
  elsif p_data->>'kind'='contrat' then raise exception 'Sélectionnez la cotation pour le contrat'; end if;
  insert into public.partner_messages(dossier_id,quote_id,author_id,kind,body) values(d.id,q.id,me.id,coalesce(p_data->>'kind','message'),p_data->>'body');
  perform private.partner_notify(d.id,case when p_data->>'kind'='contrat' then 'Envoi de contrat demandé' else 'Nouveau message' end,d.company_name||' — '||(p_data->>'body'),not (me.permissions && array['administration','adv']::text[]));
 else raise exception 'Action inconnue';
 end if;
 return result_id;
end $function$;
