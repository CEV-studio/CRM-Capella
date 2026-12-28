import {requireProfile} from "@/lib/auth";
import {hasAnyPermission} from "@/lib/permissions";
import {ovhOrigin} from "@/lib/ovh-origin";
import {deliverOne} from "@/lib/terrain-delivery";
export const maxDuration=60;
export async function POST(request:Request){
 const denied=()=>Response.json({state:'failed',message:'Accès refusé.'},{status:403});
 if(!ovhOrigin(request))return denied();
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,["administration","terrain"])||profile.must_change_password)return denied();
 return deliverOne(profile,await request.json().catch(()=>null));
}
