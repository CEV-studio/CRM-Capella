import type { CycleTracking, SupplierBilling } from '@/lib/belgium/domain';
import type { Contract, Statement, Invoice, ImportRun as BelgiumImportRun } from "@/lib/belgium/domain";
import type { Dossier, Quote } from "@/lib/partners/types";
/** Types manuels de la base Supabase — miroir des migrations. */
export type PaymentStatus = "À payer" | "Payé" | "En attente";
export type TypeEnergie = "Électricité" | "Gaz" | "Élec+Gaz";

export type PersonalTask = {
  id:string; owner_id:string; title:string; due_on:string|null; done:boolean;
  created_at:string; completed_at:string|null; revision:number;
};
export type Profile = { id:string; full_name:string; email:string; labels:string[]; permissions:import("@/lib/permissions").Permission[]; hierarchy_title:"Leader"|null; commission_rate:number; is_active:boolean; must_change_password:boolean; manager_id:string|null; partner_team_id:string|null; archived_at:string|null; created_at:string; updated_at:string };
export type PartnerTeam = { id:string; name:string; partner_name:string|null; manager_id:string|null; is_active:boolean; created_at:string };
export type QualityReview = { id:string; activity_name:string; rubric_key:string; agent_name:string; agent_centre:string|null; sale_reference:string; sale_key:string|null; client_key:string|null; mentioned_ids:string[]; identification:Record<string,string>; condition_context:Record<string,boolean>; answers:Record<string,import('@/lib/quality').QualityAnswer>; score_sum:number; applicable_count:number; max_score:number; score_percent:number; status:import('@/lib/quality').QualityStatus; grave_faults:Array<{question_id:number;criterion:string;comment:string}>; call_quality_note:string|null; comments:string|null; controller_id:string; controller_name:string; reviewed_at:string; created_at:string };
export type QualityReviewComment = { id:string; review_id:string; author_id:string; author_name:string; body:string; mentioned_ids:string[]; created_at:string };
export type QualityIncident = { id:string; source:'crm'|'email'; source_account_id:string|null; source_message_id:string|null; source_thread_id:string|null; reporter_id:string|null; reporter_name:string; title:string; description:string; category:'ecart_contrat'|'controle_a_refaire'|'autre'; sale_key:string|null; client_name:string|null; attachment_names:string[]; mentioned_ids:string[]; status:'ouvert'|'en_cours'|'resolu'; reported_at:string; resolved_at:string|null; created_at:string; updated_at:string };
export type QualityIncidentComment = { id:string; incident_id:string; author_id:string; author_name:string; body:string; mentioned_ids:string[]; created_at:string };
export type Source = { id:string; name:string; kind:"call_center"|"apporteur"|"fichier"|"web"|"autre"; is_active:boolean; created_at:string };
export type Apporteur = { id:string; name:string; contact:string|null; commission_rate:number; payment_status:PaymentStatus; is_active:boolean; created_at:string; updated_at:string };
export type Fournisseur = { id:string; name:string; is_active:boolean; sort_order:number };
export type ChampPersonnalise = { id:string; cle:string; libelle:string; created_at:string };
export type StageRow = { label:string; category:string; color:string; sort_order:number; quick_filter?:boolean };

export type Prospect = {
  id:string; ref:string|null; nom:string|null; prenom:string|null; mail:string|null; tel_mobile:string|null; tel_fixe:string|null;
  raison_sociale:string|null; siren:string|null; naf:string|null; code_postal:string|null; adresse_entreprise:string|null; ville:string|null; nb_sites:number|null; segment:string|null;
  pdl:string|null; pce:string|null; puissance:string|null; car_electricite:number|null; car_gaz:number|null; option_tarifaire:string|null;
  fournisseur_electricite:string|null; fournisseur_gaz:string|null; date_fin_contrat:string|null; sans_engagement:boolean; champs_perso:Record<string,string>;
  stage:string; next_action:string|null; next_action_date:string|null; notes:string|null; ko_reason:string|null; score:number|null; score_ellipro:number|null; last_action_at:string|null;
  source_id:string|null; assigned_to:string|null; assigned_at:string|null; entreprise_id:string|null; became_client_at:string|null; entered_conversion_at:string|null; stage_entered_at:string|null; deleted_at:string|null; acd_downloaded_at:string|null; acd_youtrust_request_id:string|null; acd_sent_at:string|null; acd_status:string|null; acd_error:string|null;
  siren_norm:string|null; pdl_norm:string|null; pce_norm:string|null; mobile_norm:string|null;
  legacy_ref:string|null; legacy_sheet:string|null; legacy_stage:string|null; legacy_payload:Record<string,unknown>;
  created_by:string|null; created_at:string; updated_at:string;
};

