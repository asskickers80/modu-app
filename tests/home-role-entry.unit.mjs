import test from 'node:test'
import assert from 'node:assert/strict'
import {HOME_ROLE_ENTRY_KEY,HOME_ROLE_ENTRY_TTL,HOME_ENTRY_ROLES,homeEntryRole,homeRoleLoginHref,homeRoleEntryHref,beginHomeRoleEntry,readHomeRoleEntry,clearHomeRoleEntry,serverEntrySnapshot,restoreServerEntry,homeRoleHome} from '../src/lib/homeRoleEntry.js'
const storage = () => {const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}}
test('only six roles can become fixed login/entry/dashboard destinations',()=>{
 for(const r of HOME_ENTRY_ROLES){assert.equal(homeEntryRole(r),r);assert.equal(homeRoleLoginHref(r),'/a4?mode=login&profile='+r);assert.equal(homeRoleEntryHref(r),'/account/entry?profile='+r);assert.match(homeRoleHome(r),/^\/a7\/[a-z]+$/)}
 for(const r of ['admin','staff','__proto__','constructor','https://evil.example','//evil.example','/a7/seller',null]){assert.equal(homeEntryRole(r),null);assert.equal(homeRoleEntryHref(r),'/')}
})
test('home hint is separate from signup state and old action return path',()=>{
 const s=storage();s.setItem('modu_pending_roles','["landlord"]');s.setItem('modu_onboarding_answers','{"region":"A"}');s.setItem('modu_return_to','https://evil.example');beginHomeRoleEntry('seller',s,1000)
 assert.equal(readHomeRoleEntry(s,1100),'seller');assert.equal(s.getItem('modu_pending_roles'),'["landlord"]');assert.equal(s.getItem('modu_onboarding_answers'),'{"region":"A"}');assert.equal(s.getItem('modu_return_to'),null);clearHomeRoleEntry(s);assert.equal(readHomeRoleEntry(s,1100),null)
})
test('expired, malformed and wrong-purpose hints cannot hijack a later login',()=>{
 const s=storage();beginHomeRoleEntry('operating',s,1000);assert.equal(readHomeRoleEntry(s,1001+HOME_ROLE_ENTRY_TTL),null)
 for(const value of ['{',JSON.stringify({version:1,purpose:'signup',role:'seller',createdAt:1000}),JSON.stringify({version:1,purpose:'home-role-login',role:'staff',createdAt:1000})]){s.setItem(HOME_ROLE_ENTRY_KEY,value);assert.equal(readHomeRoleEntry(s,1100),null);assert.equal(s.getItem(HOME_ROLE_ENTRY_KEY),null)}
})
test('server category and stored server roles alone determine available business profiles',()=>{
 const x=serverEntrySnapshot({id:'B'},{category:'seller',nickname:'B',profile_data:{roles:['landlord','seller','admin','__proto__'],region:'서버 지역'}})
 assert.deepEqual(x.roles,['seller','landlord','browsing']);assert.equal(x.hasProfile,true);assert.equal(x.data.roleData.seller.region,'서버 지역');assert.equal(x.roles.includes('operating'),false)
 assert.deepEqual(serverEntrySnapshot({id:'B'},null).roles,['browsing'])
})
test('account B restore replaces A caches rather than retaining A role data',()=>{
 const s=storage();s.setItem('modu_user_profile',JSON.stringify({category:'operating',secret:'A-only',roleData:{operating:{region:'A-only'}}}));s.setItem('modu_profiles','[{"category":"operating"}]');s.setItem('modu_device_id','A-device')
 const x=serverEntrySnapshot({id:'B',user_metadata:{device_id:'B-device'}},{category:'seller',nickname:'B',profile_data:{roles:['landlord'],roleData:{landlord:{region:'B-region'}}}});restoreServerEntry(x,'landlord',s)
 const p=JSON.parse(s.getItem('modu_user_profile'));assert.equal(p.category,'landlord');assert.equal(p.secret,undefined);assert.equal(p.roleData.operating,undefined);assert.equal(p.roleData.landlord.region,'B-region');assert.equal(s.getItem('modu_device_id'),'B-device');assert.equal(s.getItem('modu_profile_owner_id'),'B');assert.deepEqual(p.roles,['seller','landlord'])
})
test('unowned role restore is rejected, and unavailable storage does not keep mixed caches',()=>{
 const x=serverEntrySnapshot({id:'B'},{category:'seller',profile_data:{}}),s=storage();assert.throws(()=>restoreServerEntry(x,'business',s));assert.equal(s.getItem('modu_user_profile'),null)
 const failing={...s,setItem(){throw new Error('quota')}};assert.throws(()=>restoreServerEntry(x,'seller',failing),/프로필을 저장하지 못했습니다/)
})
