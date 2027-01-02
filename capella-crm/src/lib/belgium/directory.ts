import 'server-only';
import {createClient} from '@/lib/supabase/server';
import {agentKey} from './monitoring';

export async function directory(){
 const db=await createClient();
 const [agents,centres,access,profiles]=await Promise.all([
  db.from('be_sales_agents').select('centre,agent_ref,display_name,is_active,archived_at').order('id'),
  db.from('be_centres').select('name,archived_at').order('name'),
  db.from('be_access').select('centre,user_id,agent_ref,is_active').eq('is_active',true).order('user_id'),
  db.from('profiles').select('id,permissions,is_active,must_change_password').overlaps('permissions',['belgique_centre','belgique_encodage']).eq('is_active',true).is('archived_at',null).order('id')
 ]);
 if(agents.error||centres.error||access.error||profiles.error||
    [agents,centres,access,profiles].some(r=>r.data?.length===1000))return null;
 const roster=agents.data;
 const active=roster.filter(a=>a.is_active&&!a.archived_at);
 const refs=new Set(active.map(a=>agentKey(a.centre,a.agent_ref)));
 const accounts=new Map(profiles.data.filter(p=>p.is_active&&!p.must_change_password).map(p=>[p.id,p.permissions]));
 const enabled=access.data.filter(a=>a.is_active&&(a.agent_ref===null?
  accounts.get(a.user_id)?.includes('belgique_centre'):
  refs.has(agentKey(a.centre,a.agent_ref))&&accounts.get(a.user_id)?.includes('belgique_encodage')));
 const sites=new Map(centres.data.map(c=>[c.name,!!c.archived_at]));
 for(const a of active)if(!sites.has(a.centre))sites.set(a.centre,false);
 const members=active.filter(a=>!sites.get(a.centre)).map(a=>({centre:a.centre,agent:a.agent_ref,label:a.display_name}));
 return {roster,members,branches:[...sites].map(([name,archived])=>({name,archived,
  agents:active.filter(a=>a.centre===name).length,logins:enabled.filter(a=>a.centre===name).length}))};
}
