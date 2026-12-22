/** Offline tests for actual frontend modules. Node is only a test runner, not an app dependency.
 * node --test tests/client-tests.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {formatINR} from '../assets/js/shared/utils/formatters.js';
import {Auth} from '../assets/js/shared/auth.js';
import {apiRequest} from '../assets/js/shared/api.js';

const storage=()=>{const map=new Map(); return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
globalThis.localStorage=storage();
globalThis.sessionStorage=storage();
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

test('INR formatting and privacy mask',()=>{
  assert.equal(formatINR('1234567.10'),'₹12,34,567.10');
  assert.equal(formatINR('-25.11'),'-₹25.11');
  assert.equal(formatINR('••••••'),'₹••••••');
});
test('tokens are not kept in persistent local storage',()=>{
  Auth.setTokens('access','refresh');
  assert.equal(Auth.getAccessToken(),'access');
  assert.equal(localStorage.getItem(Auth.TOKEN_KEY),null);
  Auth.clearSession();
  assert.equal(Auth.getAccessToken(),null);
});
test('unverified cached profile cannot authorize a page',async()=>{
  Auth.setTokens('access','refresh');Auth.setUser({role:'ADMIN'});
  globalThis.fetch=async()=>{throw Error('offline');};
  assert.equal(await Auth.verifySession(),null);
});
test('parallel expired requests refresh once',async()=>{
  Auth.setTokens('old','refresh');
  let refreshes=0;
  globalThis.fetch=async(url,options)=>{
    if(url.endsWith('/auth/refresh')){refreshes++;await new Promise(r=>setTimeout(r,15));return response(200,{access_token:'new',refresh_token:'new-refresh'});}
    return options.headers.get('Authorization')==='Bearer new'?response(200,{ok:true}):response(401,{error:'expired'});
  };
  const results=await Promise.all([apiRequest('/a'),apiRequest('/b')]);
  assert.equal(refreshes,1);assert.deepEqual(results,[{ok:true},{ok:true}]);
});
test('all concurrent requests reject when refresh fails',async()=>{
  Auth.setTokens('old','refresh');
  globalThis.fetch=async(url)=>{if(url.endsWith('/auth/refresh'))await new Promise(r=>setTimeout(r,15));return response(401,{error:'expired'});};
  const results=await Promise.allSettled([apiRequest('/a'),apiRequest('/b')]);
  assert.equal(results.every(r=>r.status==='rejected'),true);
});

test('all role navigation paths exist and page modules mount',async()=>{
  const {ROLE_MENUS,PAGE_REGISTRY}=await import('../assets/js/pages/registry.js');
  const fs=await import('node:fs/promises');
  for(const [role,items] of Object.entries(ROLE_MENUS)){
    for(const item of items){
      const page=PAGE_REGISTRY[item.pageId];
      assert.ok(page.roles.includes(role),item.pageId);
      const html=await fs.readFile(new URL('..'+item.path,import.meta.url),'utf8');
      assert.ok(html.includes('data-page="'+item.pageId+'"'),item.path);
      assert.equal(typeof (await page.load()).mount,'function',item.pageId);
    }
  }
});
test('banking API passes statement filters, cash and service decisions',async()=>{
  const {bankingService}=await import('../assets/js/services/banking.js');
  const calls=[];Auth.setTokens('token','refresh');
  globalThis.fetch=async(url,options)=>{calls.push([new URL(url),options]);return response(200,{ok:true});};
  await bankingService.statement(8,{direction:'DEBIT',start:'2026-12-01',search:'voucher',end:''});
  assert.equal(calls[0][0].pathname,'/accounts/8/statement');
  assert.equal(calls[0][0].searchParams.get('direction'),'DEBIT');
  assert.equal(calls[0][0].searchParams.has('end'),false);
  const cash={account_id:8,txn_type:'DEPOSIT',amount:'25.11',request_id:'test',description:'voucher'};
  await bankingService.cash(cash);
  assert.deepEqual(JSON.parse(calls[1][1].body),cash);
  assert.equal(calls[1][0].pathname,'/accounts/cash/post');
  await bankingService.decideRequest(42,{status:'RESOLVED',officer_note:'Processed'});
  assert.equal(calls[2][0].pathname,'/service-requests/42');
  assert.equal(calls[2][1].method,'PATCH');
});

test('exact decimal paise comparisons at NUMERIC(15,2) limits',async()=>{
  const {moneyPaise}=await import('../assets/js/shared/utils/formatters.js');
  assert.equal(moneyPaise('0.01'),1n);
  assert.equal(moneyPaise('-1.10'),-110n);
  assert.equal(moneyPaise('9999999999999.99'),999999999999999n);
  assert.equal(moneyPaise('9999999999999.99')-moneyPaise('9999999999999.98'),1n);
  assert.throws(()=>moneyPaise('0.001'));
});

test('account directory filters by account status, type and masked number',async()=>{
  const {filterAccountDirectory,mayTransfer}=await import('../assets/js/pages/customer/accounts.js');
  const a={account_type:'SAVINGS',nickname:'Primary savings',status:'ACTIVE',is_active:true,account_number:'•••• 0001'};
  const b={account_type:'CURRENT',nickname:'Business',status:'FROZEN',is_active:false,account_number:'•••• 0002'};
  const c={account_type:'SAVINGS',nickname:'Holiday fund',status:'CLOSED',is_active:false,account_number:'•••• 0003'};
  assert.deepEqual(filterAccountDirectory([a,b,c],{status:'ACTIVE'}),[a]);
  assert.deepEqual(filterAccountDirectory([a,b,c],{status:'ALL',type:'CURRENT',search:'0002'}),[b]);
  assert.deepEqual(filterAccountDirectory([a,b,c],{status:'CLOSED',search:'HOLIDAY'}),[c]);
  assert.equal(mayTransfer(a),true);assert.equal(mayTransfer(b),false);assert.equal(mayTransfer(c),false);
});
test('account summary adds recorded balances in exact decimal paise',async()=>{
  const {totalRecordedBalance}=await import('../assets/js/pages/customer/accounts.js');
  assert.equal(totalRecordedBalance([{balance:'9999999999999.99'},{balance:'0.01'}]),'10000000000000.00');
  assert.equal(totalRecordedBalance([{balance:'0.10'},{balance:'0.20'}]),'0.30');
  assert.equal(totalRecordedBalance([]),'0.00');
});
test('page finder filters only links from the active role',async()=>{
  const {filterNavigation}=await import('../assets/js/shared/components/quick-navigation.js');
  const {ROLE_MENUS}=await import('../assets/js/pages/registry.js');
  assert.ok(filterNavigation(ROLE_MENUS.CUSTOMER,'account').length);
  assert.deepEqual(filterNavigation(ROLE_MENUS.CUSTOMER,'cash counter'),[]);
  assert.ok(filterNavigation(ROLE_MENUS.BANK_OFFICER,'cash').length);
  assert.equal(filterNavigation(ROLE_MENUS.CUSTOMER,'').length,ROLE_MENUS.CUSTOMER.length);
});
