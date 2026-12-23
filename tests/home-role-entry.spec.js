import {test,expect} from './fixtures.js'
import {seedSession} from './helpers.js'
const DB='https://edcqvmgqskeoegpqxlzy.supabase.co'
const KEY='modu_home_role_entry_v1'
const roles=[['operating','사장님'],['seller','양도인'],['landlord','소유주'],['startup','창업자'],['business','기업회원'],['browsing','방문자']]
async function mock(page,{owned=['seller','landlord','operating','startup','business'],profile=null,missing=false,error=false}={}){
 const user={id:'entry-user',aud:'authenticated',email:'entry@example.test',user_metadata:{device_id:'account-device'}};const writes=[];const state={user,profile:profile??{category:'seller',nickname:'역할 검수',profile_data:{roles:owned}},error,missing}
 await page.route(DB+'/**',async r=>{const q=r.request(),u=new URL(q.url());if(u.pathname.startsWith('/auth/v1/token'))return r.fulfill({json:{access_token:'entry-access',token_type:'bearer',expires_in:3600,refresh_token:'entry-refresh',user:state.user}});if(u.pathname==='/auth/v1/user')return r.fulfill({json:state.user});if(u.pathname==='/auth/v1/logout')return r.fulfill({status:204,body:''});if(u.pathname.startsWith('/rest/v1/')){
 if(q.method()!=='GET')writes.push({path:u.pathname,method:q.method(),body:q.postData()});
 if(u.pathname==='/rest/v1/profiles'&&q.method()==='GET')return state.error?r.fulfill({status:500,json:{message:'isolated profile read failed'}}):r.fulfill({json:state.missing?null:state.profile});
 return r.fulfill({status:q.method()==='GET'?200:204,body:q.method()==='GET'?'[]':'',headers:{'content-type':'application/json'}})}return r.fulfill({status:503,json:{error:'isolated auth endpoint'}})})
 return{state,writes,profileWrites:()=>writes.filter(x=>x.path==='/rest/v1/profiles'),identityWrites:()=>writes.filter(x=>['profiles','listings','conversations','messages'].some(t=>x.path==='/rest/v1/'+t))}
}
async function emailLogin(page){await page.getByRole('button',{name:'이메일로 로그인',exact:true}).click();await page.locator('input[type=email]:visible').fill('entry@example.test');await page.locator('input[type=password]:visible').fill('fixture-password');await page.getByRole('button',{name:'로그인하기',exact:true}).click()}
async function hint(page,role='seller'){await page.addInitScript(([k,r])=>localStorage.setItem(k,JSON.stringify({version:1,purpose:'home-role-login',role:r,createdAt:Date.now()})),[KEY,role])}
for(const[role,label]of roles)test(`${label}: login link → verified profile home without adding account roles`,async({page})=>{
 const m=await mock(page);await page.goto('/a4?mode=login&profile='+role);await expect(page).toHaveURL(new RegExp('/a4\\?mode=login&profile='+role+'$'));await expect(page.getByRole('heading',{name:'로그인해 주세요',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'선택한 프로필'}).getByText(label+' 마이페이지',{exact:true})).toBeVisible();await emailLogin(page);await expect(page).toHaveURL(new RegExp('/a7/'+role+'$'));
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('modu_user_profile')).category)).toBe(role);expect(m.identityWrites()).toEqual([]);expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
})
test('signed-in member still sees login entry and can continue with current account',async({page})=>{
 const m=await mock(page);await seedSession(page,{id:'entry-user'});await page.goto('/a4?mode=login&profile=landlord');await expect(page.getByRole('heading',{name:'로그인해 주세요'})).toBeVisible();await page.getByRole('button',{name:'현재 계정으로 계속'}).click();await expect(page).toHaveURL(/\/a7\/landlord$/);expect(m.identityWrites()).toEqual([])
})
test('unowned profile is not added; available profile is selected after another server check',async({page})=>{
 const m=await mock(page,{owned:['seller']});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=business');await expect(page.getByText('이 계정에는 기업회원 프로필이 없습니다.',{exact:true})).toBeVisible();expect(m.profileWrites()).toEqual([]);await page.getByRole('button',{name:'양도인 마이페이지로'}).click();await expect(page).toHaveURL(/\/a7\/seller$/);expect(m.profileWrites()).toEqual([])
})
test('profile read failure stays retryable and does not become profile creation',async({page})=>{
 const m=await mock(page,{error:true});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=seller');await expect(page.getByRole('alert')).toContainText('프로필을 확인하지 못했습니다.');await expect(page.getByRole('button',{name:'프로필 추가'})).toHaveCount(0);expect(m.profileWrites()).toEqual([]);m.state.error=false;await page.getByRole('button',{name:'다시 확인'}).click();await expect(page).toHaveURL(/\/a7\/seller$/)
})
test('missing profile row uses explicit first registration instead of update-only profile addition',async({page})=>{
 const m=await mock(page,{missing:true});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=seller');await expect(page.getByText('아직 프로필 등록이 완료되지 않았습니다.')).toBeVisible();await page.getByRole('button',{name:'프로필 등록',exact:true}).click();await expect(page).toHaveURL(/\/a2$/);expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull();expect(m.profileWrites()).toEqual([])
})
test('A cache and stale signup roles cannot leak into B home login',async({page})=>{
 const m=await mock(page,{owned:['seller']});await page.addInitScript(()=>{localStorage.setItem('modu_profiles','[{"category":"business","active":true}]');localStorage.setItem('modu_user_profile','{"category":"business","secret":"other-account","roleData":{"business":{"region":"other-account"}}}');localStorage.setItem('modu_pending_roles','["business"]');localStorage.setItem('modu_onboarding_answers','{"category":"business"}')});await page.goto('/a4?mode=login&profile=seller');await emailLogin(page);await expect(page).toHaveURL(/\/a7\/seller$/);const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('modu_user_profile')));expect(p.secret).toBeUndefined();expect(p.roles).toEqual(['seller']);expect(m.identityWrites()).toEqual([])
})
test('profile addition explicitly ends home intent rather than looping back into it',async({page})=>{
 await mock(page,{owned:['seller']});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=operating');await page.getByRole('button',{name:'프로필 추가',exact:true}).click();await expect(page).toHaveURL(/\/a2\?multiprofile=1$/);expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
})
test('new home destination overrides stale external returnTo and invalid roles never redirect externally',async({page})=>{
 await mock(page);await page.addInitScript(()=>localStorage.setItem('modu_return_to','https://evil.example'));await page.goto('/a4?mode=login&profile=seller');await emailLogin(page);await expect(page).toHaveURL(/\/a7\/seller$/);await page.goto('/account/entry?profile=https://evil.example');await expect(page).toHaveURL(/\/$/)
})
test('Kakao callback existing session carries home intent through server verification',async({page})=>{
 const m=await mock(page);await seedSession(page,{id:'entry-user'});const state=btoa(encodeURIComponent(JSON.stringify({h:'landlord',i:'login'})));await page.goto('/auth/kakao-callback?code=home-existing&state='+encodeURIComponent(state));await expect(page).toHaveURL(/\/a7\/landlord$/);expect(m.identityWrites()).toEqual([])
})
test('Naver home state without its saved request stops before token exchange or old profile writes',async({page})=>{
 const m=await mock(page);const calls=[];await page.route(/naver-auth|\/nid\/|\/napi\//,r=>{calls.push(r.request().url());return r.fulfill({status:500,json:{ok:false}})});const state=btoa(encodeURIComponent(JSON.stringify({h:'landlord',nonce:'fixture'})));await page.goto('/auth/naver-callback?code=missing-context&state='+encodeURIComponent(state));await expect(page.getByText('로그인 요청을 확인할 수 없습니다. 다시 로그인해 주세요.')).toBeVisible();expect(calls).toEqual([]);expect(m.identityWrites()).toEqual([])
})
test('password recovery is never intercepted by the home login hint',async({page})=>{
 await mock(page);await seedSession(page,{id:'entry-user'});await hint(page);await page.goto('/auth/reset-password');await expect(page).toHaveURL(/\/auth\/reset-password$/);await expect(page.getByText('새 비밀번호', {exact:false}).first()).toBeVisible()
})

test('late account A profile response cannot replace B after session changes',async({page})=>{
 const m=await mock(page);await seedSession(page,{id:'entry-user'});let release,started,returned;const wait=new Promise(r=>{release=r}),seen=new Promise(r=>{started=r}),done=new Promise(r=>{returned=r});
 await page.route(DB+'/rest/v1/profiles*',async r=>{const id=new URL(r.request().url()).searchParams.get('id');if(id==='eq.entry-user'){started();await wait;await r.fulfill({json:{category:'operating',nickname:'A-old',profile_data:{roles:['operating'],secret:'A-only'}}});returned();return}return r.fulfill({json:{category:'operating',nickname:'B-current',profile_data:{roles:['operating']}}})});
 await page.goto('/account/entry?profile=operating');await seen;m.state.user={...m.state.user,id:'account-B'};await page.evaluate(async()=>{const{ supabase }=await import('/src/lib/supabase.js');await supabase.auth.signInWithPassword({email:'b@example.test',password:'fixture-password'})});await expect(page).toHaveURL(/\/a7\/operating$/);release();await done;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('modu_user_profile')));expect(p.name).toBe('B-current');expect(p.secret).toBeUndefined();expect(await page.evaluate(()=>localStorage.getItem('modu_profile_owner_id'))).toBe('account-B');expect(m.profileWrites()).toEqual([])
})