export type Entreprise = { id:string; raison_sociale:string; siren:string|null; adresse:string|null; code_postal:string|null; ville:string|null; legacy_prospect_id:string|null; archived_at:string|null; created_at:string; updated_at:string };
export type CrmContact = { id:string; prenom:string|null; nom:string|null; email:string|null; telephone:string|null; email_norm:string|null; telephone_norm:string|null; archived_at:string|null; created_at:string; updated_at:string };
export type ContactEntreprise = { id:string; contact_id:string; entreprise_id:string; fonction:string|null; is_primary:boolean; archived_at:string|null; created_at:string; updated_at:string };
export type ProspectCompteur = { id:string; prospect_id:string; entreprise_id:string|null; type_energie:"electricite"|"gaz"; numero:string; siret:string|null; adresse:string|null; code_postal:string|null; ville:string|null; segment:string|null; date_echeance:string|null; archived_at:string|null; created_at:string; updated_at:string };
export type ContratEnergie = { id:string; entreprise_id:string; compteur_id:string|null; affaire_id:string|null; contrat_precedent_id:string|null; fournisseur:string; type_energie:"electricite"|"gaz"; reference_contrat:string|null; date_signature:string|null; date_debut:string; date_fin:string; prix:number|null; unite_prix:"EUR/MWh"|"EUR/kWh"|"EUR/mois"|"Autre"|null; details_prix:string|null; consommation_mwh:number|null; statut:"brouillon"|"signe"|"annule"; notes:string|null; correction_motif:string|null; archived_at:string|null; created_by:string|null; created_at:string; updated_at:string };

export type Affaire = {
  id:string; ref:string|null; commercial_id:string; apporteur_id:string|null; prospect_id:string|null; source_id:string|null;
  raison_sociale:string; adresse_conso:string|null; siren:string|null; nom:string|null; prenom:string|null; mail:string|null; telephone:string|null;
  fournisseur:string|null; type_energie:TypeEnergie|null; contrat:string|null; pdl_elec:string|null; pce_gaz:string|null; stage:string;
  date_debut:string|null; date_echeance:string|null; sans_engagement:boolean; car_mwh:number|null; date_entree:string; date_signature:string|null; date_relance:string|null;
  commission:number; facture:string|null; acd:string|null; notes:string|null; ko_reason:string|null; deleted_at:string|null;
  legacy_ref:string|null; legacy_payload:Record<string,unknown>; created_by:string|null; created_at:string; updated_at:string;
};

export type PieceJointe = { id:string; type:"ACD"|"Facture"|"Contrat"|"Offre"; prospect_id:string|null; affaire_id:string|null; bucket_path:string; file_name:string; mime:string|null; taille:number|null; uploaded_by:string|null; created_at:string };
export type LeadAssignment = { id:number; prospect_id:string; from_user:string|null; to_user:string|null; assigned_by:string|null; reason:string|null; created_at:string };
export type FormSubmission = { id:string; source:string; external_id:string; submitted_at:string|null; payload:Record<string,unknown>; affaire_id:string|null; processed_at:string|null; error:string|null; created_at:string };
export type ImportRun = { id:string; kind:string; source_name:string; mode:"dry-run"|"apply"; status:"started"|"completed"|"failed"; stats:Record<string,unknown>; error:string|null; created_by:string|null; created_at:string; completed_at:string|null };

