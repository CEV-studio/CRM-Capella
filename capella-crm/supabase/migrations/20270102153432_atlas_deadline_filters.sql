-- Same arguments, invoker rights, visibility, ordering and 50-row contract.
-- The first three tabs can now use a single read, including the total count.
-- Signal the applied scope so older databases can still serve the CRM.
CREATE OR REPLACE FUNCTION public.crm_deadlines_page(p_period text DEFAULT 'toutes'::text, p_query text DEFAULT ''::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_all boolean;
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_year date := (v_today + interval '12 months')::date;
  v_eighteen date := (v_today + interval '18 months')::date;
  v_result jsonb;
begin
  select (permissions && array['administration']::text[]) or ('crm_lecture_globale'=any(permissions)) into v_all from public.profiles
    where id = (select auth.uid()) and is_active and (permissions && array['administration','crm']::text[]);
  if not found then raise exception 'Accès réservé' using errcode = '42501'; end if;
  if p_period is null or p_period not in ('toutes','retard','0_12','12_18','18_plus','actives','avenir','veille') then p_period := 'toutes'; end if;

  with visible_prospects as not materialized (
    select p.id, p.ref, p.raison_sociale, p.nom, p.prenom, p.mail, p.tel_mobile,
      p.tel_fixe, p.stage, p.date_fin_contrat, p.fournisseur_electricite, p.fournisseur_gaz
    from public.prospects p
    where p.deleted_at is null and (v_all or p.assigned_to = (select auth.uid()))
  ), deadlines as (
    select 'meter-' || m.id as key, p.id as prospect_id, m.date_echeance as date,
      case when m.type_energie = 'gaz' then 'Gaz'
        else 'Électricité' || case when coalesce(m.segment,'') <> '' then ' · ' || m.segment else '' end end as kind,
      case when m.type_energie = 'gaz' then 'PCE ' else 'PDL ' end || m.numero as identifier,
      case when m.type_energie = 'gaz' then p.fournisseur_gaz else p.fournisseur_electricite end as supplier
    from public.prospect_compteurs m join visible_prospects p on p.id = m.prospect_id
    where m.archived_at is null and m.date_echeance is not null
    union all
    select 'contract-' || p.id, p.id, p.date_fin_contrat, 'Contrat', null,
      nullif(concat_ws(' / ', nullif(p.fournisseur_electricite,''), nullif(p.fournisseur_gaz,'')), '')
    from visible_prospects p
    where p.date_fin_contrat is not null and not exists (
      select 1 from public.prospect_compteurs m where m.prospect_id = p.id
        and m.archived_at is null and m.date_echeance is not null
    )
  ), searchable as materialized (
    select d.*, coalesce(nullif(p.raison_sociale,''), nullif(concat_ws(' ', nullif(p.prenom,''), nullif(p.nom,'')),''), 'Dossier sans nom') as company_name,
      p.ref, p.raison_sociale, p.nom, p.prenom, p.stage,
      case when d.date < v_today then 'retard' when d.date <= v_year then '0_12'
        when d.date <= v_eighteen then '12_18' else '18_plus' end as period
    from deadlines d join visible_prospects p on p.id = d.prospect_id
    where coalesce(btrim(p_query),'') = '' or strpos(lower(concat_ws(' ',
      coalesce(nullif(p.raison_sociale,''),nullif(concat_ws(' ',p.prenom,p.nom),''),'Dossier sans nom'),
      p.prenom,p.nom,p.mail,p.tel_mobile,p.tel_fixe,p.stage,d.identifier,d.supplier)), lower(left(btrim(p_query),120))) > 0
  ), scoped as (
    select *, case p_period
      when 'actives' then (date - interval '8 months')::date <= v_today
      when 'avenir' then (date - interval '8 months')::date > v_today
      when 'veille' then stage = 'DDF trop éloignée'
      else p_period = 'toutes' or period = p_period
    end as matches
    from searchable
  ), stats as (
    select count(*) as total,
      count(*) filter(where period = 'retard') as overdue,
      count(*) filter(where period = '0_12') as within_year,
      count(*) filter(where period = '12_18') as within_eighteen,
      count(*) filter(where period = '18_plus') as later,
      count(*) filter(where matches) as matching
    from scoped
  ), paging as (
    select *, greatest(1,(matching + 49) / 50) as pages,
      least(greatest(1,coalesce(p_page,1)),greatest(1,(matching + 49) / 50)) as page
    from stats
  ), page_rows as (
    select * from scoped where matches
    order by date, company_name, key
    limit 50 offset (select (page - 1) * 50 from paging)
  )
  select jsonb_build_object(
    'counts',jsonb_build_object('toutes',total,'retard',overdue,'alerte',within_year + within_eighteen,
      'zeroDouze',within_year,'douzeDixHuit',within_eighteen,'plusTard',later),
    'scope',p_period,'total',matching,'page',page,'totalPages',pages,'today',v_today,'eighteenMonths',v_eighteen,
    'rows',coalesce((select jsonb_agg(jsonb_build_object('key',key,'prospect',
      jsonb_build_object('id',prospect_id,'ref',ref,'raison_sociale',raison_sociale,'nom',nom,'prenom',prenom,'stage',stage),'date',date,
      'kind',kind,'identifier',identifier,'supplier',supplier) order by date,company_name,key) from page_rows),'[]'::jsonb)
  ) into v_result from paging;
  return v_result;
end;
$function$
;
revoke all on function public.crm_deadlines_page(text,text,integer) from public, anon;
grant execute on function public.crm_deadlines_page(text,text,integer) to authenticated;
