const $=id=>document.getElementById(id);
let dir=null,data=null,pending=new Map(),current=null,dirty=false,busy=false,foregroundBusy=false,actionWaiting=false,previewURL=null,previewGeneration=0,remembered=null,sync=null,syncTimer=null,boundTab=null,editGeneration=0;
const tell=text=>$('status').textContent=text;
// captureVisibleTab insists on the literal <all_urls> pattern: https://*/* plus http://*/*
// covers the same pages but Chrome refuses it with "Either the '<all_urls>' or 'activeTab'
// permission is required".
const SHOT_ORIGINS=['<all_urls>'];
let shotProblem='',shotAllowed=false,shotAsked=false;

function setDirty(){editGeneration++;dirty=true;tell('Saving shortly…');clearTimeout(syncTimer);syncTimer=setTimeout(tick,900);}
// The entry added most recently: highest "added" time; entries saved before this existed count as older, newest = lowest in the list.
function newestRow(){let best=null;for(const r of data?.rows||[]){if(r.kind==='section')continue;if(!best||(r.added||0)>=(best.added||0))best=r;}return best;}
function currentRow(){return data?.rows.find(r=>r.id===current&&r.kind!=='section');}
// Every screenshot of the current entry is shown in order. Click one to enlarge; ↑ ↓ reorder, ✕ removes just that one.
let previewURLs=[];
function closeImage(){previewGeneration++;for(const u of previewURLs)URL.revokeObjectURL(u);previewURLs=[];previewURL=null;$('preview').replaceChildren();$('preview').hidden=true;}
async function openImage(){
 const row=currentRow(),paths=Library.shots(row).filter(path=>path!==row.pageShot);if(!paths.length){$('preview').replaceChildren();$('preview').hidden=true;return;}
 const generation=++previewGeneration,folder=dir,key=paths.join('|');
 try{
  const blobs=await Promise.all(paths.map(path=>Library.image(folder,path,pending).catch(error=>error)));
  if(generation!==previewGeneration||currentRow()?.id!==row.id||Library.shots(currentRow()).filter(path=>path!==currentRow().pageShot).join('|')!==key||dir!==folder)return;
  for(const u of previewURLs)URL.revokeObjectURL(u);previewURLs=[];
  const urls=[],figures=paths.map((path,i)=>{
   const figure=document.createElement('figure');figure.className='shot';const blob=blobs[i];
   if(blob instanceof Error){const note=document.createElement('p');note.className='small';note.textContent='Screenshot '+(i+1)+' could not be loaded: '+blob.message;figure.append(note);}
   else{const url=URL.createObjectURL(blob);previewURLs.push(url);urls.push(url);const img=document.createElement('img');img.src=url;img.alt='Screenshot '+(i+1)+' for '+row.keyword;img.title='Click to enlarge';
    img.onclick=()=>Library.enlarge(urls,urls.indexOf(url),'Screenshot for '+row.keyword);
    img.onerror=()=>{if(generation===previewGeneration)tell('Screenshot '+(i+1)+' could not be displayed. Try removing and re-adding it.');};figure.append(img);}
   const bar=document.createElement('figcaption');bar.className='shot-bar';const count=document.createElement('span');count.textContent=(i+1)+' of '+paths.length;bar.append(count);
   for(const [text,title,act] of [['Top','Move to the front and use it as this entry\u2019s thumbnail',()=>topShot(i)],['↑','Move earlier',()=>moveShot(i,-1)],['↓','Move later',()=>moveShot(i,1)],['✕','Remove this screenshot',()=>removeShot(i)]]){
    if((text==='Top'&&i===0)||(text==='↑'&&i===0)||(text==='↓'&&i===paths.length-1))continue;
    const b=document.createElement('button');b.type='button';b.className='shot-btn';b.textContent=text;b.title=title;b.setAttribute('aria-label',title+' ('+(i+1)+')');b.onclick=act;bar.append(b);}
   const mover=globalThis.shotMover(path,'main');if(mover)bar.append(mover);
   figure.append(bar);return figure;});
  $('preview').replaceChildren(...figures);$('preview').hidden=false;
 }catch(error){if(generation===previewGeneration)tell('Screenshots could not be loaded: '+error.message);}
}
// Top: put this screenshot first and show it as the entry's thumbnail in Captured entries.
function topShot(i){
 const row=currentRow();if(!row||i<1)return;
 globalThis.Undo?.mark('screenshot order');
 const shown=Library.shots(row).filter(path=>path!==row.pageShot),target=shown[i];
 const list=Library.shots(row),[moved]=list.splice(list.indexOf(target),1);
 list.unshift(moved);Library.setShots(row,list);
 row.pageShot=moved;
 draw();setDirty();tell('Screenshot moved to the top; it is this entry\u2019s thumbnail now.');
}
function moveShot(i,step){const row=currentRow();if(!row)return;const shown=Library.shots(row).filter(path=>path!==row.pageShot);const list=Library.shots(row);const from=list.indexOf(shown[i]),to=list.indexOf(shown[i+step]);if(from<0||to<0)return;[list[from],list[to]]=[list[to],list[from]];Library.setShots(row,list);draw();setDirty();}
function removeShot(i){const row=currentRow();if(!row)return;globalThis.Undo?.mark('screenshot removal');const shown=Library.shots(row).filter(path=>path!==row.pageShot),target=shown[i];const list=Library.shots(row),[gone]=list.splice(list.indexOf(target),1);pending.delete(gone);if(row.pageShot===gone)delete row.pageShot;Library.setShots(row,list);draw();setDirty();tell('Screenshot removed.');}
// Make an entry the current one: the editor above fills with it, and the panel scrolls there.
function scrollToCitation(){
 window.scrollTo({top:0,behavior:'smooth'});
 const editor=$('editor');
 editor.classList.add('flash');setTimeout(()=>editor.classList.remove('flash'),700);
}
globalThis.selectEntry=function(id){
 const row=data?.rows.find(r=>r.id===id&&r.kind!=='section');if(!row)return;
 commit();
 current=row.id;
 closeImage();
 draw();
 scrollToCitation();
 tell('Editing '+(row.keyword||'this entry')+'.');
};
const sameSentence=(a,b)=>String(a||'').replace(/\s+/g,' ').trim().toLowerCase()===String(b||'').replace(/\s+/g,' ').trim().toLowerCase();
// The screenshot taken by Capture weblink, shown with the weblink it came from.
let pageShotURL='';
async function drawPageShot(){
 const box=$('page-shot');if(!box)return;
 const row=currentRow(),path=row?.pageShot;
 if(pageShotURL){URL.revokeObjectURL(pageShotURL);pageShotURL='';}
 box.replaceChildren();box.hidden=!path;
 if(!path)return;
 const figure=document.createElement('figure');figure.className='shot';
 const bar=document.createElement('figcaption');bar.className='shot-bar';
 const label=document.createElement('span');label.textContent='Screenshot of this page';bar.append(label);
 const drop=document.createElement('button');drop.type='button';drop.className='shot-btn';drop.textContent='✕';
 drop.title='Remove this page screenshot';
 drop.onclick=()=>{
  globalThis.Undo?.mark('screenshot removal');
  Library.setShots(row,Library.shots(row).filter(p=>p!==path));pending.delete(path);delete row.pageShot;
  draw();setDirty();tell('Page screenshot removed.');
 };
 const mover=globalThis.shotMover(path,'main');
 if(mover){mover.title='Move this screenshot under a sentence instead';bar.append(mover);}
 bar.append(drop);
 try{
  const blob=await Library.image(dir,path,pending);
  if(currentRow()?.pageShot!==path)return;
  pageShotURL=URL.createObjectURL(blob);
  const img=document.createElement('img');img.src=pageShotURL;img.alt='Screenshot of '+(row.link||'the captured page');
  img.title='Click to enlarge';img.onclick=()=>Library.enlarge([pageShotURL],0,'Captured page');
  figure.append(img);
 }catch(error){
  const note=document.createElement('p');note.className='small';note.textContent='Page screenshot could not be loaded: '+error.message;figure.append(note);
 }
 figure.append(bar);box.append(figure);
}
// Add mention: take the next place this citation key appears in the open Overleaf file —
// the first occurrence whose sentence is not already Mention 1 or one of the later mentions.
globalThis.addNextMention=async function(){
 const row=currentRow();if(!row)return;
 const number=Library.mentions(row).length+2;
 let sentence='',where='';
 try{
  needKey(row);
  tell('Looking for the next use of '+row.keyword+'…');
  const found=(await editor('findInstances',row.keyword)).matches||[];
  const used=[row.sentence,...Library.mentions(row).map(m=>m.sentence)];
  const match=found.find(m=>m.sentence&&!used.some(text=>sameSentence(text,m.sentence)));
  if(match){sentence=match.sentence;where=' from line '+match.line+'.';}
  else where=found.length?': every use of '+row.keyword+' in the open file is already here, so it is empty.'
                         :': '+row.keyword+' is not in the open file, so it is empty.';
 }catch(error){where=': '+error.message;}
 globalThis.Undo?.mark('mention');
 row.mentions=[...Library.mentions(row),Library.newMention(sentence)];
 draw();setDirty();
 tell('Mention '+number+' added'+where);
};
// The whole library is replaced by each save/reload, so a mention object held by the UI goes
// stale within seconds. Everything that edits a mention looks it up again by id first.
globalThis.mentionTarget=function(id){
 const row=currentRow();if(!row)return null;
 if(!id||id==='main')return row;
 return Library.mentions(row).find(m=>m.id===id)||null;
};
// Paste a screenshot into one mention (or the entry). Reading the clipboard can be refused
// — the panel may not have focus, or Chrome may not grant clipboardRead — so the keyboard
// paste below is always available as well.
globalThis.pasteScreenshotInto=async function(target,options={}){
 try{
  const allowed=await chrome.permissions.request({permissions:['clipboardRead']}).catch(()=>false);
  if(!allowed)throw Error('Chrome did not allow reading the clipboard — press ⌘V / Ctrl+V now instead.');
  let items=[];
  try{items=await navigator.clipboard.read();}
  catch{throw Error('Chrome would not read the clipboard just now — press ⌘V / Ctrl+V instead.');}
  for(const item of items){
   const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
   if(type){globalThis.Undo?.mark('screenshot');await attach(await item.getType(type),target);return true;}
  }
  throw Error('No screenshot in the clipboard. Take one, then press ⌘V / Ctrl+V here.');
 }catch(error){if(!options.quiet)tell(error.message);return false;}
};
// Refresh the sentence of one mention. It works on that mention alone: the citation key is
// looked up in the open Overleaf file and the occurrence that matches this mention's own text
// is used (so edits in the document flow into the right card). A mention with no sentence yet
// takes the first occurrence that no other mention already holds.
globalThis.refreshMentionSentence=async function(mentionId,index){
 const row=currentRow();if(!row)return;
 const mention=globalThis.mentionTarget(mentionId);if(!mention){tell('That mention is no longer in the library.');return;}
 try{
  needKey(row);
  tell('Looking for '+row.keyword+' in the open file…');
  const found=(await editor('findInstances',row.keyword)).matches||[];
  if(!found.length)throw Error(row.keyword+' is not in the open source file.');
  const key=text=>String(text||'').replace(/\s+/g,' ').trim().toLowerCase();
  const mine=key(mention.sentence);
  const others=[row.sentence,...Library.mentions(row).filter(m=>m.id!==mention.id).map(m=>m.sentence)].map(key);
  const free=found.filter(m=>!others.includes(key(m.sentence)));
  // the same sentence, then one that starts the same way (it was edited), then the first spare
  const match=free.find(m=>key(m.sentence)===mine)
   ||(mine?free.find(m=>key(m.sentence).startsWith(mine.slice(0,40))||mine.startsWith(key(m.sentence).slice(0,40))):null)
   ||free[0];
  if(!match)throw Error('Every use of '+row.keyword+' in the open file is already in another mention.');
  if(key(match.sentence)===mine){tell('Mention '+(index+2)+' already matches line '+match.line+'.');return;}
  globalThis.Undo?.mark('typing');
  mention.sentence=match.sentence;
  draw();setDirty();
  tell('Mention '+(index+2)+' refreshed from line '+match.line+'.');
 }catch(error){tell(error.message);}
};
// Screenshots can be moved between the entry's own sentence and any mention of the paper.
function shotTargets(row){
 return [{id:'main',label:'Sentence',item:row},
  ...Library.mentions(row).map((m,i)=>({id:m.id,label:'Mention '+(i+2),item:m}))];
}
globalThis.moveShotTo=function(path,fromId,toId){
 const row=currentRow();if(!row)return;
 const from=globalThis.mentionTarget(fromId);if(!from)return;
 const to=shotTargets(row).find(t=>t.id===toId);if(!to||to.item===from)return;
 globalThis.Undo?.mark('screenshot move');
 Library.setShots(from,Library.shots(from).filter(p=>p!==path));
 Library.setShots(to.item,[...Library.shots(to.item),path]);
 if(row.pageShot===path&&to.item!==row)delete row.pageShot;   // a page shot belongs to the weblink
 draw();setDirty();tell('Screenshot moved to '+to.label.toLowerCase()+'.');
};
// A small "Move to…" picker for one screenshot; nothing is shown when there is nowhere to move it.
globalThis.shotMover=function(path,fromId){
 const row=currentRow();if(!row)return null;
 const from=globalThis.mentionTarget(fromId);
 const targets=shotTargets(row).filter(t=>t.item!==from);
 if(!targets.length)return null;
 const select=document.createElement('select');select.className='shot-move';
 select.title='Move this screenshot to another sentence';
 select.append(new Option('Move to…',''));
 for(const t of targets)select.append(new Option(t.label,t.id));
 select.onchange=()=>{const to=select.value;select.value='';if(to)globalThis.moveShotTo(path,fromId,to);};
 select.onclick=e=>e.stopPropagation();
 return select;
};
function commit(){const row=currentRow();if(row){row.sentence=$('sentence').value;row.link=$('link').value.trim();if($('notes').dataset.id===row.id&&$('notes').value!==(row.notes||''))row.notes=$('notes').value;}}
function draw(){
 closeImage();$('results').replaceChildren();$('entry').replaceChildren();
 let group=null;
 for(const row of data?.rows||[]){
  if(row.kind==='section'){
   group=document.createElement('optgroup');group.label=row.title?.trim()||'Untitled section';group.dataset.id=row.id;$('entry').append(group);continue;
  }
  if(!group){group=document.createElement('optgroup');group.label='Unsectioned';$('entry').append(group);}
  const option=document.createElement('option');option.value=row.id;option.textContent=entryName(row);group.append(option);
 }
 if(!currentRow())current=newestRow()?.id||null;
 $('entry').value=current||'';const row=currentRow();$('editor').hidden=!row;
 if(row){$('keyword').textContent=row.keyword;$('keyword').hidden=!row.keyword;$('key-form').hidden=!!row.keyword;if(document.activeElement!==$('key-input'))$('key-input').value='';$('sentence').value=row.sentence;sentenceNote(row);$('link').value=row.link;if(document.activeElement!==$('notes')||$('notes').dataset.id!==row.id)$('notes').value=row.notes||'';$('notes').dataset.id=row.id;$('remove').disabled=!row.screenshot;}
 $('paste').textContent=Library.shots(row).filter(path=>path!==row?.pageShot).length?'Paste another screenshot':'Paste screenshot';
 if(Library.shots(row).filter(path=>path!==row.pageShot).length)void openImage();else closeImage();
 drawHeading();
 $('location').textContent=dir?dir.name+' · '+(data?.name||'New library')+' · '+(data?.rows.length||0)+' rows':'Choose a library folder.';
 globalThis.DataPoints?.draw();globalThis.Feed?.draw();globalThis.Undo?.refresh();globalThis.PaperPDF?.refreshDrop();globalThis.Mentions?.draw();void drawPageShot();
}
async function active(ignoreLibrary=false){
 const [activeTab]=await chrome.tabs.query({active:true,currentWindow:true});
 const activeProject=activeTab?.url?.match(/^https:\/\/(?:www\.)?overleaf\.com\/project\/([a-f\d]+)/i)?.[1];
 let tab=activeTab,project=activeProject;
 if(data&&!ignoreLibrary&&activeProject!==data.project){
  const tabs=await chrome.tabs.query({url:['https://www.overleaf.com/project/*','https://overleaf.com/project/*']});
  const matches=tabs.filter(t=>t.url?.match(/\/project\/([a-f\d]+)/i)?.[1]===data.project);
  tab=matches.find(t=>t.id===boundTab)||(matches.length===1?matches[0]:null);project=data.project;
  if(!tab)throw Error('Open this library’s Overleaf project in a single tab, then try again.');
 }
 if(!project)throw Error('Open your Overleaf project tab first.');boundTab=tab.id;
 return {tab,project,name:(tab.title||'Overleaf').replace(/\s*[-–—|]\s*Overleaf.*$/i,'')};
}
async function editor(type,keyword){const info=await active();if(data&&data.project!==info.project)throw Error('This library belongs to another Overleaf project. Choose its folder first.');try{const result=await chrome.tabs.sendMessage(info.tab.id,{type,keyword});if(!result?.ok)throw Error(result?.error||'Could not read selection.');return result;}catch(e){if(/Receiving end|establish connection/.test(e.message))throw Error('Reload the Overleaf tab after updating the extension.');throw e;}}
function run(fn,waitForSync=false){return async()=>{
 if(foregroundBusy||actionWaiting){tell('An action is already in progress. Please wait.');return;}
 if(busy){
  if(!waitForSync){tell('Saving in progress. Please try again in a moment.');return;}
  actionWaiting=true;tell('Finishing the save, then running your action…');
  const started=Date.now();
  while(busy&&Date.now()-started<15000)await new Promise(resolve=>setTimeout(resolve,30));
  actionWaiting=false;
  if(busy){tell('Saving is taking longer than expected. Try again when it finishes.');return;}
 }
 if(waitForSync&&sync?.conflicts.length){tell('Resolve the conflicting entries first.');return;}
 busy=true;foregroundBusy=true;document.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=true);const guard=setTimeout(()=>{if(!foregroundBusy)return;busy=false;foregroundBusy=false;document.querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=false;});lockConflicts();tell('That action did not finish, so the panel has been unlocked. Try it again.');},60000);try{await fn();if(dirty&&sync)await flush();}catch(e){tell(e.name==='AbortError'?'Cancelled.':e.message);}finally{clearTimeout(guard);busy=false;foregroundBusy=false;document.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=false);const row=currentRow();$('remove').disabled=!row?.screenshot;lockConflicts();}};}