export type EmailAccount = {
  provider:"gmail"|"outlook"|"ovh"; ovh_cursor:Record<string,{path:string;validity:string;last:number;first:number}>|null; microsoft_user_id:string|null; connection_version:string;
  selected_at:string|null; checked_at:string|null; disconnected_at:string|null;
  connection_error:"reauth"|"configuration"|"temporary"|null;
  id:string; email:string; display_name:string|null; refresh_token_enc:string; scope:string; is_active:boolean;
  owner_profile_id:string|null; is_shared:boolean;
  connected_at:string; last_sync_at:string|null; created_by:string|null; created_at:string; updated_at:string;
};
export type EmailAccountMember = {
  email_account_id:string; profile_id:string; can_read:boolean; can_send:boolean; is_default:boolean; created_at:string;
};
export type EmailTemplate = {
  id:string; name:string; subject:string; body:string; is_active:boolean; sort_order:number;
  created_by:string|null; created_at:string; updated_at:string;
};
export type EmailSignature = {
  id:string; profile_id:string|null; name:string; html:string; is_active:boolean;
  created_by:string|null; created_at:string; updated_at:string;
};
export type EmailMessage = {
  imap_ref:{path:string;validity:string;uid:number}|null;
  id:string; prospect_id:string|null; affaire_id:string|null; email_account_id:string|null; gmail_message_id:string; gmail_thread_id:string|null;
  header_message_id:string|null; direction:"incoming"|"outgoing"; from_email:string|null; to_emails:string[]; cc_emails:string[];
  subject:string|null; body_text:string|null; body_html:string|null; snippet:string|null; sent_at:string|null;
  template_id:string|null; triggered_by:string|null; attachments:Array<{filename?:string;mimeType?:string;size?:number}>; created_at:string;
};

export type CalendarAccount = {
  id:string; profile_id:string; email:string; refresh_token_enc:string; scope:string; is_active:boolean;
  connected_at:string; updated_at:string;
};
export type CalendarEvent = {
  id:string; prospect_id:string; profile_id:string; google_event_id:string; google_calendar_id:string;
  kind:"rdv"|"rappel"; title:string; description:string|null; location:string|null;
  start_at:string; end_at:string; reminder_minutes:number|null; invite_client:boolean;
  html_link:string|null; status:string; created_at:string; updated_at:string;
};

type Writable<T, Generated extends keyof T = never> = Omit<T, Generated>;
export type ProspectInsert = Partial<Writable<Prospect,"id"|"ref"|"siren_norm"|"pdl_norm"|"pce_norm"|"mobile_norm"|"created_at"|"updated_at">>;
export type ProspectUpdate = ProspectInsert;
export type AffaireInsert = Partial<Writable<Affaire,"id"|"ref"|"created_at"|"updated_at">> & { raison_sociale:string; commercial_id:string };
export type AffaireUpdate = Partial<AffaireInsert>;
export type PieceJointeInsert = {compteur_id?:string|null} & Partial<Writable<PieceJointe,"created_at">> & { type:"ACD"|"Facture"|"Contrat"|"Offre"; bucket_path:string; file_name:string };
export type EmailAccountInsert = Partial<Writable<EmailAccount,"id"|"created_at"|"updated_at">> & { email:string; refresh_token_enc:string; scope:string };
export type EmailAccountMemberInsert = Partial<EmailAccountMember> & { email_account_id:string; profile_id:string };
export type EmailTemplateInsert = Partial<Writable<EmailTemplate,"id"|"created_at"|"updated_at">> & { name:string };
export type EmailSignatureInsert = Partial<Writable<EmailSignature,"id"|"created_at"|"updated_at">>;
export type EmailMessageInsert = Partial<Writable<EmailMessage,"id"|"created_at">> & { prospect_id:string|null; gmail_message_id:string; direction:"incoming"|"outgoing" };
export type CalendarAccountInsert = Partial<Writable<CalendarAccount,"id"|"updated_at">> & { profile_id:string; email:string; refresh_token_enc:string; scope:string };
export type CalendarEventInsert = Partial<Writable<CalendarEvent,"id"|"created_at"|"updated_at">> & { prospect_id:string; profile_id:string; google_event_id:string; title:string; start_at:string; end_at:string };

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = { Row:Row; Insert:Insert; Update:Update; Relationships:[] };

export type DeadlinePage = {
  scope?: string;
  counts: { toutes: number; retard: number; alerte: number; zeroDouze: number; douzeDixHuit: number; plusTard: number };
  total: number; page: number; totalPages: number; today: string; eighteenMonths: string;
  rows: Array<{
    key: string; date: string; kind: string; identifier: string | null; supplier: string | null;
    prospect: Pick<Prospect, "id" | "ref" | "raison_sociale" | "nom" | "prenom" | "stage">;
  }>;
};
export type ProspectSummary = {
  stages: Array<{ stage: string; total: number }>;
  owners: Array<{ assigned_to: string; actifs: number; retards: number }>;
  upcoming: number;
};

