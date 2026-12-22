-- Le dirigeant est un contact. Ne plus recopier son identité dans la société.
CREATE OR REPLACE FUNCTION public.tg_create_prospect_entreprise()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare new_entreprise_id uuid := gen_random_uuid();
begin
  if new.entreprise_id is null then
    insert into public.entreprises (id, raison_sociale, siren, adresse, code_postal, ville, legacy_prospect_id)
    values (
      new_entreprise_id,
      coalesce(nullif(new.raison_sociale, ''), 'Entreprise à compléter'),
      new.siren,
      new.adresse_entreprise,
      new.code_postal,
      new.ville,
      new.id
    );
    update public.prospects set entreprise_id = new_entreprise_id where id = new.id;
  end if;
  return new;
end;
$function$;

-- Les visites unitaires acceptent les mêmes coordonnées que l'import.
-- Elles ne doivent pas remplacer le dernier lot destiné à la messagerie.
CREATE OR REPLACE FUNCTION private.terrain_mail_import(p_rows jsonb, p_day date, p_note text, p_action text, p_due date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); lot uuid:=gen_random_uuid(); rec jsonb; addr text; pid uuid; n int:=0; single_entry boolean;
begin
 if uid is null or not public.is_active_user() or not(public.is_admin() or private.has_permission('terrain')) then raise exception 'Accès Terrain requis';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Lot invalide';end if;
 single_entry:=jsonb_array_length(p_rows)=1 and coalesce(p_rows->0->>'single','')='true';
 for rec in select value from jsonb_array_elements(p_rows) order by lower(btrim(value->>'email')) loop
  addr:=lower(btrim(rec->>'email'));
  if private.atlas_visit(array[addr],null,p_day,'À contacter',p_note,p_action,p_due)<>1 then continue;end if;
  update public.prospects p set
   raison_sociale=nullif(left(btrim(rec->>'company'),200),''),
   prenom=nullif(left(btrim(rec->>'first'),120),''),nom=nullif(left(btrim(rec->>'last'),120),''),
   ville=nullif(left(btrim(rec->>'city'),120),''),tel_mobile=nullif(left(btrim(rec->>'phone'),50),'')
   where p.assigned_to=uid and p.created_by=uid and p.mail=addr and p.deleted_at is null returning id into strict pid;
  if not single_entry then
   insert into public.terrain_mail_items(batch_id,owner_id,prospect_id,recipient) values(lot,uid,pid,addr);
  end if;
  n:=n+1;
 end loop;
 return jsonb_build_object('count',n,'batch',case when n>0 and not single_entry then lot end);
end $function$;

-- Montrer l'identité actuelle dans le suivi sans modifier l'ACD transmise.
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
   select p.id,p.ref,p.assigned_to,p.raison_sociale,p.ville,p.car_electricite,p.car_gaz,p.pce,p.pdl,p.next_action,p.next_action_date,p.date_fin_contrat from public.prospects p join ids on ids.prospect_id=p.id where p.deleted_at is null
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
end $function$;

-- Une personnalisation ne change ni le modèle partagé ni les mails déjà envoyés.
create table public.email_template_overrides (
 profile_id uuid not null references public.profiles(id) on delete cascade,
 template_id uuid not null references public.email_templates(id) on delete cascade,
 subject text not null check (length(btrim(subject)) between 1 and 500 and subject !~ E'[\r\n]'),
 body text not null check (length(btrim(body)) between 1 and 20000),
 primary key(profile_id,template_id)
);
alter table public.email_template_overrides enable row level security;
revoke all on public.email_template_overrides from public,anon,authenticated;
grant select,insert,update,delete on public.email_template_overrides to authenticated;
create policy personal_template on public.email_template_overrides for all to authenticated
 using (profile_id=(select auth.uid()) and exists (
    select from public.profiles p where p.id=(select auth.uid()) and p.is_active
     and not p.must_change_password and p.archived_at is null
     and p.permissions && array['administration','crm','terrain','email']::text[])
   and exists(select from public.email_templates t where t.id=template_id and t.is_active));