async function connect(handle){
 const loaded=await Library.read(handle);let next=loaded;
 if(!next){const info=await active(true);next=Library.empty(info.project,info.name);}
 const connection=new SyncLibrary(handle,'Capture extension');
 const result=await connection.initialize(next);
 if(result.data.project.startsWith('websurfing:'))throw Error('This folder holds a Websurfing library. Websurfing mode has been removed; choose an Overleaf library folder.');
 dir=handle;sync=connection;data=result.data;pending=new Map();current=null;dirty=false;draw();showConflicts(result);
 const response=await fetch(chrome.runtime.getURL('viewer.html'));if(!response.ok)throw Error('Viewer unavailable.');await Library.write(dir,'viewer.html',await response.text());
 await sync.snapshot(data);const oldPDFs=await globalThis.PaperPDF?.ensure();
 tell('Connected to '+dir.name+'. Saving automatically. PDFs go in “'+(globalThis.PaperPDF?.folderName()||'')+'”.'+(oldPDFs?' Older PDFs are still in “'+oldPDFs+'”.':''));remembered=handle;await remember(handle);
}
function discard(){return !dirty||confirm('Discard unsaved changes and open another library?');}
$('folder').onclick=run(async()=>{if(!discard())return;const handle=await showDirectoryPicker({mode:'readwrite',id:'overleaf-library',...((dir||remembered)?{startIn:dir||remembered}:{})});await connect(handle);});
$('reconnect').onclick=run(async()=>{if(!discard())return;if(await remembered.requestPermission({mode:'readwrite'})!=='granted')throw Error('Folder access was not granted.');await connect(remembered);});
$('reload').onclick=run(async()=>{if(!dir)throw Error('Choose a folder first.');if(!discard())return;await connect(dir);});
$('entry').onchange=()=>{commit();current=$('entry').value;draw();};
$('sentence').oninput=$('link').oninput=$('notes').oninput=()=>{commit();sentenceNote(currentRow());setDirty();};
// One undo point per visit to a text box, not per keystroke.
for(const id of ['sentence','link','notes'])$(id).addEventListener('focus',()=>globalThis.Undo?.mark('typing'));
// The citation key is copied to the clipboard as well, ready to paste into \cite{}.
const captureSelection=run(async()=>{if(!dir)throw Error('Choose a library folder first.');commit();globalThis.Undo?.mark('capture');const found=await editor('captureSelection');const copied=await copyText(found.keyword);let row=data.rows.find(r=>r.kind!=='section'&&r.keyword.toLowerCase()===found.keyword.toLowerCase());
 let added='';
 if(!row){row={id:Library.uuid(),keyword:found.keyword,sentence:found.sentence||'',link:'',screenshot:'',incomplete:!!found.incomplete,added:Date.now()};data.rows.push(row);dirty=true;}
 else if(found.sentence&&!row.sentence.trim()){
  // The entry had no sentence yet (added by hand, or captured without context): fill Mention 1.
  row.sentence=found.sentence;row.incomplete=false;dirty=true;added=' Sentence filled in.';
 }
 else if(found.sentence&&!sameSentence(found.sentence,row.sentence)&&!Library.mentions(row).some(m=>sameSentence(found.sentence,m.sentence))){
  // The same paper cited somewhere else: keep it as another mention of this entry, with its
  // own sentence and screenshots, so there is still one entry, one PDF and one weblink.
  row.mentions=[...Library.mentions(row),Library.newMention(found.sentence)];
  dirty=true;added=' Added as mention '+(Library.mentions(row).length+1)+' of this paper.';
 }
 current=row.id;draw();scrollToCitation();tell((found.incomplete?'Captured keyword. Paste its sentence; source context was unavailable.':dirty?'Entry ready. Save to folder to write it.':'Existing entry selected.')+added+(copied?' '+found.keyword+' copied to the clipboard.':' '+found.keyword+' will be copied the moment you click the panel.'));},true);
