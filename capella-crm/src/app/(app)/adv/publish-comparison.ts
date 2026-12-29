'use server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {BUCKET_PIECES,TAILLE_MAX} from '@/lib/supabase/storage';
import {revalidatePath} from 'next/cache';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// The PDF goes straight to private storage. Only publish the attachment once
// the session, the target deal and the actual uploaded file have been checked.
export async function publishComparison(deal:string,upload:string,name:string){
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['adv','administration']))return {error:'Accès réservé à l’ADV.'};
 if(!uuid.test(deal)||!uuid.test(upload)||typeof name!=='string'||!name.toLowerCase().endsWith('.pdf'))
  return {error:'Dossier ou PDF invalide.'};
 const db=await createClient();
 const {data:record,error}=await db.from('affaires').select('id,stage').eq('id',deal).is('deleted_at',null).maybeSingle();
 if(error||!record||!['Demande de cotation','Comparatif','RDV'].includes(record.stage))
  return {error:'Cette cotation n’est plus ouverte. Actualisez la file.'};
 // A stale request screen cannot publish the first PDF. Existing comparatives
 // remain replaceable even if they predate supplier tracking.
 const {data:followup,error:trackingError}=await db.from('atlas_quote_followup')
  .select('state').eq('affaire_id',deal).maybeSingle();
 if(trackingError)return {error:'Suivi fournisseur indisponible. Actualisez le dossier.'};
 if(followup?.state!=='waiting'){
  const {data:previous,error:readError}=await db.from('pieces_jointes').select('id')
   .eq('affaire_id',deal).eq('type','Offre').limit(1).maybeSingle();
  if(readError||!previous)return {error:'Confirmez la demande fournisseur avant de déposer le PDF dans « Attente de cotation ».'};
 }
 const path='affaires/'+deal+'/'+upload+'-comparatif.pdf';
 const {data:file,error:storageError}=await db.storage.from(BUCKET_PIECES).download(path);
 if(storageError||!file)return {error:'Le PDF déposé est indisponible.'};
 if(file.size>TAILLE_MAX||file.type.split(';')[0]!=='application/pdf'||
    await file.slice(0,5).text()!=='%PDF-'||!(await file.slice(-1024).text()).includes('%%EOF'))
  return {error:'Le fichier doit être un PDF complet de 10 Mo maximum.'};
 const filename=name.slice(0,-4).replace(/[^\p{L}\p{N} ._()-]/gu,'_').trim().slice(0,120)||'Comparatif';
 const piece={id:upload,affaire_id:deal,prospect_id:null,type:'Offre' as const,mime:'application/pdf',
  file_name:filename+'.pdf',bucket_path:path,taille:file.size,uploaded_by:profile.id};
 const {error:insertError}=await db.from('pieces_jointes').insert(piece);
 if(insertError){
  // If the previous response was lost, retrying this upload is idempotent.
  const {data:saved}=await db.from('pieces_jointes').select('id').eq('id',upload)
   .eq('affaire_id',deal).eq('bucket_path',path).eq('type','Offre').maybeSingle();
  if(!saved)return {error:'Publication non confirmée. Actualisez le dossier avant de réessayer.'};
 }
 for(const route of ['/adv','/adv/'+deal,'/pilotage','/suivi-acd','/mes-clients','/conversion/'+deal,'/prospection/terrain'])revalidatePath(route);
 revalidatePath('/partenaires','layout');
 return {id:upload};
}
