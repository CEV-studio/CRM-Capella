import {Production} from '@/components/atlas/production';
import {directory} from '@/lib/belgium/directory';
import {hasPermission,hasAnyPermission} from '@/lib/permissions';
import {loadBelgiumProduction} from '@/lib/belgium/server';
import {requireProfile} from '@/lib/auth';
import {saleLines,type Mode} from '@/lib/belgium/monitoring';

// The browser receives a scoped projection. Never send profiles, permissions,
// telephone numbers or financial data with the production list.
export async function Monitoring({mode,today}:{mode:Mode;today:string}){
 const profile=await requireProfile();
 const admin=hasPermission(profile,'administration');
 const [{contracts,last_report},register]=await Promise.all([
  loadBelgiumProduction(),admin?directory():null,
 ]);
 const lines=saleLines(contracts,register?.roster??null);
 return <Production key={profile.id} rows={lines} today={today} mode={mode} lastReport={last_report}
  members={register?.members??[]} canImport={hasAnyPermission(profile,['administration','comptabilite'])}
  admin={admin} exportAccount={admin?profile.id:undefined} branches={register?.branches??null}
  canEncode={hasAnyPermission(profile,['belgique_encodage','belgique_centre'])}
  personal={!hasAnyPermission(profile,['administration','belgique_lecture','belgique_centre'])}/>;
}