$('capture').onclick=captureSelection;
$('refresh').onclick=run(async()=>{commit();const row=currentRow();if(!row)return;needKey(row);const result=await editor('findInstances',[row.keyword]),match=result.matches[0];if(!match?.count)throw Error('Keyword not found; sentence kept.');row.sentence=match.sentence;row.incomplete=false;draw();setDirty();});
const findCurrentInstances=run(async()=>{const row=currentRow();if(!row)return;needKey(row);tell('Finding instances of '+row.keyword+'…');const result=await editor('findInstances',row.keyword);$('results').replaceChildren();for(const match of result.matches){const section=document.createElement('section'),title=document.createElement('strong'),text=document.createElement('p');title.textContent='Line '+match.line;text.textContent=match.sentence+'\n'+match.before+match.match+match.after;section.append(title,text);$('results').append(section);}tell(result.matches.length+' matches in the open source file.');},true);
// Copying from the side panel fails with "Document is not focused" whenever the action was
// started from the Overleaf page or the panel lost focus. Then the copy is done inside the
// page itself, which is focused; failing that, it happens the moment you click the panel.
let waitingCopy='';
async function copyText(text){
 if(!text)return false;
 try{await navigator.clipboard.writeText(text);return true;}catch{}
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(tab?.id){
   const [done]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[text],func:value=>{
    try{
     const box=document.createElement('textarea');
     box.value=value;box.style.cssText='position:fixed;top:0;left:0;opacity:0';
     document.body.append(box);box.select();
     const ok=document.execCommand('copy');box.remove();return ok;
    }catch{return false;}
   }});
   if(done?.result)return true;
  }
 }catch{}
 waitingCopy=text;
 return false;
}
window.addEventListener('focus',()=>{
 if(!waitingCopy)return;
 const text=waitingCopy;
 navigator.clipboard.writeText(text).then(()=>{waitingCopy='';tell(text+' copied to the clipboard.');}).catch(()=>{});
});
function keywordInstances(){
 const row=currentRow();if(!row)return;
 // Copy immediately while the click has clipboard activation; finding also works if copying is denied.
 void copyText(row.keyword);
 return findCurrentInstances();
}
$('keyword').onclick=keywordInstances;
const findSelectionInSession=run(async()=>{
 if(!sync)throw Error('Choose a library folder first.');
 const found=await editor('captureSelection');
 const copied=await copyText(found.keyword);
 commit();if(dirty)await flush();
 if(dirty)throw Error('Finish saving your edits, then try the search again.');
 applyResult(await sync.read());
 const matches=data.rows.filter(row=>row.kind!=='section'&&row.keyword.trim().toLowerCase()===found.keyword.trim().toLowerCase());
 if(matches.length){current=matches[0].id;draw();}else $('results').replaceChildren();
 if(matches.length>1){
  for(const match of matches){
   const button=document.createElement('button');button.textContent=match.keyword+' — '+match.sentence;
   button.onclick=()=>{commit();current=match.id;draw();};$('results').append(button);
  }
 }
 const points=globalThis.DataPoints?.match(found.keyword)||[];
 if(points.length)DataPoints.select(points[0].id);
 scrollToCitation();
 tell((copied?'Copied “'+found.keyword+'”. ':'“'+found.keyword+'” will be copied the moment you click the panel. ')+(matches.length?matches.length+' matching '+(matches.length===1?'entry':'entries')+' found in this session.':'No matching entry in this session.')+(points.length?' · '+points.length+' matching data point'+(points.length===1?'':'s')+' below.':''));
},true);
$('keyword-find').onclick=findSelectionInSession;

