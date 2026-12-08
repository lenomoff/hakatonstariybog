// INTEGRATION: project-storage — authoritative state is in the authenticated API.
const tokenKey = 'point.auth.v1';
const idKey = 'point.project.id.v1';
export const connection = {user:null, projectId:null};

export async function storageRequest(route, {method='GET', body} = {}) {
  let response;
  try {
    response = await fetch('/api/storage' + route, {
      method, headers:{...(localStorage.getItem(tokenKey) ? {Authorization:'Bearer ' + localStorage.getItem(tokenKey)} : {}), ...(body instanceof URLSearchParams ? {'Content-Type':'application/x-www-form-urlencoded'} : {'Content-Type':'application/json'})},
      body:body === undefined ? undefined : body instanceof URLSearchParams ? body : JSON.stringify(body),
      signal:AbortSignal.timeout(15000),
    });
  } catch {throw Error('База недоступна. Текст остаётся в форме; попробуйте сохранить ещё раз.');}
  const data = await response.json();
  if (!response.ok) {const error=Error(typeof data.detail === 'string' ? data.detail : data.error?.message || (response.status === 401 ? 'Войдите в аккаунт.' : 'Не удалось сохранить данные. Проверьте поля и повторите.'));error.status=response.status;throw error;}
  return data;
}

export function authHeaders() {
  const token=localStorage.getItem(tokenKey);
  return token ? {Authorization:'Bearer ' + token} : {};
}

export async function signIn({name,username,password,register=false}) {
  if(register) await storageRequest('/register',{method:'POST',body:{name,username,password}});
  const data=await storageRequest('/token',{method:'POST',body:new URLSearchParams({username,password})});
  localStorage.setItem(tokenKey,data.access_token);
  connection.user=await storageRequest('/me');
  connection.projectId=null;
  localStorage.removeItem(idKey);
}

export function signOut() {
  localStorage.removeItem(tokenKey); localStorage.removeItem(idKey);
  connection.user=null; connection.projectId=null;
}

export async function restoreAccount() {
  if(localStorage.getItem(tokenKey)) connection.user=await storageRequest('/me');
}

export const listProjects = () => storageRequest('/projects/');
export async function openProject(id) {
  const userId=connection.user?.id;
  const project=await storageRequest(`/projects/${id}/workspace`);
  if(userId!==connection.user?.id)throw Error('Аккаунт изменился. Выберите проект заново.');
  connection.projectId=id;
  localStorage.setItem(idKey,String(id));
  return project;
}
export function preferredProject(projects) {
  const linkedId = new URLSearchParams(location.search).get('project');
  const linked = projects.find(p=>String(p.id)===linkedId);
  if(linked)return linked;
  return projects.find(p=>String(p.id)===localStorage.getItem(idKey)) || projects[0];
}

export async function persistProject(project,{createNew=false}={}) {
  if(!connection.user) throw Error('Войдите или зарегистрируйтесь, чтобы сохранить проект в базе. Текст остаётся в форме.');
  if(project.demo) throw Error('Сначала создайте собственный проект. Учебный пример не отправляется в базу.');
  if(createNew || !connection.projectId) {
    const saved=await storageRequest('/projects/',{method:'POST',body:{title:project.name,description:project.idea,workspace:project}});
    connection.projectId=saved.id;
    localStorage.setItem(idKey,String(saved.id));
  } else {
    await storageRequest(`/projects/${connection.projectId}/workspace`,{method:'PUT',body:project});
  }
}

export const chatHistory = id => storageRequest(`/projects/${id}/chat`);
export const saveChat = (id,sender,text) => storageRequest(`/projects/${id}/chat`,{method:'POST',body:{sender,text}});
