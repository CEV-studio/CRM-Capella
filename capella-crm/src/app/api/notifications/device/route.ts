import {requireProfile} from '@/lib/auth';
import {identity,validDevice} from '@/lib/push';
import {createAdminClient} from '@/lib/supabase/admin';

export async function GET(){
 await requireProfile();
 const {public_key}=await identity();
 return Response.json({publicKey:public_key},{headers:{'Cache-Control':'private, no-store'}});
}
async function save(request:Request,remove:boolean){
 if(request.headers.get('sec-fetch-site')!=='same-origin'||Number(request.headers.get('content-length'))>4096)
  return new Response(null,{status:403});
 const actor=await requireProfile();
 const data=await request.json().catch(()=>null);
 if(!validDevice(data))return new Response(null,{status:400});
 const {endpoint,keys}=data;
 const devices=createAdminClient().from('atlas_devices');
 const {error}=remove?await devices.delete().eq('endpoint',endpoint).eq('profile_id',actor.id):
  await devices.upsert({endpoint,keys:{auth:keys.auth,p256dh:keys.p256dh},profile_id:actor.id,registered_at:new Date().toISOString()});
 return new Response(null,{status:error?503:204});
}
export function POST(request:Request){return save(request,false);}
export function DELETE(request:Request){return save(request,true);}