// The floating "Find in session" bubble on the Overleaf page runs the same search here.
chrome.runtime.onMessage.addListener(message=>{
 if(message?.type==='RUN_FIND_SELECTION'){chrome.storage.local.remove('pendingFindSelection');findSelectionInSession();}
 if(message?.type==='RUN_CAPTURE_SELECTION'){chrome.storage.local.remove('pendingCaptureSelection');captureSelection();}
});
// If the panel was closed when the bubble was clicked, it opens and picks the request up here (30s window).
chrome.storage.local.get(['pendingFindSelection','pendingCaptureSelection'],got=>{
 for(const [key,action] of [['pendingFindSelection',findSelectionInSession],['pendingCaptureSelection',captureSelection]]){
  if(!got[key])continue;
  chrome.storage.local.remove(key);
  if(Date.now()-got[key]<30000)setTimeout(action,400);
 }
});

// Each new screenshot is added to the entry; earlier ones are kept.
async function attach(blob,target){const row=currentRow();const into=typeof target==='string'?globalThis.mentionTarget(target):(target||row);if(!into)throw Error('Capture or select an entry first.');const image=await Library.picture(blob),path='images/'+Library.uuid()+'.png';pending.set(path,image);Library.setShots(into,[...Library.shots(into),path]);draw();setDirty();tell('Screenshot added ('+Library.shots(into).length+(into===row?' for this entry).':' for this mention).'));return path;}
$('paste').onclick=run(async()=>{if(!currentRow())throw Error('Select an entry first.');globalThis.Mentions?.aim(null);globalThis.Undo?.mark('screenshot');if(!await chrome.permissions.request({permissions:['clipboardRead']}))throw Error('Use ⌘V / Ctrl+V on the Paste screenshot button instead.');for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));if(type){await attach(await item.getType(type));return;}}throw Error('No screenshot found in the clipboard.');});
$('paste').addEventListener('paste',event=>{event.preventDefault();const files=Array.from(event.clipboardData.items).filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);if(files.length)run(async()=>{for(const file of files)await attach(file);})();else tell('No image in clipboard.');});
$('remove').onclick=()=>{const row=currentRow();if(!row)return;const list=Library.shots(row);if(list.length>1&&!confirm('Remove all '+list.length+' screenshots from '+row.keyword+'?'))return;globalThis.Undo?.mark('screenshot removal');for(const path of list)pending.delete(path);delete row.pageShot;Library.setShots(row,[]);draw();setDirty();};
$('save').onclick=run(async()=>{if(!sync)throw Error('Choose a library folder first.');commit();await flush();tell('Folder is up to date.');});
async function importOld(old){if(!dir||!data)throw Error('Choose an empty library folder first.');if(data.rows.length)throw Error('Use an empty library folder to import; existing entries are protected.');const migrated=await Library.migrate(old);if(data.project!==migrated.data.project)throw Error('Open the matching Overleaf project and choose a new folder for this session.');migrated.data.name=data.name;migrated.data.revision=data.revision;data=migrated.data;pending=migrated.pending;current=null;dirty=true;draw();tell('Imported '+data.rows.length+' rows, including '+pending.size+' screenshots. Click Save to folder.');}
$('import').onchange=run(async()=>{const file=$('import').files[0];if(!file)return;if(file.size>100*1024*1024)throw Error('Import limit is 100 MB.');await importOld(JSON.parse(await file.text()));$('import').value='';});
$('legacy').onclick=run(async()=>{if(!data)throw Error('Choose an empty library folder first.');const key='project:'+data.project,stored=await chrome.storage.local.get(key);if(!stored[key])throw Error('No old working table found. Import your exported JSON instead.');await importOld({version:1,project:data.project,...stored[key]});});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
let db;const ready=new Promise(resolve=>{const request=indexedDB.open('overleaf-local-folders',1);request.onupgradeneeded=()=>request.result.createObjectStore('settings');request.onerror=resolve;request.onsuccess=()=>{db=request.result;const get=db.transaction('settings').objectStore('settings').get('lastFolder');get.onsuccess=()=>{remembered=get.result;$('reconnect').hidden=!remembered;resolve();};get.onerror=resolve;};});
async function remember(handle){await ready;if(!db)return;const tx=db.transaction('settings','readwrite');tx.objectStore('settings').put(handle,'lastFolder');$('reconnect').hidden=false;}
draw();
document.addEventListener('pointerdown',e=>{if(e.target.closest?.('.mention.primary'))globalThis.Mentions?.aim(null);},true);
document.addEventListener('DOMContentLoaded',()=>void shotState());void shotState();
// Drag a PDF onto the box under the Weblink row to file it with the entry being edited.
(()=>{
 const box=$('pdf-drop');if(!box)return;
 const stop=e=>{e.preventDefault();e.stopPropagation();};
 box.addEventListener('dragover',e=>{stop(e);e.dataTransfer.dropEffect='copy';box.classList.add('over');});
 box.addEventListener('dragleave',e=>{if(!box.contains(e.relatedTarget))box.classList.remove('over');});
 box.addEventListener('drop',e=>{
  stop(e);box.classList.remove('over');
  const file=[...(e.dataTransfer?.files||[])].find(f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf');
  if(!file){tell('Drop a PDF file.');return;}
  void globalThis.PaperPDF?.attach(currentRow(),file);
 });
 box.onclick=()=>{const row=currentRow();if(!row)return;row.pdf?globalThis.PaperPDF?.open(row):globalThis.PaperPDF?.pick(row);};
 box.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();box.click();}};
 // Dropping a PDF anywhere else in the panel should not make Chrome open it.
 for(const type of ['dragover','drop'])window.addEventListener(type,e=>{if(!box.contains(e.target))e.preventDefault();});
})();
// Ask for the screenshot permission at the start of the session, as soon as the library
// folder is connected: Chrome only shows the prompt during a click or key press, so it waits
// for your first one in the panel and asks once. "Turn on" is there if you say no.
for(const type of ['pointerdown','keydown'])document.addEventListener(type,e=>{
 if(shotAsked||shotAllowed||!dir||e.target.closest?.('#folder,#reconnect,#shot-state'))return;
 shotAsked=true;
 chrome.permissions.request({origins:SHOT_ORIGINS})
  .then(ok=>{shotAllowed=!!ok;if(!ok)shotProblem='not allowed yet — Capture weblink will ask again, or use Turn on';shotState();})
  .catch(error=>{shotProblem=error.message;shotState();});
},true);
// Always reopen the last library folder. Straight away when Chrome still remembers the
// permission; otherwise at the first click or key press in the panel, because Chrome only
// lets an extension ask for folder access during a gesture. If that ask is dismissed it is
// tried again on the next gesture, and whenever the panel comes back into view.
let asking=false;
const autoConnect=run(async()=>{if(dir||!remembered)return;await connect(remembered);tell('Reconnected to '+remembered.name+'.');});
async function silentReconnect(){
 if(dir||!remembered||asking)return false;
 asking=true;
 try{if(await remembered.queryPermission({mode:'readwrite'})==='granted'){asking=false;if(!dir)await autoConnect();return true;}}
 catch{}
 asking=false;return false;
}
async function gestureReconnect(){
 if(dir||!remembered||asking)return;
 asking=true;
 try{
  const allowed=await remembered.requestPermission({mode:'readwrite'})==='granted';
  asking=false;
  if(allowed&&!dir)await autoConnect();
  else if(!allowed)tell('Reopening "'+remembered.name+'" needs your OK — click anywhere in the panel to try again.');
 }catch{asking=false;}
}
ready.then(async()=>{
 if(await silentReconnect())return;
 if(remembered&&!dir)tell('Reopening "'+remembered.name+'" — click anywhere in the panel to allow it.');
});
for(const type of ['pointerdown','keydown'])document.addEventListener(type,e=>{
 if(dir||!remembered||asking||e.target.closest?.('#folder,#reconnect'))return;
 gestureReconnect();
},true);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)silentReconnect();});

