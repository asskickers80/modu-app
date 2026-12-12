import test from 'node:test'
import assert from 'node:assert/strict'
import { createListingServerTransport } from '../src/lib/listingServerTransport.js'

const id='b3ea3550-9e51-4187-972f-83d98ef40ad9'
const requestId='9dfaf848-d9e5-4c27-8eda-6165703cec6a'
const command={version:1,operation:'create',listingId:id,requestId,payload:{listing_type:'seller',title:'등록 요청'},publication:'draft'}
const row={id,status:'draft',updated_at:'2026-11-24T00:00:00Z',revision:0}
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})
const success=(input,ack=row)=>({ok:true,version:1,operation:input.operation,requestId:input.requestId,row:ack})

for(const status of [401,403,409,503]) test(`HTTP ${status}는 같은 요청을 직접 DB로 우회하거나 자동 재시도하지 않는다`,async()=>{
  const requests=[]
  const client=createListingServerTransport({getAccessToken:async()=> 'current-token',fetchImpl:async(url,options)=>{
    requests.push({url,options});return response({ok:false,error:{code:'CUTOVER_REQUIRED',message:'private database details must not leak'}},status)
  }})
  await assert.rejects(client.execute(command),error=>error.status===status&&!error.message.includes('private database'))
  assert.equal(requests.length,1)
  assert.equal(requests[0].url,'/api/listings')
  assert.equal(requests[0].options.headers.Authorization,'Bearer current-token')
  assert.equal(requests[0].options.credentials,'omit')
  assert.equal(requests[0].options.redirect,'error')
})

test('동일 생성 ID/요청 ID는 호출자가 유지하고 응답은 확인된 최소 저장 결과만 반환한다',async()=>{
  const requests=[]
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:async(_url,options)=>{
    const input=JSON.parse(options.body);requests.push(input);return response(success(input,{...row,private:'not copied'}))
  }})
  const args={creationId:id,requestId,payload:{listing_type:'seller'},publication:'draft'}
  assert.deepEqual(await client.saveListing(args),row)
  assert.deepEqual(await client.saveListing(args),row)
  assert.deepEqual(requests[0],requests[1])
})

test('본인 수정은 기존 ID·요청 ID·revision을 보내며 토큰·소유자 객체를 본문에 싣지 않는다',async()=>{
  let sent
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:async(_url,options)=>{
    sent=JSON.parse(options.body);return response(success(sent,{...row,revision:2}))
  }})
  await client.saveListing({editingListingId:id,requestId,expectedRevision:1,payload:{title:'수정'}})
  assert.deepEqual(sent,{version:1,operation:'update',listingId:id,requestId,expectedRevision:1,payload:{title:'수정'}})
  await assert.rejects(client.saveListing({editingListingId:id,requestId,payload:{title:'수정'}}),error=>error.code==='INVALID_REQUEST')
})

test('로그인 조회 실패와 토큰 없음은 서버 호출·익명 폴백 없이 끝난다',async()=>{
  let calls=0
  for(const getAccessToken of [async()=>null,async()=>{throw new Error('storage failure')}]) {
    const client=createListingServerTransport({getAccessToken,fetchImpl:async()=>{calls++;throw new Error('must not fetch')}})
    await assert.rejects(client.execute(command),error=>['AUTH_REQUIRED','AUTH_UNAVAILABLE'].includes(error.code))
  }
  assert.equal(calls,0)
})

test('불명확한 네트워크 응답은 재등록하지 않고 같은 요청 ID를 유지한다',async()=>{
  let calls=0
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:async()=>{calls++;throw new Error('network secret')}})
  await assert.rejects(client.execute(command),error=>error.code==='NETWORK_ERROR'&&!error.message.includes('network secret'))
  assert.equal(calls,1)
})

test('잘못된 ID·revision·JSON 및 큰 요청은 인증·전송 전에 거절한다',async()=>{
  let authCalls=0,fetchCalls=0
  const client=createListingServerTransport({getAccessToken:async()=>{authCalls++;return 'token'},fetchImpl:async()=>{fetchCalls++}})
  for(const input of [{...command,listingId:'bad'},{...command,requestId:null},{...command,operation:'update',expectedRevision:-1},{...command,payload:{deposit:NaN}},{...command,payload:{title:'x'.repeat(131073)}}]) {
    await assert.rejects(client.execute(input),error=>error.code==='INVALID_REQUEST')
  }
  assert.equal(authCalls,0);assert.equal(fetchCalls,0)
})

test('서버 선택 주소는 인증 토큰을 모르는 도메인·http·query로 보내지 않는다',()=>{
  for(const endpoint of ['https://attacker.invalid/api/listings','http://modu-web.vercel.app/api/listings','https://modu-web.vercel.app/api/listings?target=other','https://user:password@modu-web.vercel.app/api/listings','/api/other']) {
    assert.throws(()=>createListingServerTransport({endpoint}),error=>error.code==='INVALID_ENDPOINT')
  }
})

for(const kind of ['html','empty','wrong-id','wrong-operation','missing-revision','wrong-request']) test(`잘못된 저장 응답 ${kind}는 성공으로 처리하지 않는다`,async()=>{
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:async()=>{
    if(kind==='html') return new Response('<html>not api</html>',{headers:{'content-type':'text/html'}})
    let body=success(command)
    if(kind==='empty') body.row=[]
    if(kind==='wrong-id') body.row={...row,id:requestId}
    if(kind==='wrong-operation') body.operation='update'
    if(kind==='missing-revision') body.row={id,status:'draft',updated_at:row.updated_at}
    if(kind==='wrong-request') body.requestId=id
    return response(body)
  }})
  await assert.rejects(client.execute(command),error=>error.code==='INVALID_RESPONSE')
})

