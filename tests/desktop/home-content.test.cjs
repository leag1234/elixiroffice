// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function fixture({embedded=false,language='en',recents=[],personalTemplates,personalResponse,envelopeSizes,labelSizes,capture=false}={}){
 const document={createElement:tag=>new Element(tag),createElementNS:(ns,tag)=>new Element(tag,ns)};
 class Element{
  constructor(tag,ns){this.tagName=tag;this.namespaceURI=ns;this.ownerDocument=document;this.children=[];this.attrs={};this.dataset={};this.className='';this.value='';this.classList={add:name=>{this.className+=' '+name}}}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(key,value){this.attrs[key]=value}
  removeAttribute(key){delete this.attrs[key]}
  focus(){this.focused=true}
  set textContent(value){this.value=String(value);this.children=[]}
  get textContent(){return this.value+this.children.map(node=>node.textContent).join('')}
 }
 const container=new Element('div'),actions=[],strings=language==='fr'?{home:'Accueil',new:'Nouveau',open:'Ouvrir',options:'Options',help:'Aide',about:'À propos',recent:'Récents',browse:'Parcourir',privacy:'Les documents restent sur cet ordinateur'}:{home:'Home',new:'New',open:'Open',options:'Options',help:'Help',about:'About',recent:'Recent',browse:'Browse',privacy:'Documents stay on this computer'};
 const info={embedded,language,recents,personalTemplates,envelopeSizes,labelSizes,capture,strings:{...require('../../desktop/envelope.cjs').strings,...require('../../desktop/labels.cjs').strings,...require('../../desktop/personal-template-strings.cjs'),...strings,blankDoc:'Blank document',blankBook:'Blank workbook',blankSlide:'Blank presentation',name:'Name',modified:'Date modified',noRecent:'No recent documents'},templates:Array.from({length:4},(_,i)=>({id:'public-'+i,title:'Public template '+i,thumb:language+'/public-'+i+'.png'}))};
 const window={EOHomeTheme:{bind(){}}};
 vm.runInNewContext(fs.readFileSync(process.env.EO_HOME_SOURCE||path.join(__dirname,'../../desktop/home.js'),'utf8'),{window,Intl,Date});
 const render=view=>window.EODesktopHome.render(container,info,(...args)=>{actions.push(args);return personalResponse?.(...args);},view);
 const all=(predicate,node=container)=>[...(predicate(node)?[node]:[]),...node.children.flatMap(child=>all(predicate,child))];
 const cls=name=>all(node=>node.className.split(' ').includes(name));
 render('home');return {container,all,cls,actions,strings,render};
}
for(const language of ['en','fr']){
 test(language+' standalone Home has application commands without document commands or another brand row',()=>{
  const f=fixture({language});const rail=f.cls('rail')[0];assert(rail);
  const buttons=f.all(node=>node.tagName==='button',rail);
  assert.deepEqual(buttons.map(node=>node.textContent),['home','new','open','options','help','about'].map(key=>f.strings[key]));
  assert.equal(f.cls('topbar').length,0);
  for(const key of ['options','help','about'])buttons.find(node=>node.textContent===f.strings[key]).onclick();
  assert.deepEqual(f.actions,[['settings'],['help'],['about']]);
 });
}
test('embedded Home/New/Open keep one shared content component with no second rail or application actions',()=>{
 const f=fixture({embedded:true});
 for(const view of ['home','new','open']){
  f.render(view);assert.equal(f.cls('rail').length,0);assert.equal(f.cls('topbar').length,0);
  assert.equal(f.cls('desktop-footer')[0].textContent,f.strings.privacy);
  assert.equal(f.all(node=>node.tagName==='button'&&['Options','Help','About'].includes(node.textContent)).length,0);
  assert.equal(f.cls('tile-blank').length,view==='open'?0:3);assert.equal(f.cls('tile-template').length,view==='open'?0:4);
 }
});
test('Home retains localized previews, all blank families, recent type/folder/date and live actions',()=>{
 const f=fixture({language:'fr',recents:[{id:'public-recent',name:'Public.xlsx',folder:'/public/example',modified:'2026-10-22T10:00:00Z'}]});
 assert.equal(f.cls('thumb-image').length,4);assert(f.all(node=>node.tagName==='img').every(node=>node.src.includes('/templates/fr/')));
 for(const tile of f.cls('tile-blank'))tile.onclick();
 assert.deepEqual(f.actions,[['new','docx'],['new','xlsx'],['new','pptx']]);
 f.cls('tile-template')[0].onclick();f.cls('file-link')[0].onclick();
 assert.deepEqual(f.actions.slice(-2),[['template','public-0'],['recent','public-recent']]);
 assert.equal(f.cls('file-name')[0].textContent,'Public.xlsx');assert.equal(f.cls('file-where')[0].textContent,'/public/example');
 assert.equal(f.cls('c-date')[0].textContent,new Intl.DateTimeFormat('fr',{dateStyle:'medium',timeStyle:'short'}).format(new Date('2026-10-22T10:00:00Z')));
 assert(f.cls('t-cell').length);assert(f.all(node=>node.tagName==='button'&&node.textContent==='Parcourir').length);
 f.all(node=>node.dataset.view==='open')[0].onclick();assert.equal(f.cls('tile-blank').length,0);
 f.all(node=>node.dataset.view==='new')[0].onclick();assert.equal(f.cls('tile-blank').length,3);
});
test("recent list cells hold the date and the remove button, never a stringified element",()=>{
 const f=fixture({recents:[{id:"r1",name:"A.docx",folder:"/x",modified:"2026-10-22T10:00:00Z"}]});
 const row=f.all(node=>node.tagName==="tr"&&node.children.some(c=>c.className.includes("c-date")))[0];
 assert(row);
 assert.deepEqual(row.children.map(c=>c.className.split(" ")[0]),["c-name","c-date","c-remove"]);
 assert(!f.container.textContent.includes("[object"));
 const header=f.all(node=>node.tagName==="tr"&&node.children.some(c=>c.tagName==="th"))[0];
 assert.equal(header.children.length,row.children.length);
 const remove=f.all(node=>node.tagName==="button"&&node.className==="recent-remove")[0];
 remove.onclick();assert.deepEqual(f.actions.at(-1),["recent-remove","r1"]);
});
test('File > New shows distinct Personal previews and keyboard-focusable local actions; Home/Open and capture do not',async()=>{
 const saved={id:'personal-42',name:'Public & <safe>',preview:'One <two> & three'};
 const thumbnail={id:'personal-43',name:'Image',preview:'Fallback',thumbnail:'data:image/png;base64,public-test'};
 const f=fixture({embedded:true,personalTemplates:[saved,thumbnail],personalResponse:(action)=>action==='personal-template-remove'?[saved]:[saved,thumbnail]});
 f.render('home');assert.equal(f.cls('personal-templates').length,0);
 f.render('open');assert.equal(f.cls('personal-templates').length,0);
 f.render('new');assert.equal(f.cls('personal-templates').length,1);
 assert.equal(f.cls('personal-templates-heading')[0].textContent,'PersonalAdd a template');
 assert.equal(f.cls('personal-template-preview')[0].textContent,'One <two> & three');
 const raster=f.all(node=>node.tagName==='img',f.cls('personal-templates')[0])[0];assert.equal(raster.src,thumbnail.thumbnail);
 const cards=f.cls('personal-template-card');assert.equal(cards.length,2);
 cards[0].children[0].onclick();assert.deepEqual(f.actions.at(-1),['personal-template-open',saved.id]);
 assert.equal(cards[1].children[1].attrs['aria-label'],'Remove Image from Personal');
 await cards[1].children[1].onclick();assert.deepEqual(f.actions.at(-1),['personal-template-remove',thumbnail.id]);
 assert.equal(f.cls('personal-template-card').length,1);
 let add=f.cls('personal-templates-heading')[0].children[1];assert.equal(add.focused,true);
 await add.onclick();assert.deepEqual(f.actions.at(-1),['personal-template-import',undefined]);assert.equal(f.cls('personal-template-card').length,2);
 const capture=fixture({embedded:true,personalTemplates:[saved],capture:true});capture.render('new');
 assert.equal(capture.cls('personal-templates').length,0);
});