let wasLocked=false;
function lockConflicts(){
 const blocked=!!sync?.conflicts.length;
 if(blocked!==wasLocked){
  wasLocked=blocked;
  if(blocked)tell('Editing is locked while two windows disagree about an entry — choose which version to keep at the top of the panel.');
 }
 document.querySelectorAll('#editor button,#editor input,#editor textarea,#capture,#add-manual,#key-input,#key-set,#keyword-find,#save,#import,#legacy').forEach(el=>{const disabled=blocked||foregroundBusy||(el.id==='remove'&&!currentRow()?.screenshot);if(el.disabled!==disabled)el.disabled=disabled;});
 globalThis.Undo?.refresh();
}
function showConflicts(result){
 renderSyncConflicts($('conflicts'),result.conflicts,data,(key,value)=>run(async()=>{applyResult(await sync.resolve(key,value));tell(sync.conflicts.length?'Resolve the remaining versions.':'Conflict resolved and saved.');})(),dir);lockConflicts();
}
function applyResult(result){
 const before=new Set((data?.rows||[]).map(r=>r.id)),fresh=result.data.rows.filter(r=>r.kind!=='section'&&!before.has(r.id));
 if(data&&fresh.length&&!$('editor').contains(document.activeElement)){const newest=fresh.reduce((a,b)=>(b.added||0)>=(a.added||0)?b:a);current=newest.id;}
 const changed=JSON.stringify(data?.rows)!==JSON.stringify(result.data.rows);data=result.data;dirty=false;
 if(changed)draw();else globalThis.DataPoints?.draw();globalThis.Feed?.draw();showConflicts(result);
 if(result.conflicts.length)tell('Conflicting edits found. Choose the version to keep below.');
 else if(result.snapshotError)tell(result.snapshotError);
}
async function flush(){
 if(!sync)return;
 if(sync.conflicts.length)throw Error('Choose a version for each conflict first.');
 commit();Library.validate(data);
 const generation=editGeneration,sent=structuredClone(data),images=new Map(pending);
 const result=await sync.save(sent,images);
 for(const [path,blob] of pending)if(sent.rows.some(r=>Library.shots(r).includes(path))||(sent.datapoints||[]).some(d=>DataPoints.shots(d).includes(path)))pending.delete(path);
 if(generation!==editGeneration){Object.assign(sync,result.localContext);dirty=true;return;}
 applyResult(result);
 if(!result.conflicts.length&&!result.snapshotError)tell('Saved to the library folder.');
}
async function tick(){
 if(!sync||busy||actionWaiting)return;busy=true;
 try{
  if(dirty)await flush();else{
   const generation=editGeneration,context={loaded:sync.loaded,heads:sync.heads,conflicts:sync.conflicts};
   const result=await sync.read();if(generation!==editGeneration){Object.assign(sync,context);return;}
   const changed=result.data.revision!==data.revision;applyResult(result);if(changed&&!result.conflicts.length)tell('Updated from the viewer.');
  }
  if(!sync.conflicts.length&&!dirty)await handleViewerRequest();
 }catch(error){tell('Saving needs attention: '+error.message);}
 finally{busy=false;lockConflicts();}
}
let processingRequest=false;
async function handleViewerRequest(){
 if(processingRequest)return;
 const commands=await dir.getDirectoryHandle('requests',{create:true}),responses=await dir.getDirectoryHandle('responses',{create:true});
 for await(const [name,handle] of commands.entries()){
  if(handle.kind!=='file'||!name.endsWith('.json'))continue;
  try{await responses.getFileHandle(name);continue;}catch(error){if(error.name!=='NotFoundError')throw error;}
  const text=await (await handle.getFile()).text();if(!text)continue;
  let request;try{request=JSON.parse(text);}catch{continue;}
  processingRequest=true;
  try{
   if(request.project!==data.project||Date.now()-request.at>30000)throw Error('Capture request expired. Try again.');
   let result;
   if(request.type==='capture'){
    const found=await editor('captureSelection');let row=data.rows.find(r=>r.kind!=='section'&&r.keyword.toLowerCase()===found.keyword.toLowerCase());
    if(!row){row={id:request.id,keyword:found.keyword,sentence:found.sentence||'',link:'',screenshot:'',incomplete:!!found.incomplete,added:Date.now()};data.rows.push(row);dirty=true;}
    current=row.id;draw();await flush();result={ok:true,message:'Captured '+found.keyword};
   }else if(request.type==='refresh'||request.type==='find'){
    const row=data.rows.find(r=>r.id===request.rowId&&r.kind!=='section');if(!row)throw Error('Entry no longer exists.');needKey(row);
    const found=await editor('findInstances',request.type==='refresh'?[row.keyword]:row.keyword);
    if(request.type==='refresh'){const match=found.matches[0];if(!match?.count)throw Error('Keyword not found in the open source file.');row.sentence=match.sentence;row.incomplete=false;dirty=true;draw();await flush();result={ok:true,message:'Sentence refreshed from the first occurrence.'};}
    else result={ok:true,matches:found.matches,message:'Found '+found.matches.length+' instances.'};
   }else throw Error('Unknown request.');
   await Library.write(responses,name,JSON.stringify(result));
  }catch(error){await Library.write(responses,name,JSON.stringify({ok:false,error:error.message}));}
  finally{processingRequest=false;}
  break;
 }
}
setInterval(tick,2500);

