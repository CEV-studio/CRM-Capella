import {Production} from '@/components/atlas/production';
import {directory} from '@/lib/belgium/directory';
import {hasPermission,hasAnyPermission} from '@/lib/permissions';
import type {loadBelgiumProduction} from '@/lib/belgium/server';
import {saleLines,type Mode} from '@/lib/belgium/monitoring';

// The browser receives a scoped projection. Never send profiles, permissions,
// telephone numbers or financial data with the production list.
type Data=Awaited<ReturnType<typeof loadBelgiumProduction>>;
export async function Monitoring({data,mode,today}:{data:Data;mode:Mode;today:string}){
 const {profile,contracts,last_report}=data;
 const admin=hasPermission(profile,'administration');
 const register=admin?await directory():null;
 const lines=saleLines(contracts,register?.roster??null);
 return <Production key={mode} rows={lines} today={today} mode={mode} lastReport={last_report}
  members={register?.members??[]} canImport={hasAnyPermission(profile,['administration','comptabilite'])}
  admin={admin} exportAccount={admin?profile.id:undefined} branches={register?.branches??null}
  canEncode={hasAnyPermission(profile,['belgique_encodage','belgique_centre'])}
  personal={!hasAnyPermission(profile,['administration','belgique_lecture','belgique_centre'])}/>;
}
