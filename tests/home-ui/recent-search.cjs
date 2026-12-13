// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.EO_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.EO_CHROMIUM?{executablePath:process.env.EO_CHROMIUM}:{})});
 const page=await browser.newPage({viewport:{width:768,height:640},colorScheme:'dark'}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/*',route=>route.abort());
  for(const [language,direction,label] of [['es','ltr','Buscar archivos recientes'],['ar','rtl','البحث في الملفات الأخيرة']]){
   await page.setContent('<html data-eo-theme="dark" dir="'+direction+'"><body><section id="home"></section></body></html>');
   for(const file of ['desktop/assets/desktop-home/home.css','desktop/home.css','desktop/style.css'])await page.addStyleTag({content:await fs.readFile(path.join(root,file),'utf8')});
   await page.addScriptTag({path:path.join(root,'desktop/home.js')});
   await page.evaluate(({language})=>{
    window.calls=[];
    window.info={language,templates:[],strings:{home:'Home',new:'New',open:'Open',recent:'Recent',browse:'Browse',clearRecents:'Clear',name:'Name',modified:'Modified',removeRecent:'Remove',noRecent:'No recent files'},recents:[
     {id:'budget',name:'Résumé fiscal.docx',folder:'Finanças'},
     {id:'draft',name:'Résumé réunion.docx',folder:'Bureau'},
     {id:'plan',name:'Plan.xlsx',folder:'المستندات'}]};
    window.render=(view='home')=>EODesktopHome.render(document.getElementById('home'),info,(...args)=>calls.push(args),view);
    render();
   },{language});
   const search=page.getByRole('searchbox',{name:label}),visible=page.locator('tbody tr:visible');
   assert.equal(await search.count(),1);assert.equal(await visible.count(),3);
   await search.fill('resume');assert.equal(await visible.count(),2);
   await search.press('Enter');assert.deepEqual(await page.evaluate(()=>calls),[]);
   await search.fill('resume financas');assert.equal(await visible.count(),1);
   await search.press('Enter');assert.deepEqual(await page.evaluate(()=>calls),[['recent','budget']]);
   await search.fill('nonexistent');assert.equal(await visible.count(),0);assert.equal(await page.getByRole('status').isVisible(),true);
   await page.evaluate(()=>render());assert.equal(await search.inputValue(),'nonexistent');
   assert.equal(await search.evaluate(node=>document.activeElement===node),true);
   await search.press('Escape');assert.equal(await search.inputValue(),'');assert.equal(await visible.count(),3);
   await page.getByRole('button',{name:'Open',exact:true}).click();assert.equal(await search.isVisible(),true);
   await search.fill('المستندات');assert.equal(await visible.count(),1);assert.match(await visible.innerText(),/Plan.xlsx/);
   assert.equal(await search.evaluate(el=>el.getBoundingClientRect().right<=innerWidth&&el.getBoundingClientRect().left>=0),true);
   assert(!await search.evaluate(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'));
   await page.evaluate(()=>{info.capture=true;render();});assert.equal(await search.count(),0);
  }
  assert.deepEqual(errors,[]);console.log('PASS: dark Spanish and Arabic Home/Open recent search with keyboard, rerender and capture checks');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
