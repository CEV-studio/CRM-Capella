import {requireProfile} from '@/lib/auth';
import {canAccessPath} from '@/lib/permissions';
import {readAdvQueue} from '@/components/atlas/adv-queue';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(request:Request){
 const profile=await requireProfile();
 if(!canAccessPath(profile,'/api/adv/cotations',request.method)||profile.must_change_password||
    profile.archived_at||profile.id!==request.headers.get('x-atlas-account')){
  return reply({error:'Accès indisponible.'},403);
 }
 return reply(await readAdvQueue('cotations'));
}
