-- Le détail de production reste accessible via be_production_read_scoped,
-- dont les champs sont limités par rôle. Seuls les profils Qualité sans administration sont restreints.
create policy atlas_finance_scope on public.be_contracts
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_statement_lines
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_supplier_billing
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_cycle_tracking
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_deductions
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_invoices
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_imports
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
create policy atlas_finance_scope on public.be_contract_history
 as restrictive for select to authenticated using (not (select private.has_permission('qualite')) or (select public.is_admin()));