// Each viewer launch keeps its own folder handle, even if the panel changes libraries.
$('open-viewer').onclick=async()=>{
 try{
  if(!dir)throw Error('Choose a library folder first.');
  const folder=dir;await ready;if(!db)throw Error('Folder connection could not be stored. Please reopen the extension.');
  const token=Library.uuid();
  await new Promise((resolve,reject)=>{const tx=db.transaction('settings','readwrite');tx.objectStore('settings').put(folder,'viewer:'+token);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Could not connect the viewer.'));});
  await chrome.tabs.create({url:chrome.runtime.getURL('viewer-tab.html')+'?folder='+encodeURIComponent(token)});
  tell('Viewer opened for '+folder.name+'. Changes save automatically.');
 }catch(error){tell(error.message);}
};

// Capture weblink: the active tab's address. If that tab is Overleaf, use the web page you looked at most recently instead.
async function paperTab(){
 const web=t=>/^https?:\/\//i.test(t?.url||'')&&!/^https:\/\/(www\.)?overleaf\.com\//i.test(t.url);
 let [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!web(tab)){const tabs=(await chrome.tabs.query({})).filter(web).sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));tab=tabs[0];}
 if(!tab)throw Error('Open the paper or web page in a tab first.');
 return tab;
}
// A screenshot of that page is added to the entry at the same time. Chrome can only
// photograph the tab in front of its window, so a paper sitting in a background tab is
// brought forward for a moment and the tab you were on is put back afterwards.
function shotBlob(dataURL){
 // Built by hand rather than with fetch(): an extension page's CSP blocks fetching data: URLs.
 const [head,base64]=dataURL.split(',');
 const type=(head.match(/data:([^;]+)/)||[,'image/png'])[1];
 const binary=atob(base64),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Blob([bytes],{type});
}
// A line under the Weblink row that says whether page screenshots can be taken, and why the
// last one failed — the status line at the bottom is overwritten by the next save message.
async function shotState(){
 const box=$('shot-state');if(!box)return;
 let allowed=false;try{allowed=await chrome.permissions.contains({origins:SHOT_ORIGINS});}catch{}
 shotAllowed=allowed;
 box.replaceChildren();
 const text=document.createElement('span');
 text.textContent=allowed?'Page screenshots: on.':'Page screenshots: off — Chrome needs permission to see the page. ';
 box.append(text);
 if(!allowed){
  const btn=document.createElement('button');btn.type='button';btn.className='link';btn.textContent='Turn on';
  btn.onclick=async()=>{
   try{await chrome.permissions.request({origins:SHOT_ORIGINS});}catch(error){shotProblem=error.message;}
   shotState();
  };
  box.append(btn);
 }
 if(shotProblem){const why=document.createElement('span');why.className='note';why.textContent=' Last try: '+shotProblem;box.append(why);}
}
async function captureTabShot(tab){
 const row=currentRow();if(!row){shotProblem='no entry was selected';void shotState();return ' (no screenshot: no entry selected)';}
 let restore=null;
 try{
  const [front]=await chrome.tabs.query({active:true,windowId:tab.windowId});
  if(front?.id!==tab.id){
   restore=front?.id||null;
   await chrome.tabs.update(tab.id,{active:true});
   await new Promise(resolve=>setTimeout(resolve,400));   // give the page a moment to paint
  }
  const image=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});
  // Capturing again replaces the previous page shot in place, rather than piling up copies
  // of the same page; sentence screenshots pasted by hand are left alone.
  const before=Library.shots(row),at=row.pageShot?before.indexOf(row.pageShot):-1;
  if(at>=0){before.splice(at,1);pending.delete(row.pageShot);Library.setShots(row,before);}
  const path=await attach(shotBlob(image));
  if(at>=0){const list=Library.shots(row),now=list.indexOf(path);if(now>=0){list.splice(now,1);list.splice(at,0,path);Library.setShots(row,list);}}
  // Remembered as the entry's page shot, so the captured-entries list previews the page
  // itself rather than a sentence screenshot pasted later.
  if(path){row.pageShot=path;setDirty();draw();}
  shotProblem='';void shotState();
  return at>=0?' · screenshot retaken':' + screenshot';
 }catch(error){console.error('[OSL] page screenshot failed',error);shotProblem=error.message;void shotState();return ' (no screenshot: '+error.message+')';}
 finally{if(restore)await chrome.tabs.update(restore,{active:true}).catch(()=>{});}
}
$('capture-link').onclick=run(async()=>{
 const row=currentRow();if(!row)throw Error('Capture or select an entry first.');
 globalThis.Undo?.mark('weblink capture');
 // Asked for on the first capture only; Chrome answers straight away once it is granted.
 const allowed=await chrome.permissions.request({origins:SHOT_ORIGINS}).catch(error=>error.message);
 const tab=await paperTab();
 $('link').value=tab.url;commit();setDirty();draw();
 if(allowed!==true){shotProblem=typeof allowed==='string'?allowed:'Chrome did not grant access to websites';void shotState();}
 const shot=allowed===true?await captureTabShot(tab)
  :' (no screenshot: '+(typeof allowed==='string'?allowed:'site access was not granted — use "Turn on" under the Weblink row')+')';
 tell('Weblink captured'+shot+': '+(tab.title||tab.url).slice(0,80));
});
$('open-link').onclick=async()=>{
 try{
  const value=$('link').value.trim();
  if(!value)throw Error('Add a weblink first.');
  let url;try{url=new URL(value);}catch{throw Error('Enter a complete web address starting with https:// or http://.');}
  if(!['https:','http:'].includes(url.protocol))throw Error('Use a web address starting with https:// or http://.');
  // A new tab beside the Overleaf one, in the window you are working in, rather than a
  // separate window; the side panel stays where it is.
  const [here]=await chrome.tabs.query({active:true,currentWindow:true});
  await chrome.tabs.create({url:url.href,active:true,...(here?{windowId:here.windowId,index:here.index+1}:{})});
 }catch(error){tell(error.message);}
};


