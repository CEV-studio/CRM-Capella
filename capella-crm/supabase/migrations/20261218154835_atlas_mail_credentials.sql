-- Les écritures et les secrets restent exclusivement côté serveur.
revoke all on public.email_accounts from public, anon, authenticated;
grant select (id,email,display_name,is_active,connected_at,last_sync_at,created_at,updated_at,
  owner_profile_id,is_shared,provider,selected_at,checked_at,disconnected_at,connection_error)
  on public.email_accounts to authenticated;
grant all on public.email_accounts to service_role;
