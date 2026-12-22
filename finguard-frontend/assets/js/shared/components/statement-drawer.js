/** Real, account-scoped ledger records returned by the authenticated API. */
import { el, clearNode } from '../utils/dom.js';
import { createDrawer } from './drawer.js';
import { statusChip } from './chips.js';
import { formatINR, formatDate, moneyPaise } from '../utils/formatters.js';
import { accountsService } from '../../services/accounts.js';
import { showToast } from './toast.js';

const PAGE_SIZE = 25;
export function openStatementDrawer(account) {
  const number = account.account_number || account.masked_number || '—';
  const content = el('div', {className:'statement-content'});
  const overview = el('div', {className:'statement-summary-box', children:[
    el('div', {className:'statement-heading',children:[el('strong',{text:account.nickname || account.account_type || account.type || 'Account'}),statusChip(account.status)]}),
    el('p',{text:'Account ' + number}),
    el('div',{className:'statement-balance-hero',text:formatINR(account.balance)}),
    el('p',{text:'Recorded account balance (INR)'})
  ]});
  const results = el('div', {attrs:{'aria-live':'polite'}});
  const tools = el('div',{className:'statement-toolbar'});
  let offset = 0, entries = [], hasMore = false;
  const prev = el('button',{className:'btn btn-secondary btn-sm',text:'Previous',attrs:{type:'button'},on:{click:()=>{offset=Math.max(0,offset-PAGE_SIZE);load();}}});
  const next = el('button',{className:'btn btn-secondary btn-sm',text:'Next',attrs:{type:'button'},on:{click:()=>{offset+=PAGE_SIZE;load();}}});
  const exportBtn = el('button',{className:'btn btn-primary btn-sm',text:'Download displayed CSV',attrs:{type:'button'},on:{click:()=>download(entries,number)}});
  const pageText = el('span',{className:'last-updated-text'});
  tools.append(prev,pageText,next,exportBtn);
  const header = el('div',{className:'statement-section-heading',children:[
    el('h3',{text:'Posted transactions'}),
    el('p',{text:'Credits, debits and running balances recorded in the bank ledger.'})
  ]});
  content.append(overview,header,results,tools);
  const drawer = createDrawer({title:'Account statement',subtitle:number,content});
  drawer.el.classList.add('statement-drawer');
  async function load() {
    clearNode(results);
    results.append(el('p',{text:'Loading statement…'}));
    prev.disabled=next.disabled=exportBtn.disabled=true;
    pageText.textContent='';
    try {
      const page = await accountsService.getStatement(account.account_id,PAGE_SIZE,offset);
      entries=page.entries; hasMore=page.has_more;
      clearNode(results);
      if (!entries.length) results.append(el('div',{className:'statement-empty',text:'No posted transactions for this account.'}));
      else {
        const labels=['Date / reference','Transaction','Amount','Balance after'];
        const table=el('table',{className:'statement-table'});
        table.append(el('thead',{children:[el('tr',{children:labels.map(text=>el('th',{text,attrs:{scope:'col'}}))})]}));
        table.append(el('tbody',{children:entries.map(tx=>el('tr',{children:[
          el('td',{children:[el('strong',{text:formatDate(tx.created_at)}),el('div',{className:'statement-ref',text:tx.reference})]}),
          el('td',{children:[el('strong',{text:tx.txn_type}),el('div',{className:'statement-ref',text:tx.description || '—'})]}),
          el('td',{className:moneyPaise(tx.delta)>0n?'tx-amount-in':'tx-amount-out',text:(moneyPaise(tx.delta)>0n?'+':'')+formatINR(tx.delta)}),
          el('td',{text:formatINR(tx.balance_after)})
        ]}))}));
        results.append(el('div',{className:'statement-table-wrapper',children:[table]}));
      }
      pageText.textContent=entries.length ? `${offset+1}–${offset+entries.length}` : '0 records';
      prev.disabled=offset===0; next.disabled=!hasMore; exportBtn.disabled=!entries.length;
    } catch(err) {
      clearNode(results);
      results.append(el('p',{className:'field-error',text:err.message || 'Unable to load transactions.'}),
        el('button',{className:'btn btn-secondary btn-sm',text:'Retry',on:{click:load}}));
      prev.disabled=offset===0;
    }
  }
  // Opening a statement is an explicit action; if balances were hidden, require reveal.
  if (String(account.balance).includes('•')) {
    tools.hidden=true;
    results.append(el('button',{className:'btn btn-secondary',text:'Reveal transaction amounts',on:{click:()=>{tools.hidden=false;load();}}}));
  } else load();
}

function csvCell(value) {
  let text=String(value ?? '');
  // Prevent spreadsheet formulas in user-controlled descriptions and references.
  if (/^[\s]*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
function download(entries,number) {
  const rows=[['Account', 'Date', 'Reference', 'Type', 'Description', 'Amount (INR)', 'Balance after (INR)'],
    ...entries.map(t=>[number,t.created_at,t.reference,t.txn_type,t.description,t.delta,t.balance_after])];
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=el('a',{attrs:{href:url,download:'BankCore_Statement_'+number.slice(-4)+'.csv'}});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  showToast('Displayed transaction records downloaded.','success');
}