test('registration sign-out that cannot be verified never reaches first registration (A2) and writes nothing',async({page})=>{
 const m=await mock(page,{missing:true});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=seller');await expect(page.getByText('아직 프로필 등록이 완료되지 않았습니다.')).toBeVisible()
 await page.evaluate(async()=>{const{supabase}=await import('/src/lib/supabase.js');supabase.auth.getSession=async()=>({data:{session:null},error:{message:'isolated getSession failure'}})})
 await page.getByRole('button',{name:'프로필 등록',exact:true}).click();await expect.poll(()=>/\/(account\/entry|a4)\?/.test(page.url())).toBe(true);await page.waitForTimeout(1000);expect(new URL(page.url()).pathname).not.toBe('/a2');expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).not.toBeNull();expect(m.profileWrites()).toEqual([])
})
test('registration still reaches A2 when sign-out is verified (no session, no error)',async({page})=>{
 const m=await mock(page,{missing:true});await seedSession(page,{id:'entry-user'});await page.goto('/account/entry?profile=seller');await page.getByRole('button',{name:'프로필 등록',exact:true}).click();await expect(page).toHaveURL(/\/a2$/);expect(m.profileWrites()).toEqual([])
})
test('Naver home state with matching saved request keeps the hint through the callback; user cancel exchanges nothing and leaving to plain A4 releases the hint',async({page})=>{
 const m=await mock(page);const calls=[];await page.route(/naver-auth|\/nid\/|\/napi\//,r=>{calls.push(r.request().url());return r.fulfill({status:500,json:{ok:false}})})
 const state=btoa(encodeURIComponent(JSON.stringify({h:'landlord',nonce:'fixture'})))
 await page.addInitScript(s=>{if(!sessionStorage.getItem('naver_oauth_state'))sessionStorage.setItem('naver_oauth_state',s)},state)
 await page.goto('/auth/naver-callback?code=saved-ok&state='+encodeURIComponent(state));await expect.poll(()=>page.evaluate(k=>Boolean(localStorage.getItem(k)),KEY)).toBe(true);expect(m.identityWrites()).toEqual([])
 const before=calls.length
 await page.goto('/auth/naver-callback?error=access_denied&state=x');await expect(page.getByText('네이버 로그인을 취소했어요.')).toBeVisible();expect(calls.length).toBe(before);expect(m.identityWrites()).toEqual([])
 await page.goto('/a4');await expect.poll(()=>page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
})
test('unmocked Supabase auth reads are blocked by the shared guard (fake token never reaches the real Auth)',async({page})=>{
 await page.goto('/a2');const r=await page.evaluate(async url=>{const res=await fetch(url+'/auth/v1/user',{headers:{Authorization:'Bearer fake'}});return{status:res.status,body:await res.text()}},DB)
 expect(r.status).toBe(401);expect(r.body).toContain('AUTH-GUARD')
})

test('"다른 계정으로 로그인": unverified sign-out shows a visible alert and does not start the home intent',async({page})=>{
 const m=await mock(page);await seedSession(page,{id:'entry-user'});await page.goto('/a4?mode=login&profile=seller')
 await expect(page.getByRole('button',{name:'다른 계정으로 로그인'})).toBeVisible()
 await page.evaluate(async()=>{const{supabase}=await import('/src/lib/supabase.js');supabase.auth.getSession=async()=>({data:{session:null},error:{message:'isolated getSession failure'}})})
 await page.getByRole('button',{name:'다른 계정으로 로그인'}).click()
 await expect(page.getByRole('alert').filter({hasText:'로그아웃을 확인하지 못했습니다. 다시 시도해 주세요.'})).toBeVisible()
 expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull();expect(m.identityWrites()).toEqual([])
})
test('"다른 계정으로 로그인": verified sign-out keeps the role intent for the next login',async({page})=>{
 const m=await mock(page);await seedSession(page,{id:'entry-user'});await page.goto('/a4?mode=login&profile=seller');await page.getByRole('button',{name:'다른 계정으로 로그인'}).click()
 await expect.poll(()=>page.evaluate(k=>Boolean(localStorage.getItem(k)),KEY)).toBe(true);await expect(page.getByRole('alert').filter({hasText:'로그아웃을 확인하지 못했습니다'})).toHaveCount(0);expect(m.identityWrites()).toEqual([])
})

test('in-app back from the role login screen (same document) releases the home intent',async({page})=>{
 await mock(page);await page.goto('/a2');await page.evaluate(()=>{history.pushState({},'','/a4?mode=login&profile=seller');dispatchEvent(new PopStateEvent('popstate'))});await expect.poll(()=>page.evaluate(k=>Boolean(localStorage.getItem(k)),KEY)).toBe(true)
 await page.goBack();await expect(page).toHaveURL(/\/a2$/);await expect.poll(()=>page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
})

test('full-document back to A2 and leaving to another page also release the home intent',async({page})=>{
 await mock(page);await page.goto('/a2');await page.goto('/a4?mode=login&profile=seller');await expect.poll(()=>page.evaluate(k=>Boolean(localStorage.getItem(k)),KEY)).toBe(true)
 await page.goBack();await expect(page).toHaveURL(/\/a2$/);await expect.poll(()=>page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
 await page.goto('/a4?mode=login&profile=landlord');await expect.poll(()=>page.evaluate(k=>Boolean(localStorage.getItem(k)),KEY)).toBe(true);await page.goto('/a2');await expect.poll(()=>page.evaluate(k=>localStorage.getItem(k),KEY)).toBeNull()
})
