import { requireProfile } from '@/lib/auth';
import { hasAnyPermission } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';

const headers = {'Cache-Control': 'private, no-store'};

export async function GET(request: Request, {params}: {params: Promise<{id:string}>}) {
  const profile = await requireProfile();
  if (profile.must_change_password || !hasAnyPermission(profile, ['administration','crm']) ||
      request.headers.get('x-atlas-account') !== profile.id) {
    return new Response(null, {status:403, headers});
  }
  const {id} = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    return new Response(null, {status:400, headers});
  }
  const db = await createClient();
  const current = await db.from('prospects').select('id,created_at')
    .eq('id',id).is('deleted_at',null).maybeSingle();
  if (current.error) return new Response(null, {status:503, headers});
  if (!current.data) return new Response(null, {status:404, headers});
  const {id: currentId, created_at: date} = current.data;

  // Keep RLS and the original order, including imports with identical timestamps.
  // The inclusive bound lets the index seek directly to the current date.
  function adjacent(ascending:boolean) {
    const op = ascending ? 'gt' : 'lt';
    const rows = db.from('prospects').select('id').is('deleted_at',null);
    return (ascending ? rows.gte('created_at',date) : rows.lte('created_at',date))
      .or(`created_at.${op}.${date},and(created_at.eq.${date},id.${op}.${currentId})`)
      .order('created_at',{ascending}).order('id',{ascending}).limit(1).maybeSingle();
  }
  const [previous,next] = await Promise.all([adjacent(true),adjacent(false)]);
  if (previous.error || next.error) return new Response(null, {status:503, headers});
  return Response.json({previousId:previous.data?.id, nextId:next.data?.id}, {headers});
}
