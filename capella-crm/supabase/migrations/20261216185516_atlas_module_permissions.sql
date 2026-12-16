-- Droits directs et cumulables. Les comptes CRM pouvaient déjà travailler sur le terrain.
alter table public.profiles drop constraint profiles_permissions_known;
alter table public.profiles add constraint profiles_permissions_known check (
 permissions <@ array['administration','crm','terrain','comptabilite','apporteur','adv','qualite','equipe',
 'belgique_lecture','belgique_centre','belgique_encodage','email','crm_gestion','crm_lecture_globale','export']::text[]
 and array_position(permissions,null) is null
);
update public.profiles set permissions=array_append(permissions,'terrain')
 where 'crm'=any(permissions) and not ('terrain'=any(permissions)) and not ('administration'=any(permissions));

create index if not exists atlas_visits_author_prospect on public.field_visits(author_id,prospect_id);
create function private.terrain_owned(pid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.has_permission('terrain') and exists(
 select 1 from public.field_visits v join public.prospects p on p.id=v.prospect_id
 where v.author_id=auth.uid() and p.assigned_to=auth.uid() and p.deleted_at is null and v.prospect_id=pid);
$$;
revoke all on function private.terrain_owned(uuid) from public,anon;
grant execute on function private.terrain_owned(uuid) to authenticated;

-- L'écriture initiale du contact et de la visite reste atomique. Un compte Terrain
-- ne peut pas rattacher arbitrairement un prospect de Vente à sa tournée.
alter policy visits_visible on public.field_visits using ((select public.is_admin()) or
 (author_id=(select auth.uid()) and private.terrain_owned(prospect_id)));
alter policy visits_create on public.field_visits with check (
 author_id=(select auth.uid()) and ((select public.is_admin()) or private.terrain_owned(prospect_id)));
do $migration$
declare body text;
begin
 body:=pg_get_functiondef('public.atlas_visit(text[],uuid,date,text,text,text,date)'::regprocedure);
 body:=replace(body,'FUNCTION public.atlas_visit','FUNCTION private.atlas_visit');
 body:=replace(body,'private.has_permission(''crm'')','private.has_permission(''terrain'')');
 body:=replace(body,'where deleted_at is null and lower(trim(mail))=address','where assigned_to=auth.uid() and deleted_at is null and lower(trim(mail))=address');
 body:=replace(body,'where id=p_prospect and assigned_to=auth.uid()', 'where id=p_prospect and assigned_to=auth.uid() and (public.is_admin() or private.terrain_owned(p_prospect))');
 if position('private.terrain_owned(p_prospect)' in body)=0 or position('private.has_permission(''terrain'')' in body)=0 then raise exception 'Version de la saisie terrain inconnue';end if;
 execute body;
end $migration$;
alter function private.atlas_visit(text[],uuid,date,text,text,text,date) security definer;
alter function private.atlas_visit(text[],uuid,date,text,text,text,date) set search_path='';
create or replace function public.atlas_visit(p_emails text[],p_prospect uuid,p_day date,p_outcome text,p_note text,p_action text,p_due date)
 returns integer language sql security invoker set search_path='' as $$
 select private.atlas_visit(p_emails,p_prospect,p_day,p_outcome,p_note,p_action,p_due);
$$;
revoke all on function private.atlas_visit(text[],uuid,date,text,text,text,date),public.atlas_visit(text[],uuid,date,text,text,text,date) from public,anon;
grant execute on function private.atlas_visit(text[],uuid,date,text,text,text,date),public.atlas_visit(text[],uuid,date,text,text,text,date) to authenticated;

-- Conserver les politiques de propriété. Étendre uniquement les filtres de module
-- des tables nécessaires aux fiches, pièces, demandes ACD et cotations Terrain.
do $migration$
declare r record; expr text; condition text; q text; chk text;
begin
 for r in select * from pg_policies where
 (schemaname='public' and policyname in ('permissions_read','permissions_insert','permissions_update','permissions_delete')
  and tablename in ('prospects','affaires','pieces_jointes','acd_requests','acd_request_meters','prospect_compteurs','entreprises','calendar_events','prospect_notes','prospect_contacts','crm_contacts','contact_entreprises','contrats_energie','affaire_stages','prospect_stages','fournisseurs'))
 or (schemaname='storage' and tablename='objects' and policyname='permissions_storage')
 loop
  if position('crm' in coalesce(r.qual,r.with_check,''))=0 or
     (r.tablename='prospects' and r.cmd in ('INSERT','DELETE')) then continue;end if;
  condition:=case
   when r.tablename='objects' then $paths$bucket_id='pieces-jointes' and (
    (split_part(name,'/',1)='prospects' and exists(select 1 from public.prospects p where p.id::text=split_part(objects.name,'/',2) and private.terrain_owned(p.id))) or
    (split_part(name,'/',1)='affaires' and exists(select 1 from public.affaires a where a.id::text=split_part(objects.name,'/',2) and a.commercial_id=auth.uid() and private.terrain_owned(a.prospect_id))))$paths$
   when r.tablename='prospects' then 'private.terrain_owned(id)'
   when r.tablename='affaires' then 'commercial_id=auth.uid() and private.terrain_owned(prospect_id)'
   when r.tablename in ('acd_requests','prospect_compteurs','calendar_events','prospect_notes','prospect_contacts') then 'private.terrain_owned(prospect_id)'
   when r.tablename='acd_request_meters' then 'exists(select 1 from public.acd_requests a where a.id=request_id and private.terrain_owned(a.prospect_id))'
   when r.tablename='pieces_jointes' then 'private.terrain_owned(prospect_id) or exists(select 1 from public.affaires a where a.id=affaire_id and private.terrain_owned(a.prospect_id))'
   else '(select private.has_permission(''terrain''))' end;
  q:=case when r.qual is null then '' else ' using (('||r.qual||') or ('||condition||'))' end;
  chk:=case when r.with_check is null then '' else ' with check (('||r.with_check||') or ('||condition||'))' end;
  execute format('alter policy %I on %I.%I',r.policyname,r.schemaname,r.tablename)||q||chk;
 end loop;
 expr:=pg_get_functiondef('public.transfer_prospect_to_quote(uuid)'::regprocedure);
 expr:=replace(expr,'private.has_permission(''crm'')','private.has_permission(''crm'') or private.terrain_owned(p_prospect_id)');
 if position('private.terrain_owned(p_prospect_id)' in expr)=0 then raise exception 'Version du transfert inconnue';end if;
 execute expr;
end $migration$;

create function private.atlas_terrain_total() returns numeric language sql stable security definer set search_path='' as $$
 select coalesce(sum(a.commission*p.commission_rate),0)
 from public.affaires a join public.profiles p on p.id=a.commercial_id
 where a.commercial_id=auth.uid() and a.stage='Signé' and a.deleted_at is null
 and (public.is_admin() or private.has_permission('terrain'))
 and exists(select 1 from public.field_visits v where v.author_id=auth.uid() and v.prospect_id=a.prospect_id);
$$;
create function public.atlas_terrain_total() returns numeric language sql security invoker set search_path='' as $$select private.atlas_terrain_total()$$;
revoke all on function private.atlas_terrain_total(),public.atlas_terrain_total() from public,anon;
grant execute on function private.atlas_terrain_total(),public.atlas_terrain_total() to authenticated;

-- Comptabilité indépendante de la gestion des comptes.
create function private.atlas_accounting() returns boolean language sql stable security invoker set search_path='' as $$
 select public.is_admin() or private.has_permission('comptabilite');
$$;
revoke all on function private.atlas_accounting() from public,anon;
grant execute on function private.atlas_accounting() to authenticated;

-- France : projection minimale sans accès aux comptes ni aux dossiers opérationnels.
create function private.atlas_france_ledger() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.atlas_accounting() then raise exception 'Accès comptabilité refusé' using errcode='42501';end if;
 return jsonb_build_object(
 'affaires',coalesce((select jsonb_agg(r) from (select commercial_id,apporteur_id,stage,date_signature,commission,raison_sociale,ref from public.affaires where deleted_at is null order by id) r),'[]'::jsonb),
 'profils',coalesce((select jsonb_agg(r) from (select id,full_name,commission_rate from public.profiles p where exists(select 1 from public.affaires a where a.commercial_id=p.id and a.deleted_at is null) order by full_name) r),'[]'::jsonb),
 'apporteurs',coalesce((select jsonb_agg(r) from (select id,name,commission_rate,payment_status,is_active from public.apporteurs order by name) r),'[]'::jsonb));
end;
$$;
create function public.atlas_france_ledger() returns jsonb language sql security invoker set search_path='' as $$select private.atlas_france_ledger()$$;
create function private.atlas_set_payment(p_id uuid,p_previous text,p_status text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.atlas_accounting() then raise exception 'Accès comptabilité refusé' using errcode='42501';end if;
 if p_status is null or p_status not in ('En attente','À payer','Payé') then raise exception 'Statut non reconnu';end if;
 update public.apporteurs set payment_status=p_status where id=p_id and payment_status=p_previous;
 if not found then raise exception 'Statut modifié ou apporteur introuvable';end if;
end;
$$;
create function public.atlas_set_payment(p_id uuid,p_previous text,p_status text) returns void language sql security invoker set search_path='' as $$select private.atlas_set_payment(p_id,p_previous,p_status)$$;
revoke all on function private.atlas_france_ledger(),public.atlas_france_ledger(),private.atlas_set_payment(uuid,text,text),public.atlas_set_payment(uuid,text,text) from public,anon;
grant execute on function private.atlas_france_ledger(),public.atlas_france_ledger(),private.atlas_set_payment(uuid,text,text),public.atlas_set_payment(uuid,text,text) to authenticated;

-- Belgique : lecture des données financières, sans droit de gestion du catalogue.
do $migration$
declare t text; body text; f regprocedure;
begin
 foreach t in array array['be_contracts','be_statement_lines','be_supplier_billing','be_cycle_tracking','be_deductions','be_invoices','be_imports','be_contract_history','be_products'] loop
  execute format('create policy accounting_read on public.%I for select to authenticated using ((select private.atlas_accounting()))',t);
  if t<>'be_products' then
   execute format('alter policy atlas_finance_scope on public.%I using ((select private.atlas_accounting()))',t);
   execute format('alter policy permissions_read on public.%I using ((select private.atlas_accounting()))',t);
  else
   select qual into body from pg_policies where schemaname='public' and tablename=t and policyname='permissions_read';
   execute format('alter policy permissions_read on public.%I using ((%s) or (select private.atlas_accounting()))',t,body);
  end if;
 end loop;
 foreach t in array array['be_cycle_tracking','be_supplier_billing','be_invoices'] loop
  execute format('alter policy permissions_update on public.%I using ((select private.atlas_accounting())) with check ((select private.atlas_accounting()))',t);
  execute format('create policy accounting_update on public.%I for update to authenticated using ((select private.atlas_accounting())) with check ((select private.atlas_accounting()))',t);
  if t<>'be_invoices' then
   execute format('alter policy permissions_insert on public.%I with check ((select private.atlas_accounting()))',t);
   execute format('create policy accounting_insert on public.%I for insert to authenticated with check ((select private.atlas_accounting()))',t);
  end if;
 end loop;
 -- Réutiliser les contrôles d’import, d’instantané de facture et de reprise en place.
 foreach f in array array['public.be_import(text,text,date,text,jsonb)'::regprocedure,'public.be_create_invoice(text,date,text)'::regprocedure,'private.be_record_deduction(text,text,text,date,integer)'::regprocedure] loop
  body:=pg_get_functiondef(f);
  body:=replace(body,'not public.is_admin()','not private.atlas_accounting()');
  if position('not private.atlas_accounting()' in body)=0 then raise exception 'Contrôle financier non reconnu';end if;
  execute replace(body,'FUNCTION public.be_','FUNCTION private.be_');
 end loop;
end $migration$;
create policy accounting_read on public.be_product_commissions for select to authenticated using ((select private.atlas_accounting()));
grant select on public.be_product_commissions to authenticated;
alter function private.be_import(text,text,date,text,jsonb) security definer;
alter function private.be_import(text,text,date,text,jsonb) set search_path='';
alter function private.be_create_invoice(text,date,text) security definer;
alter function private.be_create_invoice(text,date,text) set search_path='';
create or replace function public.be_import(p_kind text,p_source text,p_date date,p_fingerprint text,p_rows jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.be_import(p_kind,p_source,p_date,p_fingerprint,p_rows)$$;
create or replace function public.be_create_invoice(p_centre text,p_period date,p_reference text) returns uuid language sql security invoker set search_path='' as $$select private.be_create_invoice(p_centre,p_period,p_reference)$$;
revoke all on function private.be_import(text,text,date,text,jsonb),public.be_import(text,text,date,text,jsonb),private.be_create_invoice(text,date,text),public.be_create_invoice(text,date,text) from public,anon;
grant execute on function private.be_import(text,text,date,text,jsonb),public.be_import(text,text,date,text,jsonb),private.be_create_invoice(text,date,text),public.be_create_invoice(text,date,text) to authenticated;

-- Un opérateur ADV peut traiter la demande sans la déclencher à la place du partenaire.
do $migration$
declare body text;
begin
 body:=pg_get_functiondef('private.partner_command(text,uuid,jsonb)'::regprocedure);
 body:=replace(body,'if p_action=''submit'' then',
 $guard$if (p_action='quote' or (p_action='message' and p_data->>'kind'='contrat'))
    and (d.owner_id<>me.id or not (me.permissions && array['administration','apporteur']::text[]))
    then raise exception 'Demande réservée au propriétaire du dossier' using errcode='42501';end if;
 if p_action='submit' then$guard$);
 if position('Demande réservée au propriétaire' in body)=0 then raise exception 'Version apporteur inconnue';end if;
 execute body;
end $migration$;
