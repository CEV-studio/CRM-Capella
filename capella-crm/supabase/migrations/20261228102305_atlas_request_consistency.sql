-- Recreate the two API entry points on clean installs. Internal functions
-- still enforce the pilot grant and the relay proof respectively.
grant usage on schema harvey_pilot to authenticated, anon;
CREATE OR REPLACE FUNCTION public.harvey_pilot_agent(proof text, ticket uuid DEFAULT NULL::uuid, data text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select harvey_pilot.agent_exchange(proof,ticket,data)$function$;
CREATE OR REPLACE FUNCTION public.harvey_pilot_crm(action text, ticket uuid DEFAULT NULL::uuid, data text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select harvey_pilot.crm_exchange(action,ticket,data)$function$;
revoke all on function public.harvey_pilot_crm(text,uuid,text) from public,anon;
revoke all on function public.harvey_pilot_agent(text,uuid,text) from public,authenticated;
grant execute on function public.harvey_pilot_crm(text,uuid,text) to authenticated, service_role;
grant execute on function public.harvey_pilot_agent(text,uuid,text) to anon, service_role;

alter table public.acd_requests add column submission_key uuid;
create unique index acd_request_submission on public.acd_requests(requested_by, submission_key)
  where submission_key is not null;
create unique index acd_request_active_including_sent on public.acd_requests(prospect_id)
  where status in ('a_traiter','en_cours','envoyee');
drop index if exists public.idx_acd_requests_one_active;

-- Internal request only. No signing, sending to the prospect or quoting.
-- RLS applies to each write. Lock the prospect before checking for a replay.
create function public.atlas_request_acd(p_id uuid,p_key uuid,p_data jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  lead public.prospects%rowtype;
  req public.acd_requests%rowtype;
  result uuid;
  actor uuid := auth.uid();
  meter record;
  first_pdl text;
  first_pce text;
  expiry date;
begin
  if actor is null or p_key is null or not public.is_active_user() then raise insufficient_privilege; end if;
  select * into lead from public.prospects where id=p_id and deleted_at is null for update;
  if not found or not (public.is_admin() or (lead.assigned_to is not distinct from actor and
     (public.has_permission('crm') or private.terrain_owned(p_id)))) then raise insufficient_privilege; end if;

  select id into result from public.acd_requests
    where requested_by=actor and submission_key=p_key and prospect_id=p_id;
  if found then return result; end if;
  if exists(select from public.acd_requests where prospect_id=p_id and status in ('a_traiter','en_cours','envoyee'))
    then raise unique_violation; end if;

  req := jsonb_populate_record(null::public.acd_requests,p_data);
  if req.siret is null or req.siret !~ '^[0-9]{14}$' or left(req.siret,9) is distinct from req.siren
     or (regexp_replace(lead.siren,'[[:space:]]','','g') ~ '^[0-9]{9}$'
         and regexp_replace(lead.siren,'[[:space:]]','','g') <> req.siren)
     or coalesce(req.company_postal_code,'') !~ '^[0-9]{5}$'
     or exists(select from unnest(array[req.raison_sociale,req.company_address,req.company_city,
       req.signatory_first_name,req.signatory_last_name,req.signatory_email,req.signatory_phone,req.signatory_role]) v
       where nullif(btrim(v),'') is null)
     or coalesce(jsonb_array_length(p_data->'meters'),0)<1 then
    raise exception 'Demande incomplète ou SIRET incohérent';
  end if;
  insert into public.acd_requests(prospect_id,requested_by,submission_key,raison_sociale,siren,siret,
    company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,
    signatory_email,signatory_phone,signatory_capacity,signatory_role,notes)
  values(p_id,actor,p_key,req.raison_sociale,req.siren,req.siret,req.company_address,req.company_postal_code,
    req.company_city,req.signatory_first_name,req.signatory_last_name,req.signatory_email,req.signatory_phone,
    req.signatory_capacity,req.signatory_role,req.notes) returning id into result;

  for meter in select m.*,ord-1 as pos from jsonb_array_elements(p_data->'meters') with ordinality t(obj,ord)
    cross join lateral jsonb_to_record(t.obj) m(energy_type text,identifier text,contract_expiry date,
      address text,postal_code text,city text)
  loop
    if coalesce(meter.postal_code,'') !~ '^[0-9]{5}$' or coalesce(btrim(meter.address),'')=''
       or coalesce(btrim(meter.city),'')='' or not isfinite(meter.contract_expiry)
       or exists(select from public.acd_request_meters where request_id=result
          and identifier=meter.identifier and energy_type=meter.energy_type) then
      raise exception 'Compteur incomplet ou en double';
    end if;
    insert into public.acd_request_meters(request_id,position,energy_type,identifier,contract_expiry,address,postal_code,city)
    values(result,meter.pos,meter.energy_type,meter.identifier,meter.contract_expiry,meter.address,meter.postal_code,meter.city);
    update public.prospect_compteurs set entreprise_id=lead.entreprise_id,siret=req.siret,
      date_echeance=meter.contract_expiry,adresse=meter.address,code_postal=meter.postal_code,ville=meter.city
      where prospect_id=p_id and type_energie=meter.energy_type and numero=meter.identifier and archived_at is null;
    if not found then
      insert into public.prospect_compteurs(prospect_id,entreprise_id,type_energie,numero,siret,date_echeance,adresse,code_postal,ville)
      values(p_id,lead.entreprise_id,meter.energy_type,meter.identifier,req.siret,meter.contract_expiry,meter.address,meter.postal_code,meter.city);
    end if;
    if meter.energy_type='electricite' then first_pdl:=coalesce(first_pdl,meter.identifier);
    else first_pce:=coalesce(first_pce,meter.identifier); end if;
    expiry:=least(expiry,meter.contract_expiry);
  end loop;

  update public.prospects set raison_sociale=req.raison_sociale,siren=req.siren,prenom=req.signatory_first_name,
    nom=req.signatory_last_name,mail=req.signatory_email,tel_mobile=req.signatory_phone,code_postal=req.company_postal_code,
    pdl=coalesce(first_pdl,pdl),pce=coalesce(first_pce,pce),date_fin_contrat=expiry,stage='Demande ACD',last_action_at=now()
    where id=p_id;
  if not found then raise insufficient_privilege; end if;
  if lead.entreprise_id is not null then
    update public.entreprises set raison_sociale=req.raison_sociale,siren=req.siren,adresse=req.company_address,
      code_postal=req.company_postal_code,ville=req.company_city where id=lead.entreprise_id;
    if not found then raise insufficient_privilege; end if;
  end if;
  return result;
end $$;
revoke all on function public.atlas_request_acd(uuid,uuid,jsonb) from public,anon,service_role;
grant execute on function public.atlas_request_acd(uuid,uuid,jsonb) to authenticated;
