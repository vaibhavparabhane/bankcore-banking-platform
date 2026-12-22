/** Small, reusable banking workspace elements, built with vanilla DOM. */
import { el } from '../utils/dom.js';

const glyphs = {
  account:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  transfer:'<path d="M3 7h18l-4-4m4 4-4 4M21 17H3l4-4m-4 4 4 4"/>',
  statement:'<path d="M7 3h10l3 3v15H4V3h3zm1 6h8m-8 4h8m-8 4h5"/>',
  support:'<path d="M3 12a9 9 0 1 1 18 0v6h-4v-6h4M3 12h4v6H3zM17 18v3h-5"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  cash:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 12h1m12 0h1"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM8 12l3 3 5-6"/>',
  down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  up:'<path d="M12 20V4m-6 6 6-6 6 6"/>',
  eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export function bankIcon(name) {
  return el('span',{className:'bank-icon',attrs:{'aria-hidden':'true'},html:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]||glyphs.account}</svg>`});
}
export const btn = (text, action, primary=false) => el('button',{className:'btn '+(primary?'btn-primary':'btn-secondary'),text,attrs:{type:'button'},on:{click:action}});
export const link = (text,href,primary=false) => el('a',{className:'btn '+(primary?'btn-primary':'btn-secondary'),text,attrs:{href}});
export function field(label, control, hint='') {
  if (!control.id) control.id='field-'+Math.random().toString(36).slice(2);
  return el('div',{className:'bank-field',children:[
    el('label',{text:label,attrs:{for:control.id}}), control,
    hint?el('small',{text:hint}):null
  ].filter(Boolean)});
}
export const input = (type='text', attrs={}) => el('input',{className:'form-input',attrs:{type,...attrs}});
export const select = (options, attrs={}) => el('select',{className:'form-input',attrs,children:options.map(([v,t])=>el('option',{text:t,attrs:{value:v}}))});
export const textarea = (attrs={}) => el('textarea',{className:'form-input',attrs:{rows:4,...attrs}});
export const errorBox = () => el('p',{className:'bank-error',attrs:{role:'alert'}});
export const blank = (heading, description) => el('div',{className:'bank-empty',children:[el('h3',{text:heading}),el('p',{text:description})]});
export function sectionTitle(title,action=null,desc='') {
  return el('div',{className:'bank-section-title',children:[
    el('div',{children:[el('h2',{text:title}),desc?el('p',{text:desc}):null].filter(Boolean)}),action
  ].filter(Boolean)});
}
export function actionTile(title, subtitle, href, icon) {
  return el('a',{className:'bank-action-tile',attrs:{href},children:[bankIcon(icon),el('div',{children:[el('strong',{text:title}),el('p',{text:subtitle})]}),el('span',{className:'tile-arrow',text:'›',attrs:{'aria-hidden':'true'}})]});
}
export function detailRows(rows) {
  return el('dl',{className:'bank-details',children:rows.flatMap(([k,v])=>[el('dt',{text:k}),el('dd',{children:[v instanceof Node?v:String(v??'—')]})])});
}
export function simpleTable(headers, rows) {
  return el('div',{className:'bank-table-wrap',children:[el('table',{className:'bank-table',children:[
    el('thead',{children:[el('tr',{children:headers.map(h=>el('th',{text:h,attrs:{scope:'col'}}))})]}),
    el('tbody',{children:rows.map(row=>el('tr',{children:row.map(value=>el('td',{children:[value instanceof Node?value:String(value??'—')]}))}))})
  ]})]});
}
export function pager(offset, count, hasMore, limit, load) {
  const prev=btn('Previous',()=>load(Math.max(0,offset-limit)));prev.disabled=offset===0;
  const next=btn('Next',()=>load(offset+limit));next.disabled=!hasMore;
  return el('div',{className:'bank-pager',children:[el('span',{text:count?`Showing ${offset+1}–${offset+count}`:'No records'}),el('div',{className:'bank-actions',children:[prev,next]})]});
}
export function downloadCsv(filename, rows) {
  const cell=value=>{
    let text=String(value??'');
    if (/^\s*[=+@-]/.test(text)&&!/^[-+]?\d+(\.\d+)?$/.test(text)) text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
  const a=el('a',{attrs:{href:url,download:filename}});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export const accountLabel = a=>`${a.nickname||a.account_type||a.type} · ${a.account_number||a.masked_number}${a.customer_name?' · '+a.customer_name:''}`;
