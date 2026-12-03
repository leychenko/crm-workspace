import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
const allowed = new Set(['companies','contacts','deals','tasks','invoices']);
const events = new Set(['created','updated','deleted']);
const isUUID = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||'');

export async function POST(request) {
  const webhook = process.env.N8N_WEBHOOK_URL;
  const secret = process.env.N8N_SHARED_SECRET;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!webhook||!secret||!url||!anon) return Response.json({error:'n8n integration not configured'}, {status:503});
  if(!webhook.startsWith('https://'))return Response.json({error:'Only HTTPS webhook is allowed'},{status:500});
  const header=request.headers.get('authorization')||'';
  const token=header.startsWith('Bearer ')?header.slice(7):null;
  if(!token)return Response.json({error:'Unauthorized'},{status:401});
  const db=createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await db.auth.getUser(token);
  if(authError||!user)return Response.json({error:'Invalid session'},{status:401});
  let args;
  try{args=await request.json()}catch{return Response.json({error:'Invalid JSON'},{status:400})}
  if(!allowed.has(args.table)||!events.has(args.event)||!isUUID(args.workspace_id)||!isUUID(args.id))return Response.json({error:'Invalid request'},{status:400});
  // Перевіряємо роль: читач не повинен ініціювати жодних змін через n8n.
  const member=await db.from('workspace_members').select('workspace_id,role').eq('workspace_id',args.workspace_id).eq('user_id',user.id).maybeSingle();
  if(member.error||!member.data||!['admin','manager','member'].includes(member.data.role))
    return Response.json({error:'Forbidden'},{status:403});
  // Перевіряємо недавню фактичну операцію в аудиті, щоб клієнт не підписував вигадані події.
  const action={created:'insert',updated:'update',deleted:'delete'}[args.event];
  const cutoff=new Date(Date.now()-120000).toISOString();
  const audit=await db.from('activity_logs').select('id').eq('workspace_id',args.workspace_id)
    .eq('entity_type',args.table).eq('entity_id',args.id).eq('performed_by',user.id)
    .eq('action',action).gte('created_at',cutoff).limit(1);
  if(audit.error||!audit.data?.length)return Response.json({error:'No matching recent CRM change'},{status:403});
  if(args.event!=='deleted'){
    const existing=await db.from(args.table).select('id').eq('workspace_id',args.workspace_id).eq('id',args.id).maybeSingle();
    if(existing.error||!existing.data)return Response.json({error:'Record unavailable'},{status:403});
  }
  const payload={event:args.event,table:args.table,record_id:args.id,workspace_id:args.workspace_id,initiated_by:user.id,at:new Date().toISOString()};
  const body=JSON.stringify(payload);
  const signature=crypto.createHmac('sha256',secret).update(body).digest('hex');
  try{
    const response=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json','X-CRM-Signature':signature},body,signal:AbortSignal.timeout(8000)});
    if(!response.ok)return Response.json({error:'Automation unavailable'},{status:502});
    return Response.json({ok:true});
  }catch{return Response.json({error:'Webhook failed'},{status:502})}
}
