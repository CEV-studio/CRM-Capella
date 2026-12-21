-- One durable alert per new request, across Ventes, Terrain and Apporteurs.
-- Deleting an incomplete request also removes its unsent notification.
alter table public.crm_notifications
  add column acd_request_id uuid references public.acd_requests(id) on delete cascade,
  add column acd_attempts integer not null default 0;
create unique index crm_notifications_acd_once on public.crm_notifications(acd_request_id)
  where acd_request_id is not null;

create function private.queue_new_acd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.crm_notifications
    (recipient_id,actor_id,acd_request_id,title,body,href,email_to,email_status)
  select p.id,new.requested_by,new.id,'Nouvelle demande d’ACD',
    'Entreprise · ' || left(regexp_replace(new.raison_sociale,'[[:cntrl:]]',' ','g'),160)
      || E'\nDemandeur · ' || left(regexp_replace(coalesce(nullif(btrim(a.full_name),''),'Non renseigné'),'[[:cntrl:]]',' ','g'),100)
      || E'\nReçue le ' || to_char(new.submitted_at at time zone 'Europe/Paris','DD/MM/YYYY "à" HH24:MI') || ' (Paris)',
    '/admin/acd?fiche=' || new.id, p.email, 'pending'
  from public.profiles p
  left join public.profiles a on a.id=new.requested_by
  where p.is_active and 'administration'=any(p.permissions) and p.email='jeremy@capellaenergy.fr';
  return new;
end;
$$;
revoke all on function private.queue_new_acd() from public,anon,authenticated;
create trigger queue_new_acd after insert on public.acd_requests
  for each row when (new.status='a_traiter') execute function private.queue_new_acd();

-- Keep the existing partner notifications for ADV and the other admins.
-- Do not address a second copy to the same administrator.
create or replace function private.partner_notify(p_dossier uuid, p_title text, p_body text, p_admin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  new_acd boolean := p_admin and p_title='Nouvelle demande d’ACD';
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'Non autorisé';
  end if;
  insert into public.crm_notifications(recipient_id,actor_id,dossier_id,title,body,href,email_to,email_status)
  select p.id,auth.uid(),d.id,p_title,p_body,
    case when p_admin and p_title in ('Nouvelle demande d’ACD','Renvoi d’ACD demandé')
      then '/admin/acd' else '/partenaires/dossiers/' || d.id end,
    case when p_admin and 'administration'=any(p.permissions) then 'jeremy@capellaenergy.fr' else p.email end,
    case when new_acd and 'administration'=any(p.permissions) then 'none' else 'pending' end
  from public.partner_dossiers d
  join public.profiles p on ((p_admin and p.permissions && array['administration','adv']::text[]) or (not p_admin and p.id=d.owner_id))
  where d.id=p_dossier and p.is_active
    and not (new_acd and p.email='jeremy@capellaenergy.fr' and 'administration'=any(p.permissions));
end;
$$;
