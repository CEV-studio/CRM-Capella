import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/lib/domain/database.types';

export function validAcdSiret(siret:string,siren:string){
 return /^\d{14}$/.test(siret)&&siret.slice(0,9)===siren;
}

// Use the establishment and signatory recorded when this request was submitted.
export async function acdIdentity(db:SupabaseClient<Database>,prospectId:string,requestId:string|null=null){
 let query=db.from('acd_requests')
  .select('id,status,siret,siren,raison_sociale,signatory_first_name,signatory_last_name,signatory_email,signatory_phone')
  .eq('prospect_id',prospectId);
 if(requestId!==null)query=query.eq('id',requestId);
 const {data,error}=await query.order('submitted_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle();
 if(error)throw new Error('Lecture de la demande d’ACD impossible.');
 return data&&data.status!=='annulee'&&validAcdSiret(data.siret,data.siren)?data:null;
}