// Heading for this entry only: changing it moves just this entry under a heading with that name
// (an existing one, matched ignoring capitals and spaces, or a new heading at the end). Other entries stay put.
var headingMode='rename';
const headingKey=t=>String(t||'').trim().replace(/\s+/g,' ').toLowerCase();
function headingOf(id){let h=null;for(const r of data?.rows||[]){if(r.kind==='section')h=r;else if(r.id===id)return h;}return null;}
function drawHeading(){
 const input=$('heading'),h=headingOf(current);input.disabled=$('heading-apply').disabled=!dir||!current;
 if(document.activeElement!==input)input.value=h?.title||'';
 input.placeholder=h?'':'No heading yet: type one and press Enter';
 const names=[...new Map((data?.rows||[]).filter(r=>r.kind==='section').map(r=>[headingKey(r.title),r.title.trim()])).values()];
 $('heading-list').replaceChildren(...names.map(n=>new Option(n)));
 $('heading-note').textContent=!current?'':'Type a heading (or pick one) and press Enter. Only this entry moves; in Paper City it moves to that house. A new name adds a new heading at the end.';
}
function applyHeading(){
 const input=$('heading'),title=input.value.trim().replace(/\s+/g,' '),row=currentRow();if(!row)return;
 const h=headingOf(row.id);if(!title){input.value=h?.title||'';return;}
 if(h&&headingKey(h.title)===headingKey(title)){input.value=h.title;return;}
 if(!data||!dir){tell('Choose a library folder first.');return;}
 if(sync?.conflicts.length){tell('Resolve the conflicting versions first.');return;}
 commit();const rows=data.rows;rows.splice(rows.indexOf(row),1);
 let target=rows.find(r=>r.kind==='section'&&headingKey(r.title)===headingKey(title)),made=false;
 if(!target){target={id:Library.uuid(),kind:'section',title};rows.push(target);made=true;}
 let at=rows.indexOf(target)+1;while(at<rows.length&&rows[at].kind!=='section')at++;rows.splice(at,0,row);
 input.blur();draw();setDirty();
 tell(row.keyword+' moved under '+(made?'the new heading':'')+' "'+target.title+'".'+(made?' It is a new house in Paper City.':''));
}
$('heading-form').onsubmit=e=>{e.preventDefault();globalThis.Undo?.mark('heading change');applyHeading();};
$('heading').onkeydown=e=>{if(e.key==='Escape'){$('heading').value=headingOf(current)?.title||'';$('heading').blur();}};

