import { partnerContext } from '@/lib/partners/server';
import { companySearch } from '@/lib/company-search';

export async function GET(request:Request){
 await partnerContext();
 return companySearch(request);
}
