import {renderKapukaiEmail,escapeHtml} from './kapukai-email.mjs';
export function renderConfirmation({subject,text,link}){
 const bodyHtml=text.split('\n\n').filter(t=>t!==link).map(t=>'<p style="margin:0 0 16px">'+escapeHtml(t)+'</p>').join('');
 return renderKapukaiEmail({title:subject,preheader:'Review the interests you chose at Kapukai.',bodyHtml,
  cta:{url:link,label:'Review my choices'},signatureName:'Christine Hillier',footer:'Truth as a public utility.'});
}
