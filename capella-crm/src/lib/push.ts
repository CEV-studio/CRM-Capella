import 'server-only';
import webpush from 'web-push';
import {createAdminClient} from '@/lib/supabase/admin';
import {sample} from './health';

export function validDevice(data:unknown):data is webpush.PushSubscription{
 if(!data||typeof data!=='object')return false;
 const {endpoint,keys}=data as webpush.PushSubscription;
 if(typeof endpoint!=='string'||endpoint.length>2048||!keys||typeof keys.p256dh!=='string'||typeof keys.auth!=='string')return false;
 try{
  const url=new URL(endpoint);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.pathname!=='/'&&
   /^(fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(url.hostname)&&
   /^[A-Za-z0-9_-]{87}$/.test(keys.p256dh)&&/^[A-Za-z0-9_-]{22}$/.test(keys.auth);
 }catch{return false;}
}

// Generate one server identity on first opt-in. The private key never leaves
// service-only storage and is never part of API responses or logs.
export async function identity(){
 const db=createAdminClient();
 const read=()=>db.from('atlas_push_identity').select('public_key,private_key').eq('singleton',true).maybeSingle();
 const res=await read();
 if(res.error)throw new Error('Service indisponible');
 if(res.data)return res.data;
 const pair=webpush.generateVAPIDKeys();
 const {error}=await db.from('atlas_push_identity').insert({singleton:true,public_key:pair.publicKey,private_key:pair.privateKey});
 if(error&&error.code!=='23505')throw new Error('Activation impossible');
 const {data}=await read();
 if(!data)throw new Error('Initialisation impossible');
 return data;
}

export async function notifyDevices(actor:string,since:string){
 if(process.env.VERCEL_ENV!=='production')return;
 const db=createAdminClient();
 const {data,error}=await db.from('crm_notifications').select('id,recipient_id')
   .eq('actor_id',actor).is('push_claimed_at',null).is('read_at',null).gte('created_at',since).limit(100);
 if(error)throw error;
 if(!data?.length)return;
 const ids=[...new Set(data.map(n=>n.recipient_id))];
 const {data:active}=await db.from('profiles').select('id').in('id',ids).eq('is_active',true);
 if(!active?.length)return;
 const {data:devices}=await db.from('atlas_devices').select('*').in('profile_id',active.map(p=>p.id)).gte('registered_at',new Date(Date.now()-90*86400000).toISOString());
 if(!devices?.length)return;
 const pair=await identity();
 const {data:claimed}=await db.from('crm_notifications').update({push_claimed_at:new Date().toISOString()})
   .in('id',data.map(n=>n.id)).is('push_claimed_at',null).select('recipient_id');
 if(!claimed?.length)return;
 await Promise.all(devices.filter(d=>claimed.some(n=>n.recipient_id===d.profile_id)).map(async device=>{
  if(!validDevice(device))return;
  try{
   await webpush.sendNotification(device,null,{TTL:3600,timeout:5000,vapidDetails:{
    subject:'https://crm.capellaenergy.fr',publicKey:pair.public_key,privateKey:pair.private_key}});
  }catch(e){
   if([404,410].includes((e as {statusCode?:number}).statusCode||0))await db.from('atlas_devices').delete().eq('endpoint',device.endpoint);
   else await sample('/notifications','push');
  }
 }));
}
