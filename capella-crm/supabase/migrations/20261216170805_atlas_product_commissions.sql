-- Le catalogue est lisible par les agents. Le barème interne reste privé.
create table public.be_product_commissions (
  product_id uuid primary key references public.be_products(id) on delete restrict,
  gross_cents integer not null check (gross_cents >= 0),
  centre_cents integer not null check (centre_cents between 0 and gross_cents),
  capella_cents integer generated always as (gross_cents - centre_cents) stored,
  updated_at timestamptz not null default now()
);
alter table public.be_product_commissions enable row level security;
revoke all on public.be_product_commissions from public, anon, authenticated;
grant select,insert,update on public.be_product_commissions to authenticated;
create policy admin_rates on public.be_product_commissions for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Même transaction pour le produit et sa répartition. Les politiques RLS restent actives.
create function public.atlas_create_product(
 p_label text, p_kind text, p_supplier text, p_gross integer, p_centre integer
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare new_id uuid;
begin
 if length(trim(p_label)) not between 1 and 120 or length(p_supplier)>80 then
   raise exception 'Produit invalide';
 end if;
 insert into public.be_products(label,kind,supplier)
 values(trim(p_label),p_kind,trim(p_supplier)) returning id into new_id;
 insert into public.be_product_commissions(product_id,gross_cents,centre_cents)
 values(new_id,p_gross,p_centre);
 return new_id;
end;
$$;
revoke all on function public.atlas_create_product(text,text,text,integer,integer) from public, anon;
grant execute on function public.atlas_create_product(text,text,text,integer,integer) to authenticated;
