// SPDX-License-Identifier: AGPL-3.0-only
(function(factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else window.EOOfficeAlert=factory();
})(function(){
 'use strict';
 const fallback={opFailedGeneric:'Something went wrong with {name}.',opFailedGenericNoName:'Something went wrong.',opShowDetails:'Show details',opHideDetails:'Hide details',opCopyDiagnostics:'Copy diagnostics',opClose:'Close',ok:'OK'};
 function isolate(value){return '⁦'+String(value??'').replace(/[\u202a-\u202e\u2066-\u2069]/g,'')+'⁩';}
 function pick(strings,key){return strings?.[key]||fallback[key];}
 function messageText(message,strings,name){
  const text=String(message??'').trim();
  if(text&&!/^(?:error|erreur)$/i.test(text))return text;
  return name?pick(strings,'opFailedGeneric').replace('{name}',isolate(name)):pick(strings,'opFailedGenericNoName');
 }
 function show(document,options={}){
  const strings=options.strings||{};
  const existing=document.querySelector('.eo-office-alert');
  if(existing){replace(existing,document,options,strings);return existing;}
  const overlay=document.createElement('div'),dialog=document.createElement('div'),title=document.createElement('h2'),message=document.createElement('p'),detailsButton=document.createElement('button'),details=document.createElement('pre'),actions=document.createElement('div'),ok=document.createElement('button');
  overlay.className='eo-office-alert';
  dialog.className='eo-office-alert-dialog';dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','eo-office-alert-title');dialog.setAttribute('aria-describedby','eo-office-alert-message');
  title.id='eo-office-alert-title';title.textContent='ElixirOffice';
  message.id='eo-office-alert-message';message.className='eo-office-alert-message';
  detailsButton.type='button';detailsButton.className='eo-office-alert-details-toggle';detailsButton.setAttribute('aria-expanded','false');
  details.className='eo-office-alert-details';details.hidden=true;
  actions.className='eo-office-alert-actions';
  ok.type='button';ok.className='eo-office-alert-ok';ok.textContent=pick(strings,'ok');
  actions.append(ok);dialog.append(title,message,detailsButton,details,actions);overlay.append(dialog);document.body.append(overlay);
  const previousFocus=document.activeElement;
  let closed=false;
  function close(){
   if(closed)return;closed=true;
   document.removeEventListener('keydown',onKey,true);overlay.remove();
   if(previousFocus&&previousFocus.isConnected)previousFocus.focus();
  }
  function onKey(event){
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
   if(event.key==='Enter'&&(document.activeElement===ok||!dialog.contains(document.activeElement))){event.preventDefault();event.stopPropagation();close();return;}
   if(event.key==='Tab'){
    const focusable=dialog.querySelectorAll('button:not([disabled]),[href]');
    if(!focusable.length)return;
    const first=focusable[0],last=focusable[focusable.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
   }
  }
  document.addEventListener('keydown',onKey,true);
  ok.addEventListener('click',close);
  overlay.addEventListener('mousedown',event=>{if(event.target===overlay)event.preventDefault();});
  replace(dialog,document,options,strings);
  ok.focus();
  return dialog;
 }
 function replace(dialog,document,options,strings){
  const message=dialog.querySelector('.eo-office-alert-message'),toggle=dialog.querySelector('.eo-office-alert-details-toggle'),details=dialog.querySelector('.eo-office-alert-details'),actions=dialog.querySelector('.eo-office-alert-actions');
  message.textContent=messageText(options.message,strings,options.name);
  const reason=String(options.detail??options.error?.message??options.error??'').trim();
  const code=options.error?.code?String(options.error.code):'';
  const detailText=[reason,code].filter(Boolean).join('\n');
  details.textContent=detailText;
  const hasDetails=!!detailText;
  toggle.hidden=!hasDetails;details.hidden=!hasDetails||details.hidden&&!toggle.dataset.open;
  toggle.dataset.open='false';toggle.setAttribute('aria-expanded','false');toggle.textContent=pick(strings,'opShowDetails');
  if(!hasDetails)details.hidden=true;
  toggle.onclick=()=>{
   const open=details.hidden;details.hidden=!open;toggle.dataset.open=String(open);toggle.setAttribute('aria-expanded',String(open));toggle.textContent=pick(strings,open?'opHideDetails':'opShowDetails');
  };
  for(const node of actions.querySelectorAll('.eo-office-alert-copy'))node.remove();
  if(options.diagnostics){
   const copy=document.createElement('button');copy.type='button';copy.className='eo-office-alert-copy';copy.textContent=pick(strings,'opCopyDiagnostics');
   copy.addEventListener('click',()=>{try{options.diagnostics()}catch{}});
   actions.prepend(copy);
  }
 }
 return {show,fallback,messageText};
});
