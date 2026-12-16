import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {notFound,redirect} from 'next/navigation';

export default async function Page(){
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,["apporteur","administration"]))notFound();
 redirect('/partenaires?etape=1');
}