export type ProspectNoteRow = { id:string; prospect_id:string; author_id:string|null; author_name:string; body:string; created_at:string; updated_at:string|null };
export type BeSaleEntry = { id:string; owner_id:string; owner_name:string; agent_ref:string; centre:string; mega_id:string|null; energy:string; ean:string; contract_reference:string; first_name:string; last_name:string; phone:string; email:string; product:string; status:string; created_at:string; submission_id:string|null; product_id:string; encoded_by:string|null };

export type AuditLogRow = { id:number; table_name:string; row_id:string; action:"INSERT"|"UPDATE"|"DELETE"; changed_by:string|null; before_data:Record<string,unknown>|null; after_data:Record<string,unknown>|null; created_at:string };

export type AtlasLead=Pick<Prospect,'id'|'ref'|'raison_sociale'|'prenom'|'nom'|'mail'|'tel_mobile'|'tel_fixe'|'ville'|'pdl'|'pce'|'car_electricite'|'car_gaz'|'stage'|'next_action'|'next_action_date'|'date_fin_contrat'|'notes'|'updated_at'>;
export type Dispatch={item_id:string;batch_id:string;owner_id:string;seq:number;payload:Record<string,unknown>;created_at:string;claimed_at:string|null};
export type TerrainMailItem={id:string;batch_id:string;owner_id:string;prospect_id:string;recipient:string;
  state:"ready"|"sending"|"sent"|"failed"|"uncertain";created_at:string;attempt_at:string|null;sent_at:string|null};
