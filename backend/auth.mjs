import { sessionOf } from './account.mjs';
import { cookieValue, sha256Hex, secureJson, humanPage } from './util.mjs';

// Existing browser sessions survive unbinding; packs are consumables,
// not a recurring membership. The balance is served by /api/pay/plan.
export async function fallbackAuth(request, env, route) {
  const browser = request.headers.get('accept')?.includes('text/html') || request.headers.get('sec-fetch-mode') === 'navigate';
  if (route === 'GET /api/auth/me') {
    const session = await sessionOf(request,env);
    if (!session) return secureJson(env,{signedIn:false},401);
    return secureJson(env,{signedIn:true,user:{email:session.email,name:null,picture:null},plan:'free',subscription:false});
  }
  if (route === 'GET /api/auth/logout' || route === 'POST /api/auth/logout') {
    const token = cookieValue(request,'shipsite_session');
    if (token) await env.DB.prepare('DELETE FROM shipsite_sessions WHERE token_hash=?').bind(await sha256Hex(token)).run();
    const response = browser ? new Response(null,{status:303,headers:{Location:'/', 'Cache-Control':'no-store'}}) : secureJson(env,{ok:true});
    for (const name of ['shipsite_session','shipsite_session_hint']) response.headers.append('Set-Cookie',`${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax${name==='shipsite_session'?'; HttpOnly':''}`);
    return response;
  }
  if (route === 'GET /api/auth/config') return secureJson(env,{sign_in_ready:false});
  if (route === 'GET /api/auth/unavailable') return humanPage(env,{title:'Sign-in unavailable',heading:'Sign-in is not set up yet',message:'You can still generate a free cover letter without signing in.',href:'/',linkLabel:'Back to the generator'});
  if (route === 'GET /api/auth/google/start' || route === 'GET /api/auth/google/callback') {
    return browser ? Response.redirect(new URL('/api/auth/unavailable',request.url),302) : secureJson(env,{error:'google_auth_not_configured'},409);
  }
  return secureJson(env,{error:'not_found'},404);
}
