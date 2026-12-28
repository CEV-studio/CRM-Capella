import {requireProfile} from '@/lib/auth';
import {canAccessPath} from '@/lib/permissions';
import {ovhOrigin} from '@/lib/ovh-origin';
import {createClient} from '@/lib/supabase/server';

const fields='id,title,due_on,done,revision';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const refused=()=>reply({error:'Accès indisponible. Actualisez la page.'},403);
const invalid=()=>reply({error:'Vérifiez le titre et la date de la tâche.'},400);

async function account(request:Request){
  const profile=await requireProfile();
  if(!canAccessPath(profile,'/api/taches',request.method)||profile.must_change_password||profile.archived_at||
    profile.id!==request.headers.get('x-atlas-account'))return null;
  return {db:await createClient(),owner:profile.id};
}

export async function GET(request:Request){
  const user=await account(request);
  if(!user)return refused();
  const params=new URL(request.url).searchParams;
  const head=params.get('total')==='1';
  const done=!head&&params.get('done')==='1';
  const page=Number(params.get('page')||1);
  if(!Number.isSafeInteger(page)||page<1||page>1_000_000)return invalid();
  const query=user.db.from('atlas_personal_tasks').select(fields,{count:'exact',head})
    .eq('owner_id',user.owner).eq('done',done);
  if(!head){
    if(done)query.order('completed_at',{ascending:false});
    else query.order('due_on',{ascending:true,nullsFirst:false}).order('created_at',{ascending:false});
    query.order('id').range((page-1)*30,page*30-1);
  }
  const {data,count,error}=await query;
  if(error?.code==='PGRST103')return reply({restart:true});
  if(error||count===null)return reply({error:'Lecture des tâches impossible.'},503);
  return reply({items:data??[],count,pages:Math.ceil(count/30)});
}

function validDate(value:unknown){
  if(value===null)return true;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false;
  const date=new Date(value+'T12:00:00Z');
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}

export async function POST(request:Request){
  if(!ovhOrigin(request))return refused();
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||
    Number(request.headers.get('content-length'))>4096)return invalid();
  const user=await account(request);
  if(!user)return refused();
  const input=await request.json().catch(()=>null);
  if(typeof input?.id!=='string'||!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(input.id))return invalid();
  const {id,action,revision,due_on,done}=input;
  const title=typeof input.title==='string'?input.title.trim():'';
  if(action==='add'||action==='edit'){
    if(!title||title.length>200||/[\u0000-\u001f]/.test(title)||!validDate(due_on))return invalid();
  }else if(action!=='remove'&&(action!=='check'||typeof done!=='boolean'))return invalid();
  const table=user.db.from('atlas_personal_tasks');
  if(action==='add'){
    // Reuse the same UUID on a retry after a network interruption.
    const {data,error}=await table.insert({id,owner_id:user.owner,title,due_on}).select(fields).single();
    if(error?.code==='23505'){
      const {data:prior}=await table.select(fields).eq('owner_id',user.owner).eq('id',id).maybeSingle();
      if(prior&&prior.title===title&&prior.due_on===due_on)return reply({item:prior});
      return reply({error:'Cette tâche existe déjà. Actualisez la liste.'},409);
    }
    if(error)return reply({error:'Ajout impossible. Réessayez.'},503);
    return reply({item:data},201);
  }
  if(!Number.isSafeInteger(revision)||revision<1)return invalid();
  const write=action==='remove'?table.delete():table.update(action==='check'?{done}:{title,due_on});
  const {data,error}=await write.eq('owner_id',user.owner).eq('id',id).eq('revision',revision)
    .select(fields).maybeSingle();
  if(error)return reply({error:'Modification impossible. Réessayez.'},503);
  if(!data)return reply({error:'Cette tâche a changé depuis son ouverture. La liste a été actualisée.'},409);
  return reply({item:data});
}
