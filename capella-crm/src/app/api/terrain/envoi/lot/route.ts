import {after} from 'next/server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {ovhOrigin} from '@/lib/ovh-origin';
import {uuid} from '@/lib/terrain-mail';
import {createAdminClient} from '@/lib/supabase/admin';
import {confirmBatch,drainTerrain} from '@/lib/terrain-delivery';
export const maxDuration=60;

async function requestBatch(request:Request){
 const profile=await requireProfile();
 const batch=new URL(request.url).searchParams.get('id')||'';
 if(!uuid.test(batch)||profile.must_change_password||!hasAnyPermission(profile,['administration','terrain'])
    ||(request.method!=='GET'&&!ovhOrigin(request)))return Response.json({message:'Accès refusé.'},{status:403});
 if(request.method==='POST'){
  if(process.env.VERCEL_ENV!=='production')return Response.json({message:'Envois désactivés dans cette version de test.'},{status:403});
  const body=await request.json().catch(()=>null);
  if(body?.confirmed!==true)return Response.json({message:'Confirmation requise.'},{status:400});
  const res=await confirmBatch(profile,batch,body.messages);
  if(res.ok)after(async()=>{await drainTerrain(Date.now()+30000);});
  return res;
 }
 const db=createAdminClient();
 if(request.method==='DELETE'){
  const {error}=await db.from('terrain_mail_dispatch').delete().eq('owner_id',profile.id).eq('batch_id',batch).is('claimed_at',null);
  return Response.json({cancelled:!error},{status:error?503:200});
 }
 const queued=await db.from('terrain_mail_dispatch').select('item_id').eq('owner_id',profile.id).eq('batch_id',batch);
 const states=await db.from('terrain_mail_items').select('id,state').eq('owner_id',profile.id).eq('batch_id',batch);
 if(queued.error||states.error)return Response.json({message:'Suivi indisponible.'},{status:503});
 return Response.json({remaining:queued.data.length,items:states.data},{headers:{'Cache-Control':'no-store'}});
}
export const GET=requestBatch;
export const POST=requestBatch;
export const DELETE=requestBatch;
