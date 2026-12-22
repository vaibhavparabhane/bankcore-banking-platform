import {el,clearNode} from '../../shared/utils/dom.js';
import {formatINR,formatDate, moneyPaise } from '../../shared/utils/formatters.js';
import {accountsService} from '../../services/accounts.js';
import {bankingService} from '../../services/banking.js';
import {pageHeader,statusChip,showToast} from '../../shared/components/index.js';
import {field,input,select,btn,link,sectionTitle,blank,accountLabel,detailRows,errorBox} from '../../shared/components/bank-ui.js';

export async function mount(container,{user}){
  const main=el('div');
  container.append(pageHeader({title:'Cash counter',description:'Record a verified cash deposit or withdrawal.'}),main);
  const pendingKey='finguard_cash_pending_'+user.user_id;
  let account=null, pending=null;
  try{pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null');}catch{}
  let preselect=pending?.account_id||new URLSearchParams(location.search).get('account');
  let kind='DEPOSIT',value='',narration='';
  if(pending){kind=pending.txn_type;value=pending.amount;narration=pending.description;}
  function progress(step){
    return el('div',{className:'bank-steps',children:['Enter details','Review','Receipt'].map((t,i)=>el('div',{className:i+1===step?'current':i+1<step?'complete':'',children:[el('span',{text:i+1<step?'✓':String(i+1)}),el('strong',{text:t})]}))});
  }
  function edit(){
    clearNode(main);
    const query=input('search',{placeholder:'Account number, name or customer ID',maxlength:100}),find=btn('Find',search,true),accountSelect=select([['','Search for an account']]),
      type=select([['DEPOSIT','Cash deposit'],['WITHDRAWAL','Cash withdrawal']]),amount=input('text',{inputmode:'decimal',placeholder:'0.00',maxlength:16}),desc=input('text',{maxlength:200,placeholder:'Cash voucher / reason'}),error=errorBox(),info=el('div');
    type.value=kind;amount.value=value;desc.value=narration;
    const submit=btn(pending?'Review pending posting':'Review cash posting',()=>{
      kind=type.value;value=amount.value.trim();narration=desc.value.trim();
      if(!account){error.textContent='Select an account.';return;}
      if(!pending&&(account.status!=='ACTIVE'||!account.is_active)){error.textContent='Only active accounts can be used.';return;}
      if(!/^\d{1,13}(\.\d{1,2})?$/.test(value)||moneyPaise(value)<=0n){error.textContent='Enter a positive amount with at most two decimal places.';return;}
      if(narration.length<3){error.textContent='Enter a voucher reference or reason.';return;}
      review();
    },true);
    const panel=el('section',{className:'card bank-panel bank-form',children:[sectionTitle('Cash transaction'),el('div',{className:'bank-search-row',children:[field('Find account',query),find]}),field('Account',accountSelect),info,field('Transaction type',type),field('Amount (INR)',amount),field('Narration / voucher reference',desc),error,submit]});
    const layout=el('div',{className:'bank-form-layout',children:[panel,el('aside',{className:'card bank-panel help-panel',children:[el('h3',{text:'Counter checklist'}),el('ul',{children:[el('li',{text:'Verify the customer’s identity and account number.'}),el('li',{text:'Confirm cash is received before a deposit.'}),el('li',{text:'Confirm funds before paying a withdrawal.'}),el('li',{text:'Keep the posted reference with the voucher.'})]}),el('p',{text:'Cash entries are recorded in the internal ledger; external cash settlement is not connected.'})]})]});
    main.append(progress(1),layout);
    let accounts=[];
    function populate(data){
      accounts=data;clearNode(accountSelect);
      accountSelect.append(el('option',{text:'Select account',attrs:{value:''}}));
      data.forEach(a=>accountSelect.append(el('option',{text:accountLabel(a),attrs:{value:String(a.account_id)}})));
      if(data.length){accountSelect.value=String(data[0].account_id);choose();}
      else {account=null;clearNode(info);error.textContent='No matching accounts.';}
    }
    function choose(){account=accounts.find(a=>String(a.account_id)===accountSelect.value)||null;clearNode(info);if(account)info.append(el('div',{className:'bank-info',children:[detailRows([['Customer',account.customer_name||'—'],['Account',account.account_number],['Status',statusChip(account.status)],['Recorded balance',formatINR(account.balance)]])]}));}
    accountSelect.addEventListener('change',choose);query.addEventListener('keydown',e=>{if(e.key==='Enter')search()});
    async function search(){
      if(pending)return;
      if(!query.value.trim()){error.textContent='Enter a search value.';return;}
      find.disabled=true;error.textContent='';
      try{populate(await accountsService.getAccounts({search:query.value.trim(),limit:100}));}
      catch(e){error.textContent=e.message;}finally{find.disabled=false;}
    }
    if(preselect&&/^\d+$/.test(String(preselect))){
      accountsService.getAccount(preselect).then(a=>populate([a])).catch(e=>{error.textContent=e.message;});
      preselect=null;
    }else if(account)populate([account]);
    if(pending){query.disabled=find.disabled=accountSelect.disabled=type.disabled=amount.disabled=desc.disabled=true;error.textContent='A prior posting has an uncertain outcome. Retry the same request.';}
  }
  function review(){
    const payload=pending||{account_id:account.account_id,txn_type:kind,amount:value,description:narration,request_id:crypto.randomUUID()};
    clearNode(main);const error=errorBox();
    const confirm=btn('Confirm posting',async()=>{
      confirm.disabled=back.disabled=true;
      pending=payload;sessionStorage.setItem(pendingKey,JSON.stringify(payload));
      try{
        const receipt=await bankingService.cash(payload);pending=null;sessionStorage.removeItem(pendingKey);renderReceipt(receipt);showToast('Cash posting completed','success');
      }catch(e){error.textContent=e.status&&e.status<500?e.message:e.status===503?e.message+' Retry this same request.':'Posting outcome is uncertain. Retry with the same request ID.';
        if([400,404,409,422].includes(e.status)){pending=null;sessionStorage.removeItem(pendingKey);back.disabled=false;}
        confirm.disabled=false;confirm.textContent=pending?'Retry posting':'Confirm posting';}
    },true);
    const back=btn('Edit details',edit);back.disabled=!!pending;
    main.append(progress(2),el('section',{className:'card bank-panel bank-record',children:[sectionTitle('Review cash posting'),el('div',{className:'review-amount',text:formatINR(payload.amount)}),detailRows([['Transaction',payload.txn_type==='DEPOSIT'?'Cash deposit':'Cash withdrawal'],['Customer',account.customer_name||'—'],['Account',account.account_number],['Narration',payload.description]]),error,el('div',{className:'bank-actions',children:[back,confirm]})]}));
  }
  function renderReceipt(r){
    clearNode(main);main.append(progress(3),el('section',{className:'card bank-panel bank-receipt',children:[el('div',{className:'receipt-check',text:'✓'}),el('h2',{text:'Cash posting completed'}),el('div',{className:'review-amount',text:formatINR(r.amount)}),detailRows([['Reference',r.reference],['Posted at',formatDate(r.created_at)],['Status',statusChip(r.status)]]),el('div',{className:'bank-actions',children:[link('View statement','/officer/statements.html?account='+account.account_id,true),btn('New posting',()=>{account=null;kind='DEPOSIT';value=narration='';edit()})]})]}));
  }
  edit();
}
