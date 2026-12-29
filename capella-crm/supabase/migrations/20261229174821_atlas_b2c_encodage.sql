-- One transaction per client. Keep the existing single-line RPCs for older tabs.
create function private.atlas_be_submit(p_client jsonb, p_items jsonb, p_agent_id uuid)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles;
  target public.be_sales_agents;
  product public.be_products;
  delegated boolean;
  person jsonb;
  item jsonb;
  line jsonb;
  energy_value text;
  owner uuid;
  entry uuid;
  entries uuid[] := '{}';
  selections text[] := '{}';
  selection text;
begin
  select * into actor from public.profiles where id=auth.uid() and is_active
    and archived_at is null and not must_change_password
    and permissions && array['belgique_encodage','belgique_centre']::text[] for share;
  if actor.id is null then raise insufficient_privilege using message='Accès encodage refusé'; end if;
  delegated := actor.permissions @> array['administration','belgique_centre']::text[];
  if p_agent_id is not null then
    select s.* into target from public.be_sales_agents s where s.id=p_agent_id
      and s.is_active and s.archived_at is null
      and not exists(select 1 from public.be_centres c where lower(c.name)=lower(s.centre) and c.archived_at is not null)
      and 'belgique_centre'=any(actor.permissions)
      and (delegated or exists(select 1 from public.be_access a where a.user_id=actor.id
        and a.centre=s.centre and a.is_active and a.agent_ref is null)) for share;
    if target.id is null then raise insufficient_privilege using message='Agent indisponible pour ce centre'; end if;
    if delegated then
      select a.user_id into owner from public.be_access a join public.profiles p on p.id=a.user_id
      where a.centre=target.centre and lower(trim(a.agent_ref))=lower(trim(target.agent_ref))
        and a.is_active and p.is_active and p.archived_at is null and 'belgique_encodage'=any(p.permissions)
      order by a.user_id limit 1;
    end if;
  elsif not ('belgique_encodage'=any(actor.permissions)) then
    raise insufficient_privilege using message='Agent requis';
  end if;

  -- Never accept ownership, supplier, status, centre or arbitrary references from the browser.
  person := jsonb_build_object(
    'first_name',trim(coalesce(p_client->>'first_name','')), 'last_name',trim(coalesce(p_client->>'last_name','')),
    'email',lower(trim(coalesce(p_client->>'email',''))), 'phone',trim(coalesce(p_client->>'phone','')),
    'comment',trim(coalesce(p_client->>'comment','')));
  if length(person->>'first_name') not between 1 and 100 or length(person->>'last_name') not between 1 and 100
     or length(person->>'phone') not between 6 and 40 or length(person->>'email')>254
     or person->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or length(person->>'comment')>5000 then raise exception 'Coordonnées invalides'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50
    then raise exception 'Sélection de produits invalide'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    select * into product from public.be_products where id=(item->>'product_id')::uuid and is_active for share;
    if product.id is null or nullif(item->>'submission_id','') is null then raise exception 'Produit ou saisie invalide'; end if;
    energy_value := case product.kind when 'energy' then coalesce(item->>'energy','')
      when 'telecom' then 'Telecom' else 'Autre' end;
    if product.kind='energy' and energy_value not in ('Elec','Gaz') then raise exception 'Énergie requise'; end if;
    selection := product.id::text || '/' || energy_value;
    if selection=any(selections) then raise exception 'Produit déjà sélectionné'; end if;
    selections := array_append(selections,selection);
    line := person || jsonb_build_object('product_id',product.id,'energy',energy_value,'submission_id',(item->>'submission_id')::uuid);
    if p_agent_id is null then
      entry := private.be_encode_sale(line);
    elsif not delegated then
      entry := public.be_encode_sale_for_agent(line,target.id);
    else
      insert into public.be_sale_entries(owner_id,owner_name,encoded_by,agent_ref,centre,mega_id,energy,ean,contract_reference,
          first_name,last_name,phone,email,product,product_id,submission_id)
      values(coalesce(owner,actor.id),target.display_name,actor.id,target.agent_ref,target.centre,null,energy_value,'','',
          person->>'first_name',person->>'last_name',person->>'phone',person->>'email',product.label,product.id,
          (item->>'submission_id')::uuid) returning id into entry;
      if person->>'comment'<>'' then
        perform private.be_save_comment(null,'CRM:'||entry::text,target.centre,person->>'comment');
      end if;
    end if;
    entries := array_append(entries,entry);
  end loop;
  return entries;
end $$;

create function public.atlas_be_submit(p_client jsonb,p_items jsonb,p_agent_id uuid)
returns uuid[] language sql security invoker set search_path = '' as $$
  select private.atlas_be_submit(p_client,p_items,p_agent_id);
$$;
revoke all on function private.atlas_be_submit(jsonb,jsonb,uuid),public.atlas_be_submit(jsonb,jsonb,uuid) from public,anon;
grant execute on function private.atlas_be_submit(jsonb,jsonb,uuid),public.atlas_be_submit(jsonb,jsonb,uuid) to authenticated;