export type VisitItem={id:string;raison_sociale:string|null;mail:string|null;next_action:string|null;next_action_date:string|null;visits:number;open:boolean;outcome:string};
export type VisitPage={total:number;active:number;fresh:number;due:number;late:number;matches:number;pages:number;page:number;statuses:string[];items:VisitItem[]};
export type PipelinePacket={
 requests:Pick<Database['public']['Tables']['acd_requests']['Row'],'id'|'prospect_id'|'requested_by'|'status'|'raison_sociale'|'company_city'|'submitted_at'|'siret'|'signatory_first_name'|'signatory_last_name'|'signatory_email'|'signatory_phone'|'notes'>[];
 affaires:Pick<Database['public']['Tables']['affaires']['Row'],'id'|'prospect_id'|'commercial_id'|'ref'|'raison_sociale'|'nom'|'prenom'|'mail'|'telephone'|'type_energie'|'stage'|'car_mwh'|'date_relance'|'date_echeance'|'date_entree'|'date_signature'|'fournisseur'|'ko_reason'|'notes'|'siren'>[];
 appointments:Pick<Database['public']['Tables']['calendar_events']['Row'],'prospect_id'|'start_at'|'kind'>[];
 sleeping:Pick<Database['public']['Tables']['prospects']['Row'],'id'|'raison_sociale'|'prenom'|'nom'|'ref'|'ville'|'stage'|'next_action'|'next_action_date'|'date_fin_contrat'|'mail'|'tel_mobile'|'tel_fixe'|'created_at'>[];
 leads:Pick<Database['public']['Tables']['prospects']['Row'],'id'|'ref'|'assigned_to'|'raison_sociale'|'ville'|'car_electricite'|'car_gaz'|'pce'|'pdl'|'next_action'|'next_action_date'|'date_fin_contrat'>[];
 files:Pick<Database['public']['Tables']['pieces_jointes']['Row'],'id'|'affaire_id'|'file_name'|'created_at'>[];
};
export interface Database {
  public: {
    Tables: {
      atlas_personal_tasks:Table<PersonalTask,
        Pick<PersonalTask,"id"|"owner_id"|"title"|"due_on">,
        Partial<Pick<PersonalTask,"title"|"due_on"|"done">>>;
      atlas_health:Table<{day:string;area:string;metric:string;build:string;count:number;total_ms:number;max_ms:number;last_at:string}>;
      atlas_devices:Table<{endpoint:string;profile_id:string;keys:{auth:string;p256dh:string};registered_at:string}>;
      atlas_push_identity:Table<{singleton:boolean;public_key:string;private_key:string}>;
      partner_teams:Table<PartnerTeam>;
      audit_log:Table<AuditLogRow>;
      be_product_commissions:Table<{product_id:string; gross_cents:number; centre_cents:number; capella_cents:number; updated_at:string}>;
      be_products:Table<import('@/lib/belgium/products').SaleProduct>;
      be_client_comments:Table<import('@/lib/belgium/comments').ClientComment>;
      be_comment_history:Table<import('@/lib/belgium/comments').CommentRevision>;
      be_contract_history:Table<{id:number;contract_key:string;import_id:string;before_data:Record<string,unknown>|null;after_data:Record<string,unknown>;created_at:string}>;
      be_cycle_tracking:Table<CycleTracking>;
      be_supplier_billing:Table<SupplierBilling>;
      be_deductions:Table<import('@/lib/belgium/domain').Deduction>;
      be_centres:Table<{id:string;name:string;created_at:string;archived_at:string|null}>;
      be_access:Table<{user_id:string;centre:string;agent_ref:string|null;is_active:boolean;created_at:string}>;
      be_sales_agents:Table<{id:string;centre:string;agent_ref:string;display_name:string;is_active:boolean;created_at:string;archived_at:string|null}>;
      be_sale_entries:Table<BeSaleEntry>;
      be_contracts:Table<{key:string;supplier:string;mega_id:string;ean:string;agent:string;centre:string;status:string;status_class:string;report_date:string;data:Contract;import_id:string}>;
      be_statement_lines:Table<{id:string;supplier:string;period:string;contract_key:string;gross_cents:number;centre_cents:number;data:Statement;import_id:string}>;
      be_imports:Table<BelgiumImportRun>;
      be_invoices:Table<Invoice>;
      quality_reviews:Table<QualityReview>;
      quality_review_comments:Table<QualityReviewComment>;
      quality_incidents:Table<QualityIncident>;
      quality_incident_comments:Table<QualityIncidentComment>;
      profiles:Table<Profile>;
      partner_dossiers:Table<Dossier & {terrain_at:string|null}>;
      partner_quotes:Table<Quote>;
      partner_messages:Table<{id:string;dossier_id:string;quote_id:string|null;author_id:string;kind:string;body:string;created_at:string}>;
      crm_notifications:Table<{quote_affaire_id:string|null;delivery_enabled:boolean;acd_request_id:string|null;acd_attempts:number;push_claimed_at:string|null;id:string;recipient_id:string;actor_id:string|null;dossier_id:string|null;title:string;body:string;href:string;read_at:string|null;email_to:string;email_status:string;email_error:string|null;email_attempt_at:string|null;created_at:string}>;
      atlas_quote_followup:Table<{affaire_id:string;state:'new'|'waiting'|'review';revision:number;changed_at:string;changed_by:string|null},never,never>;
      affaire_adv_checks:Table<{affaire_id:string;verification_calls:boolean;checked_by:string|null;updated_at:string}>;
      acd_request_meters:Table<{id:string;request_id:string;energy_type:string;identifier:string;contract_expiry:string;address:string;postal_code:string;city:string;position:number}>;
      acd_requests:Table<{id:string;submission_key:string|null;prospect_id:string;requested_by:string;status:string;raison_sociale:string;siren:string;siret:string;company_address:string;company_postal_code:string;company_city:string;signatory_first_name:string;signatory_last_name:string;signatory_email:string;signatory_phone:string;signatory_capacity:string;signatory_role:string;notes:string|null;submitted_at:string;processed_by:string|null;processed_at:string|null;created_at:string;updated_at:string}>;
      prospect_contacts:Table<{id:string;prospect_id:string;nom:string;prenom:string;telephone:string|null;email:string|null;fonction:string|null;is_primary:boolean;created_at:string;updated_at:string}>;
      prospect_notes:Table<ProspectNoteRow>;
      terrain_opportunities:Table<{prospect_id:string;owner_id:string;created_at:string},never,never>;
      field_visits:Table<{id:string;prospect_id:string;author_id:string;visited_on:string;outcome:string;note:string;created_at:string}>;
      prospects:Table<Prospect,ProspectInsert,ProspectUpdate>;
      entreprises:Table<Entreprise>;
      crm_contacts:Table<CrmContact>;
      contact_entreprises:Table<ContactEntreprise>;
      prospect_compteurs:Table<ProspectCompteur>;
      contrats_energie:Table<ContratEnergie>;
      affaires:Table<Affaire,AffaireInsert,AffaireUpdate>;
      apporteurs:Table<Apporteur>;
      sources:Table<Source>;
      fournisseurs:Table<Fournisseur>;
      champs_personnalises:Table<ChampPersonnalise>;
      prospect_stages:Table<StageRow>;
      affaire_stages:Table<StageRow>;
      lead_assignments:Table<LeadAssignment>;
      pieces_jointes:Table<PieceJointe,PieceJointeInsert>;
      form_submissions:Table<FormSubmission>;
      import_runs:Table<ImportRun>;
      atlas_microsoft_settings:Table<{singleton:boolean;client_id:string;tenant_id:string;secret_enc:string;updated_at:string}>;
      atlas_mail_events:Table<{id:string;account_id:string;event:string;at_time:string}>;
      email_accounts:Table<EmailAccount,EmailAccountInsert>;
      email_account_members:Table<EmailAccountMember,EmailAccountMemberInsert>;
      terrain_mail_dispatch:Table<Dispatch>;
      terrain_mail_items:Table<TerrainMailItem>;
      email_templates:Table<EmailTemplate,EmailTemplateInsert>;
      email_template_overrides:Table<{profile_id:string;template_id:string;subject:string;body:string}>;
      email_signatures:Table<EmailSignature,EmailSignatureInsert>;
      email_messages:Table<EmailMessage,EmailMessageInsert>;
      calendar_accounts:Table<CalendarAccount,CalendarAccountInsert>;
      calendar_events:Table<CalendarEvent,CalendarEventInsert>;
    };
    Views:{
      terrain_origins:{Row:{author_id:string;prospect_id:string};Relationships:[]};
      reservoir_disponible:{Row:Prospect;Relationships:[]};
      reservoir_echeances:{Row:Prospect & {echeance_reservoir:string|null};Relationships:[]};
    };
    Functions:{
      atlas_follow_up:{Args:{p_terrain:boolean;p_view:string;p_page:number};Returns:{planning:number;reminders:number;renewals:number;total:number;page:number;items:{
        id:string;owner:string;name:string;stage:string;next_action:string|null;next_action_date:string|null;meters:{number:string|null;energy:string|null;end:string;since:string}[]|null
      }[]}};
      atlas_claim_wakeup:{Args:{p_ticket:string};Returns:boolean};
      atlas_next_dispatch:{Args:Record<string,never>;Returns:Dispatch[]};
      atlas_request_acd:{Args:{p_id:string;p_key:string;p_data:Record<string,unknown>};Returns:string};
      harvey_pilot_crm:{
        Args:{action:"enabled"|"info"|"ask"|"result";ticket?:string;data?:string};
        Returns:{enabled?:boolean;key?:string;mode?:"continuous";accepted?:boolean;retry_ms?:number;reply?:string|null}|null;
      };
      ovh_mail_matches:{Args:{p_addresses:string[]};Returns:{address:string;target:string}[]};
      ovh_connection_allowed:{Args:{p_profile:string};Returns:boolean};
      terrain_mail_import:{Args:{p_rows:{email:string;company:string;first:string;last:string;phone:string;city:string}[];p_day:string;p_note:string;p_action:string;p_due:string|null};Returns:{count:number;batch:string|null}};
      terrain_mail_sent:{Args:{p_item:string;p_owner:string;p_version:string;p_due:string;p_action:string};Returns:boolean};
      atlas_visit:{Args:{p_emails:string[];p_prospect:string|null;p_day:string;p_outcome:string;p_note:string;p_action:string;p_due:string|null};Returns:number};
      atlas_create_product:{Args:{p_label:string;p_kind:string;p_supplier:string;p_gross:number;p_centre:number};Returns:string};
      set_profile_labels:{Args:{p_id:string;p_labels:string[]};Returns:undefined};
      set_profile_permissions:{Args:{p_id:string;p_permissions:string[]};Returns:undefined};
      has_permission:{Args:{p_permission:string};Returns:boolean};
      atlas_france_ledger:{Args:Record<never,never>;Returns:{affaires:Pick<Affaire,'commercial_id'|'apporteur_id'|'stage'|'date_signature'|'commission'|'raison_sociale'|'ref'>[];profils:Pick<Profile,'id'|'full_name'|'commission_rate'>[];apporteurs:Pick<Apporteur,'id'|'name'|'payment_status'|'commission_rate'|'is_active'>[]}};
      atlas_set_payment:{Args:{p_id:string;p_previous:string;p_status:string};Returns:undefined};
      atlas_sample:{Args:{p_area:string;p_metric:string;p_build:string;p_ms:number};Returns:undefined};
      atlas_roster:{Args:{p_group:number;p_page:number;p_search:string};Returns:{counts:number[];due:number;page:number;items:AtlasLead[]}};
      atlas_team_overview:{Args:{p_channel:string;p_owner:string|null;p_bucket:string;p_search:string;p_page:number};Returns:import('./team-overview').TeamOverview};
      atlas_pipeline:{Args:{p_scope:'adv'|'terrain'|'crm'};Returns:PipelinePacket};
      atlas_visits_page:{Args:{p_page:number;p_status:string;p_search:string;p_contact:string|null;p_home:boolean};Returns:VisitPage};
      atlas_terrain_total:{Args:Record<never,never>;Returns:number};
      adv_directory:{Args:Record<never,never>;Returns:{id:string;full_name:string;commission_rate:number}[]};
      adv_save:{Args:{p_id:string;p_stage:string;p_commission:number;p_signature:string|null;p_relance:string|null;p_verification:boolean|null};Returns:undefined};
      atlas_track_quote:{Args:{p_deal:string;p_state:'new'|'waiting';p_revision:number};Returns:number};
      adv_acd_status:{Args:{p_id:string;p_status:string};Returns:undefined};
      adv_acd_download:{Args:{p_id:string};Returns:undefined};
      be_centre_agents:{Args:Record<never,never>;Returns:{agent_id:string;display_name:string}[]};
      atlas_be_submit:{Args:{p_client:Record<string,string>;p_items:{submission_id:string;product_id:string;energy:string}[];p_agent_id:string|null};Returns:string[]};
      be_encode_sale_for_agent:{Args:{p_data:unknown;p_agent_id:string};Returns:string};
      be_archive_agent:{Args:{p_agent_id:string};Returns:undefined};
      be_archive_centre:{Args:{p_name:string};Returns:undefined};
      partner_team_stats:{Args:Record<never,never>;Returns:{team_id:string;membres:number;prospects_actifs:number;dossiers_en_cours:number;dossiers_valides:number}[]};
      be_encode_sale:{Args:{p_data:Record<string,string>};Returns:string};
      be_save_comment:{Args:{p_id:string|null;p_mega:string;p_centre:string;p_body:string};Returns:string};
      be_import:{Args:{p_kind:string;p_source:string;p_date:string;p_fingerprint:string;p_rows:unknown[]};Returns:{id:string;added:number;changed:number;unchanged:number}};
      be_create_invoice:{Args:{p_centre:string;p_period:string;p_reference:string};Returns:string};
      crm_deadlines_page:{Args:{p_period?:string;p_query?:string;p_page?:number};Returns:DeadlinePage};
      crm_prospect_summary:{Args:Record<never,never>;Returns:ProspectSummary};
      atlas_reservoir_powers:{Args:Record<never,never>;Returns:Array<{puissance:string|null;total:number}>};
      crm_reservoir_counts:{Args:Record<never,never>;Returns:Array<{source_id:string|null;total:number}>};
      terrain_submit:{Args:{p_id:string;p_data:Record<string,unknown>};Returns:string};
      partner_command:{Args:{p_action:string;p_id:string;p_data?:Record<string,unknown>};Returns:string};
      transfer_prospect_to_quote:{Args:{p_prospect_id:string};Returns:string};
      is_admin:{ Args:Record<never,never>; Returns:boolean };
      is_active_user:{ Args:Record<never,never>; Returns:boolean };
      can_view_all:{ Args:Record<never,never>; Returns:boolean };
      can_manage:{ Args:Record<never,never>; Returns:boolean };
      be_record_deduction:{Args:{p_key:string;p_side:string;p_reference:string;p_date:string;p_amount:number};Returns:string};
      be_production_read:{ Args:Record<never,never>; Returns:unknown };
      be_production_read_scoped:{ Args:{p_include_history?:boolean;p_history_client?:string|null}; Returns:unknown };
      current_role_name:{ Args:Record<never,never>; Returns:string };
      can_access_email_account:{ Args:{ p_account:string; p_send?:boolean }; Returns:boolean };
    };
    Enums:Record<never,never>;
    CompositeTypes:Record<never,never>;
  };
}