// Add a citation by typing its key (no Overleaf selection needed). The sentence stays empty
// until you click Refresh this sentence (or type it), so you can find the sentence later.
function sentenceNote(row){$('sentence-note').hidden=!row||!!String(row.sentence||'').trim();}
// Same rules as Capture selection: a bare key, {key} or \cite{key}; one key, no spaces/commas/braces.
function cleanKey(value){return String(value||'').trim().replace(/^\\[A-Za-z]*cite[A-Za-z]*\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/,'$1').replace(/^\{([^{}]+)\}$/,'$1').trim();}
function badKey(key){return key.length>150||/[\s,{}\\]/.test(key);}
function sameKey(key,except){return data.rows.find(r=>r.kind!=='section'&&r!==except&&r.keyword&&r.keyword.toLowerCase()===key.toLowerCase());}
function needKey(row){if(!row.keyword)throw Error('This entry has no citation key yet. Add it under Citation key first.');}
// Entries added with only a link show as "No citation yet · site" until their key is added.
function entryName(row){if(row.keyword)return row.keyword;let site='';try{site=new URL(row.link).hostname.replace(/^www\./,'');}catch{}return 'No citation yet'+(site?' · '+site:'');}

// Add citation manually: make an empty entry right after the one you are on (so it keeps the
// same heading) and edit it here like any other entry — key, sentence, weblink, screenshots,
// and notes. The duplicate-key check happens when the citation key is set.
$('add-manual').onclick=()=>{
 globalThis.Undo?.mark('new entry');
 if(!dir||!data){tell('Choose a library folder first.');return;}
 if(foregroundBusy){tell('An action is already in progress. Please wait.');return;}
 if(sync?.conflicts.length){tell('Resolve the conflicting versions first.');return;}
 commit();
 const row={id:Library.uuid(),keyword:'',sentence:'',link:'',screenshot:'',notes:'',incomplete:true,added:Date.now()};
 const here=data.rows.findIndex(r=>r.id===current);
 if(here<0)data.rows.push(row);else data.rows.splice(here+1,0,row);
 current=row.id;setDirty();draw();$('key-input').focus();
 tell('New entry. Fill it in here; it saves automatically.');
};

// Add the citation key later to an entry that was added with only a link.
$('key-form').onsubmit=e=>{
 e.preventDefault();
 const row=currentRow();if(!row||row.keyword)return;
 if(foregroundBusy){tell('An action is already in progress. Please wait.');return;}
 if(sync?.conflicts.length){tell('Resolve the conflicting versions first.');return;}
 const key=cleanKey($('key-input').value);
 if(!key){tell('Type a citation key first.');return;}
 if(badKey(key)){tell('Type one citation key, without spaces, commas or braces.');return;}
 const other=sameKey(key,row);
 if(other&&!confirm('“'+other.keyword+'” is already another entry in this library. Use this key here too?'))return;
 commit();row.keyword=key;$('key-input').value='';$('key-input').blur();draw();setDirty();
 tell('Citation key set to “'+key+'”. Click Refresh this sentence once it’s in your Overleaf file.');
};

// On/off switch for the floating "Find in session" bubble on the Overleaf page.
function drawFindBubbleToggle(on){const button=$('find-bubble-toggle');button.textContent='Selection buttons: '+(on?'on':'off');button.classList.toggle('off',!on);button.setAttribute('aria-pressed',String(on));}
chrome.storage.local.get({findBubbleEnabled:true},got=>drawFindBubbleToggle(got.findBubbleEnabled!==false));
$('find-bubble-toggle').onclick=()=>chrome.storage.local.get({findBubbleEnabled:true},got=>{const next=got.findBubbleEnabled===false;chrome.storage.local.set({findBubbleEnabled:next},()=>drawFindBubbleToggle(next));});