test('New offers the envelope action in both Home shells, never Open or capture',()=>{
 const envelopeSizes=[{id:'dl',label:'DL',dimensions:'220 × 110 mm'}];
 for(const embedded of [false,true]){
  const f=fixture({embedded,envelopeSizes});
  const find=()=>f.all(node=>node.dataset.action==='envelope');
  f.render('home');assert.equal(find().length,0);
  f.render('open');assert.equal(find().length,0);
  f.render('new');assert.equal(find().length,1);assert.equal(find()[0].textContent,'Envelope');find()[0].onclick();
  assert.deepEqual(f.actions.at(-1),['envelope',envelopeSizes]);
 }
 const captured=fixture({embedded:true,envelopeSizes,capture:true});captured.render('new');
 assert.equal(captured.all(node=>node.dataset.action==='envelope').length,0);
});


test('standalone and editor New expose an independent label-sheet action',()=>{
 const labelSizes=[{id:'letter-30',label:'US Letter · 30',dimensions:'2⅝ × 1 in',maxLines:3,maxChars:32}];
 for(const embedded of [false,true]){
  const f=fixture({embedded,labelSizes});
  const find=()=>f.all(node=>node.dataset.action==='labels');
  f.render('home');assert.equal(find().length,0);
  f.render('open');assert.equal(find().length,0);
  f.render('new');assert.equal(find().length,1);assert.equal(find()[0].textContent,'Labels');find()[0].onclick();
  assert.deepEqual(f.actions.at(-1),['labels',labelSizes]);
 }
 const captured=fixture({embedded:true,labelSizes,capture:true});captured.render('new');
 assert.equal(captured.all(node=>node.dataset.action==='labels').length,0);
});
