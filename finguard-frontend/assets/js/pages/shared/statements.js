import { el, clearNode } from '../../shared/utils/dom.js';
import { formatINR, formatDate, moneyPaise } from '../../shared/utils/formatters.js';
import { accountsService } from '../../services/accounts.js';
import { bankingService } from '../../services/banking.js';
import { pageHeader, errorState, statusChip } from '../../shared/components/index.js';
import { field,input,select,btn,sectionTitle,blank,simpleTable,pager,downloadCsv,accountLabel,detailRows,link } from '../../shared/components/bank-ui.js';

export async function mount(container,{user}) {
  const customer=user.role==='CUSTOMER';
  const id=new URLSearchParams(location.search).get('account');
  const heading=pageHeader({title:'Account statements',description:'Search posted transactions by period, type or reference.'});
  const choice=el('section',{className:'card bank-panel'}), summary=el('div'), result=el('div',{className:'card bank-panel'});
  container.append(heading,choice,summary,result);
  let accounts=[], account=null, filters={}, generation=0;
  const accountSelect=select([['','Choose account']]);
  const lookup=input('search',{placeholder:'Account number, customer ID or name',maxlength:100});
  const lookupBtn=btn('Find accounts',search,true);
  const start=input('date'),end=input('date'),direction=select([['','All transactions'],['CREDIT','Credits only'],['DEBIT','Debits only']]);
  const reference=input('text',{placeholder:'Reference or narration',maxlength:100});
  const error=el('p',{className:'bank-error',attrs:{role:'alert'}});
  const apply=btn('Apply filters',()=>{if(start.value&&end.value&&start.value>end.value){error.textContent='From date must be before or equal to To date.';return;}error.textContent='';filters={start:start.value,end:end.value,direction:direction.value,search:reference.value.trim()};load(0);},true);
  const reset=btn('Clear',()=>{start.value=end.value=direction.value=reference.value='';filters={};error.textContent='';load(0)});
  if(!customer) choice.append(el('div',{className:'bank-search-row',children:[field('Find a customer account',lookup),lookupBtn]}));
  choice.append(field('Account',accountSelect),el('div',{className:'bank-filter-grid',children:[field('From date',start),field('To date',end),field('Transaction type',direction),field('Search',reference)]}),error,el('div',{className:'bank-actions',children:[apply,reset]}));
  async function search(){
    try{
      if(!lookup.value.trim()){error.textContent='Enter an account number or customer name.';return;}
      lookupBtn.disabled=true;error.textContent='';
      accounts=await accountsService.getAccounts({search:lookup.value.trim(),limit:100});
      populate();
      if(!accounts.length){account=null;clearNode(summary);clearNode(result);result.append(blank('No matching accounts','Try another account number or customer name.'));}
    }catch(e){error.textContent=e.message||'Search failed.';}finally{lookupBtn.disabled=false;}
  }
  lookup.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();search();}});
  function populate(){
    clearNode(accountSelect);accountSelect.append(el('option',{text:'Select an account',attrs:{value:''}}));
    accounts.forEach(a=>accountSelect.append(el('option',{text:accountLabel(a),attrs:{value:String(a.account_id)}})));
    if(accounts.length){accountSelect.value=String(accounts.find(a=>String(a.account_id)===id)?.account_id||accounts[0].account_id);}choose();
  }
  let reveal = !customer || sessionStorage.getItem('finguard_hide_balance')!=='true';
  function choose(){
    account=accounts.find(a=>String(a.account_id)===accountSelect.value)||null;
    ++generation;clearNode(summary);clearNode(result);
    apply.disabled=reset.disabled=!account;
    if(!account){result.append(blank('Select an account','Find or select an account to view its ledger.'));return;}
    summary.append(el('section',{className:'card statement-overview',children:[
      el('div',{children:[el('p',{text:'Account balance'}),el('h2',{text:reveal?formatINR(account.balance):'₹ ••••••'}),el('p',{text:accountLabel(account)})]}),
      statusChip(account.status),customer?btn(reveal?'Hide amounts':'Show amounts',()=>{reveal=!reveal;sessionStorage.setItem('finguard_hide_balance',String(!reveal));choose();}):null,
      !customer && user.role==='BANK_OFFICER' && account.status==='ACTIVE'?link('Cash counter','/officer/cash.html?account='+account.account_id):null
    ].filter(Boolean)}));
    if(reveal) load(0);else result.append(blank('Amounts are hidden','Select Show amounts to display and download your transactions.'));
  }
  accountSelect.addEventListener('change',choose);
  async function load(offset=0){
    if(!account||!reveal)return;
    const seq=++generation, selected=account;
    clearNode(result);result.append(el('p',{text:'Loading posted transactions…',attrs:{role:'status'}}));
    try{
      const data=await bankingService.statement(selected.account_id,{...filters,limit:25,offset});
      if(seq!==generation)return;
      const rows=data.entries||[];
      const exp=btn('Download CSV (this page)',()=>{
        downloadCsv('BankCore_Statement_'+String(selected.account_number).slice(-4)+'.csv',[
          ['Date','Reference','Type','Description','Debit (INR)','Credit (INR)','Balance (INR)'],
          ...rows.map(t=>[t.created_at,t.reference,t.txn_type,t.description,moneyPaise(t.delta)<0n?String(t.delta).replace(/^-/,''):'',moneyPaise(t.delta)>0n?t.delta:'',t.balance_after])
        ]);
      });exp.disabled=!rows.length;
      clearNode(result);result.append(sectionTitle('Posted transactions',exp));
      if(!rows.length)result.append(blank('No matching transactions','Change the account or extend the selected period.'));
      else result.append(simpleTable(['Date / reference','Narration','Debit (₹)','Credit (₹)','Balance (₹)'],rows.map(t=>[
        el('div',{children:[el('strong',{text:formatDate(t.created_at)}),el('small',{className:'bank-subline',text:t.reference})]}),
        el('div',{children:[el('strong',{text:t.description||t.txn_type}),el('small',{className:'bank-subline',text:t.txn_type})]}),
        moneyPaise(t.delta)<0n?el('span',{className:'money-debit',text:formatINR(String(t.delta).replace(/^-/,'')).slice(1)}):'—',
        moneyPaise(t.delta)>0n?el('span',{className:'money-credit',text:formatINR(t.delta).slice(1)}):'—',formatINR(t.balance_after).slice(1)
      ])));
      result.append(pager(offset,rows.length,data.has_more,25,load));
    }catch(e){if(seq===generation){clearNode(result);result.append(errorState({title:'Unable to load statement',message:e.message,onRetry:()=>load(offset)}));}}
  }
  try {
    if(customer){accounts=await accountsService.getAllAccounts();populate();}
    else if(id&&/^\d+$/.test(id)){accounts=[await accountsService.getAccount(id)];populate();}
    else choose();
    if(customer&&!accounts.length){apply.disabled=reset.disabled=true;clearNode(result);result.append(blank('No accounts yet','Contact your bank officer to open an account.'));}
  }catch(e){result.append(errorState({title:'Unable to load accounts',message:e.message,onRetry:()=>location.reload()}));}
}