test('공개 조회는 로그인 토큰을 전송하거나 요청하지 않는다',async()=>{
  let authCalls=0
  const client=createListingServerTransport({getAccessToken:async()=>{authCalls++;throw new Error('private')},fetchImpl:async(_url,options)=>{
    assert.equal(options.headers.Authorization,undefined)
    return response({ok:true,version:1,operation:'public.list',rows:[],nextCursor:null})
  }})
  assert.deepEqual(await client.listPublic(),{rows:[],nextCursor:null})
  assert.equal(authCalls,0)
})

test('시간초과·취소 시 요청을 중단하고 추가 저장을 시도하지 않는다',async()=>{
  let calls=0
  const client=createListingServerTransport({getAccessToken:async()=> 'token',timeoutMs:5,fetchImpl:async(_url,options)=>{
    calls++;return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}))
  }})
  await assert.rejects(client.execute(command),error=>error.code==='TIMEOUT')
  const controller=new AbortController();controller.abort()
  await assert.rejects(client.execute(command,{signal:controller.signal}),error=>error.code==='CANCELLED')
  assert.equal(calls,1)
})

test('토큰 확인 중 원본 요청을 바꿔도 최초 제출 snapshot을 전송한다',async()=>{
  let unlock,sent
  const client=createListingServerTransport({getAccessToken:()=>new Promise(resolve=>{unlock=resolve}),fetchImpl:async(_url,options)=>{
    sent=JSON.parse(options.body);return response(success(sent))
  }})
  const input=structuredClone(command)
  const pending=client.execute(input)
  input.payload.title='later changed';input.listingId=requestId
  await new Promise(resolve=>setImmediate(resolve))
  unlock('token');await pending
  assert.deepEqual(sent,command)
})


test('공개 응답에 원본 식별자·JSON·연락처나 비공개 상태가 섞이면 그대로 사용하지 않는다',async()=>{
  const safe={id,listingType:'seller',status:'published',title:'공개 제목',regionLabel:'서울 마포구',imageUrls:[]}
  for(const patch of [{user_id:id},{device_id:'private'},{ai_draft:{description:'private'}},{biz_phone:'private'},{status:'hidden'},{description:{user_id:'private'}},{shopName:['private']},{imageUrls:['javascript:tracking()']},{imageUrls:['https://external.invalid/tracking.png']},{location:{address:'도로명',latitude:37,longitude:127,building_name:'private'}}]) {
    const client=createListingServerTransport({fetchImpl:async()=>response({ok:true,version:1,operation:'public.list',rows:[{...safe,...patch}],nextCursor:null})})
    await assert.rejects(client.listPublic(),error=>error.code==='INVALID_RESPONSE')
  }
})


test('토큰 조회 중 시간초과·사용자 취소도 전송 전에 종료한다',async()=>{
  let fetches=0
  const client=createListingServerTransport({getAccessToken:()=>new Promise(()=>{}),timeoutMs:5,fetchImpl:async()=>{fetches++}})
  await assert.rejects(client.execute(command),error=>error.code==='TIMEOUT')
  const controller=new AbortController()
  const pending=client.execute(command,{signal:controller.signal})
  controller.abort()
  await assert.rejects(pending,error=>error.code==='CANCELLED')
  assert.equal(fetches,0)
})

test('abort를 무시하는 전송도 늦은 성공으로 표시하지 않는다',async()=>{
  let finish
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:()=>new Promise(resolve=>{finish=resolve})})
  const controller=new AbortController()
  const pending=client.execute(command,{signal:controller.signal})
  await new Promise(resolve=>setImmediate(resolve))
  controller.abort();finish(response(success(command)))
  await assert.rejects(pending,error=>error.code==='CANCELLED')
})

test('공개 응답의 큰 body는 스트림 중에 중단한다',async()=>{
  const client=createListingServerTransport({fetchImpl:async()=>response({ok:true,version:1,operation:'public.list',rows:[],nextCursor:null,padding:'x'.repeat(524289)})})
  await assert.rejects(client.listPublic(),error=>error.code==='INVALID_RESPONSE')
})


test('생성·공개 상태 변경 응답은 요청한 공개 상태와 달라지면 성공이 아니다',async()=>{
  const client=createListingServerTransport({getAccessToken:async()=> 'token',fetchImpl:async()=>response(success(command,{...row,status:'published'}))})
  await assert.rejects(client.execute(command),error=>error.code==='INVALID_RESPONSE')
})


test('공통 Edge 주소는 지정 프로젝트·경로에서만 선택한다', () => {
  const origin='https://edcqvmgqskeoegpqxlzy.supabase.co'
  assert.doesNotThrow(()=>createListingServerTransport({endpoint:`${origin}/functions/v1/listings-core`,trustedOrigins:[origin]}))
  assert.throws(()=>createListingServerTransport({endpoint:`${origin}/functions/v1/other`,trustedOrigins:[origin]}),error=>error.code==='INVALID_ENDPOINT')
  assert.throws(()=>createListingServerTransport({endpoint:'https://foreign.supabase.co/functions/v1/listings-core',trustedOrigins:['https://foreign.supabase.co']}),error=>error.code==='INVALID_ENDPOINT')
})
