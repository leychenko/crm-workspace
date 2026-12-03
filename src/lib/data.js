import { supabase } from './supabase';

export const collections=['companies','contacts','deals','tasks','invoices'];
export async function getMemberships(userId){
  const {data,error}=await supabase.from('workspace_members')
    .select('workspace_id,role,workspaces(id,name)').eq('user_id',userId).limit(10);
  if(error)throw error;
  return data||[];
}
export async function createWorkspace(name){
  const {data,error}=await supabase.rpc('create_workspace',{p_name:name});
  if(error)throw error;
  return data;
}
export async function getWorkspaceData(workspaceId){
  const results=await Promise.all([
    ...collections.map(t=>supabase.from(t).select('*').eq('workspace_id',workspaceId).order('created_at',{ascending:false}).limit(1000)),
    supabase.from('workspace_members').select('user_id,role,display_name,department,created_at').eq('workspace_id',workspaceId).limit(1000),
    supabase.from('activity_logs').select('id,entity_type,action,created_at').eq('workspace_id',workspaceId).order('created_at',{ascending:false}).limit(15),
  ]);
  const errors=results.filter(r=>r.error);
  if(errors.length)throw errors[0].error;
  const res={};
  collections.forEach((t,i)=>{res[t]=results[i].data||[]});
  res.members=results[collections.length].data||[];
  res.activities=(results[collections.length+1].data||[]).map(x=>({...x,description:`${({companies:'Компанія',contacts:'Контакт',deals:'Угода',tasks:'Завдання',invoices:'Рахунок'})[x.entity_type]||'Запис'}: ${({INSERT:'створено',UPDATE:'оновлено',DELETE:'видалено'})[String(x.action).toUpperCase()]||x.action}`,kind:x.entity_type}));
  return res;
}
export async function saveRow(table,values,workspaceId){
  const clean={...values,workspace_id:workspaceId};
  delete clean.created_at;
  delete clean.updated_at;
  if(clean.company_id==='')clean.company_id=null;
  for(const key of ['due_date','close_date'])if(clean[key]==='')clean[key]=null;
  const isUpdate=typeof clean.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean.id);
  let result;
  if(isUpdate){
    const recordId=clean.id;
    delete clean.id;
    result=await supabase.from(table).update(clean).eq('id',recordId).eq('workspace_id',workspaceId).select().single();
  }else{
    delete clean.id;
    result=await supabase.from(table).insert(clean).select().single();
  }
  if(result.error)throw result.error;
  return result.data;
}
export async function removeRow(table,id){
  const {error}=await supabase.from(table).delete().eq('id',id);
  if(error)throw error;
}
export async function addMember(workspaceId,email,role){
  const {data,error}=await supabase.rpc('add_existing_member',{p_workspace_id:workspaceId,p_email:email,p_role:role});
  if(error)throw error;
  return data;
}
