import { accountsService } from '../../services/accounts.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatINR, formatDate, moneyPaise } from '../../shared/utils/formatters.js';
import { pageHeader, errorState, showToast,statusChip } from '../../shared/components/index.js';
import { field, input, select, btn, link, sectionTitle, accountLabel, detailRows, errorBox } from '../../shared/components/bank-ui.js';

export async function mount(container,{user}) {
  const main=el('div');container.append(pageHeader({title:'Fund transfer',description:'Move money instantly within your own BankCore accounts.'}),main);
  let accounts=[],pending=null,source='',destination='',amount='';
  const key='finguard_pending_transfer_'+user.user_id;
  try{pending=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
  function steps(n){return el('div',{className:'bank-steps',children:['Enter details','Review transfer','Receipt'].map((s,i)=>el('div',{className:i+1===n?'current':i+1<n?'complete':'',children:[el('span',{text:i+1<n?'✓':String(i+1)}),el('strong',{text:s})]}))});}
  async function load(){
    clearNode(main);main.append(el('p',{text:'Loading your accounts…'}));
    try{accounts=await accountsService.getAllAccounts();}
    catch(e){clearNode(main);main.append(errorState({title:'Unable to load accounts',message:e.message,onRetry:load}));return;}
    const eligible=accounts.filter(a=>a.status==='ACTIVE'&&a.is_active);
    if(pending){source=String(pending.source_account_id);destination=String(pending.destination_account_id);amount=pending.amount;review();return;}
    if(eligible.length<2){clearNode(main);main.append(el('section',{className:'card bank-panel',children:[el('h2',{text:'Two active accounts are required'}),el('p',{text:'Ask your bank officer to open or reactivate another account.'}),link('View accounts','/customer/accounts.html',true)]}));return;}
    const preferred=new URLSearchParams(location.search).get('from');
    source=String(eligible.find(a=>String(a.account_id)===preferred)?.account_id||eligible[0].account_id);
    destination=String(eligible.find(a=>String(a.account_id)!==source).account_id);
    edit();
  }
  const get=id=>accounts.find(a=>String(a.account_id)===String(id));
  const label=id=>get(id)?accountLabel(get(id)):'Account #'+id;
  function edit(){
    clearNode(main);
    const eligible=accounts.filter(a=>a.status==='ACTIVE'&&a.is_active);
    const options=eligible.map(a=>[String(a.account_id),accountLabel(a)]);
    const from=select(options),to=select(options),value=input('text',{inputmode:'decimal',placeholder:'0.00',maxlength:16}),error=errorBox(),balance=el('p',{className:'bank-balance-hint'});
    from.value=source;to.value=destination;value.value=amount;
    const hidden=sessionStorage.getItem('finguard_hide_balance')==='true';
    function update(){balance.textContent='Recorded source balance: '+(hidden?'₹ ••••••':formatINR(get(from.value)?.balance));}
    update();from.addEventListener('change',()=>{if(from.value===to.value)to.value=String(eligible.find(a=>String(a.account_id)!==from.value).account_id);update();});
    const reviewBtn=btn('Continue to review',()=>{
      source=from.value;destination=to.value;amount=value.value.trim();
      if(source===destination){error.textContent='Choose different accounts.';return;}
      if(!/^\d{1,13}(\.\d{1,2})?$/.test(amount)||moneyPaise(amount)<=0n){error.textContent='Enter a positive amount, up to two decimal places.';value.focus();return;}
      if(moneyPaise(amount)>moneyPaise(get(source).balance)){error.textContent='Insufficient source balance.';return;}
      review();
    },true);
    const form=el('section',{className:'card bank-panel bank-form',children:[sectionTitle('Own-account transfer'),
      field('Debit from',from),balance,field('Credit to',to),field('Amount (₹)',value,'Enter the exact amount to transfer.'),error,reviewBtn]});
    const side=el('aside',{className:'card bank-panel help-panel',children:[el('h3',{text:'About this transfer'}),detailRows([['Transfer type','Own accounts'],['Currency','INR'],['External payment','Not supported']]),el('p',{text:'Review the amount and destination before confirming. Transfers post only to the BankCore ledger.'})]});
    main.append(steps(1),el('div',{className:'bank-form-layout',children:[form,side]}));
  }
  function review(){
    const payload=pending||{source_account_id:Number(source),destination_account_id:Number(destination),amount,request_id:crypto.randomUUID()};
    clearNode(main);const error=errorBox(),back=btn('Edit details',edit);back.disabled=!!pending;
    const confirm=btn(pending?'Retry transfer':'Confirm transfer',async()=>{
      confirm.disabled=back.disabled=true;pending=payload;sessionStorage.setItem(key,JSON.stringify(payload));
      try{const r=await accountsService.transferOwn(payload);pending=null;sessionStorage.removeItem(key);receipt(r,payload);showToast('Transfer completed','success');}
      catch(e){error.textContent=[400,404,409,422].includes(e.status)?e.message:e.status===503?e.message+' Retry this same request.':'Outcome could not be verified. Retry this same request.';
        if([400,404,409,422].includes(e.status)){pending=null;sessionStorage.removeItem(key);back.disabled=false;}
        confirm.disabled=false;confirm.textContent=pending?'Retry transfer':'Confirm transfer';}
    },true);
    main.append(steps(2),el('section',{className:'card bank-panel bank-record',children:[sectionTitle('Review details'),
      pending?el('p',{className:'bank-info',text:'An earlier posting has an uncertain outcome. Retry with its original request ID.'}):null,
      el('div',{className:'review-amount',text:formatINR(payload.amount)}),
      detailRows([['Debit account',label(payload.source_account_id)],['Credit account',label(payload.destination_account_id)],['Transfer type','Own-account transfer'],['Amount',formatINR(payload.amount)]]),
      error,el('div',{className:'bank-actions',children:[back,confirm]})].filter(Boolean)}));
  }
  function receipt(r,p){
    clearNode(main);main.append(steps(3),el('section',{className:'card bank-panel bank-receipt',children:[el('div',{className:'receipt-check',text:'✓'}),el('h2',{text:'Transfer successful'}),el('div',{className:'review-amount',text:formatINR(r.amount)}),
      detailRows([['Reference',r.reference],['From',label(p.source_account_id)],['To',label(p.destination_account_id)],['Posted',formatDate(r.created_at)],['Status',statusChip(r.status)]]),
      el('div',{className:'bank-actions',children:[link('View statement','/customer/statements.html?account='+p.source_account_id,true),btn('New transfer',()=>{amount='';load();})]})
    ]}));
  }
  await load();
}
