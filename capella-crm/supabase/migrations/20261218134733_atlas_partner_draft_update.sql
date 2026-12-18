-- Keep existing access checks, initial insert and ACD transaction.
-- The old retry branch returned an ID even when a draft edit was never saved.
do $migration$
declare
  body text := replace(pg_get_functiondef('private.partner_command(text,uuid,jsonb)'::regprocedure),chr(13),'');
  original text := $old$  select * into d from public.partner_dossiers where id=p_id;
  if found then
   if d.owner_id<>me.id and not (me.permissions && array['administration','adv']::text[]) then raise exception 'Accès refusé'; end if;
   return d.id;
  end if;$old$;
  replacement text := $new$  if p_data ? 'meters' then
   if jsonb_typeof(p_data->'meters') <> 'array' then raise exception 'Liste de compteurs invalide'; end if;
   if exists(select from jsonb_array_elements(p_data->'meters') item where jsonb_typeof(item)<>'object')
    then raise exception 'Compteur invalide'; end if;
  end if;
  select * into d from public.partner_dossiers where id=p_id for update;
  if found then
   if d.owner_id<>me.id then raise exception 'Accès au dossier personnel refusé' using errcode='42501'; end if;
   if d.acd_status<>'brouillon' or d.acd_request_id is not null then raise exception 'Demande déjà transmise. Rechargez la fiche.'; end if;
   if d.details is distinct from p_data then
    update public.partner_dossiers set company_name=p_data->>'raison_sociale',siret=p_data->>'siret',details=p_data where id=d.id;
    update public.prospects set raison_sociale=p_data->>'raison_sociale',siren=left(p_data->>'siret',9)
     where id=d.prospect_id and assigned_to=me.id and deleted_at is null
       and (raison_sociale,siren) is distinct from (p_data->>'raison_sociale',left(p_data->>'siret',9));
   end if;
   return d.id;
  end if;$new$;
begin
  original := replace(original,chr(13),'');
  if position(original in body)=0 then raise exception 'Version inattendue de partner_command'; end if;
  execute replace(body,original,replacement);
end
$migration$;
