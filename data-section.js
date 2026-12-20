'use strict';
// Data section: points that belong to the whole library, not to one citation.
// Each point has a key you can look up (like a citation key), a sentence, notes,
// its own screenshot and any number of supporting screenshots.
globalThis.DataPoints=(()=>{
 const list=()=>Array.isArray(data?.datapoints)?data.datapoints:[];
 const shots=item=>[item?.screenshot,...(item?.screenshots||[])].filter(Boolean);
 const support=item=>(item?.screenshots||[]).filter(Boolean);
 const name=item=>(item?.key||'').trim()||(item?.sentence||'').trim().slice(0,40)||'Untitled data point';
 const cards=new Map();          // id → {node, signature, urls, parts}
 let currentData=null;

 function setSupport(item,paths){paths=[...new Set(paths.filter(Boolean))];if(paths.length)item.screenshots=paths;else delete item.screenshots;}
 const signature=item=>JSON.stringify([item.key||'',item.sentence||'',item.notes||'',shots(item),!!dir]);

 async function add(file,place,item){
  const image=await Library.picture(file),path='images/'+Library.uuid()+'.png';
  pending.set(path,image);
  if(place==='main')item.screenshot=path;else setSupport(item,[...support(item),path]);
  setDirty();draw();
 }

 // Two ways to paste, as in the entry editor: click the button (asks for clipboard access) or focus it and press ⌘V / Ctrl+V.
 function paster(button,place,item){
  button.onclick=async()=>{
   try{
    if(!await chrome.permissions.request({permissions:['clipboardRead']}))throw Error('Use ⌘V / Ctrl+V on this button instead.');
    for(const entry of await navigator.clipboard.read()){
     const type=entry.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
     if(type)return void await add(await entry.getType(type),place,item);
    }
    throw Error('No screenshot found in the clipboard.');
   }catch(error){tell(error.message);}
  };
  button.addEventListener('paste',event=>{
   event.preventDefault();
   const files=Array.from(event.clipboardData.items).filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
   if(!files.length)return tell('No image in clipboard.');
   (async()=>{try{for(const file of files)await add(file,place,item);}catch(error){tell(error.message);}})();
  });
 }

 async function fillShots(item,shelf,store){
  for(const url of store.urls)URL.revokeObjectURL(url);store.urls=[];
  const gallery=[],parts=[],paths=[['main',item.screenshot],...support(item).map(p=>['support',p])].filter(([,p])=>p);
  for(let i=0;i<paths.length;i++){
   const [kind,path]=paths[i],label=kind==='main'?'Screenshot for '+name(item):'Supporting screenshot '+i;
   const figure=document.createElement('figure');figure.className='shot';
   try{
    const blob=await Library.image(dir,path,pending),url=URL.createObjectURL(blob);store.urls.push(url);gallery.push(url);
    const img=document.createElement('img');img.src=url;img.alt=label;img.title='Click to enlarge';
    img.onclick=()=>Library.enlarge(gallery,gallery.indexOf(url),label);
    figure.append(img);
   }catch(error){const note=document.createElement('p');note.className='small';note.textContent=label+' could not be loaded: '+error.message;figure.append(note);}
   const bar=document.createElement('figcaption');bar.className='shot-bar';
   const tag=document.createElement('span');tag.textContent=kind==='main'?'main':'support '+i;bar.append(tag);
   const drop=document.createElement('button');drop.type='button';drop.className='shot-btn';drop.textContent='✕';
   drop.title=kind==='main'?'Remove this point’s screenshot':'Remove this supporting screenshot';
   drop.onclick=()=>{if(kind==='main')item.screenshot='';else setSupport(item,support(item).filter(p=>p!==path));setDirty();draw();};
   bar.append(drop);figure.append(bar);parts.push(figure);
  }
  shelf.replaceChildren(...parts);
 }

 function build(item){
  const store={node:null,signature:'',shotSig:'',urls:[]};
  const box=document.createElement('section');box.className='datapoint';box.dataset.id=item.id;

  const head=document.createElement('div');head.className='weblink-row';
  const key=document.createElement('input');key.placeholder='Key for this data point, e.g. fig3-binding';key.maxLength=150;key.autocomplete='off';
  key.oninput=()=>{item.key=key.value;setDirty();refreshPicker();};
  const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='Remove';remove.title='Remove this data point';
  remove.onclick=()=>{data.datapoints=list().filter(d=>d.id!==item.id);if(currentData===item.id)currentData=null;setDirty();draw();};
  head.append(key,remove);box.append(head);

  const sentenceLabel=document.createElement('label');sentenceLabel.textContent='Sentence';box.append(sentenceLabel);
  const sentence=document.createElement('textarea');sentence.placeholder='What this data shows…';
  sentence.oninput=()=>{item.sentence=sentence.value;setDirty();refreshPicker();};
  box.append(sentence);

  const row=document.createElement('div');row.className='row';
  const mainBtn=document.createElement('button');mainBtn.type='button';mainBtn.className='primary';
  mainBtn.title='The screenshot for this data point (focus this button and press ⌘V / Ctrl+V)';
  const supportBtn=document.createElement('button');supportBtn.type='button';supportBtn.textContent='Paste supporting screenshot';
  supportBtn.title='Add another screenshot that supports this point';
  paster(mainBtn,'main',item);paster(supportBtn,'support',item);
  row.append(mainBtn,supportBtn);box.append(row);

  const shelf=document.createElement('div');shelf.className='datashots';box.append(shelf);

  const notesLabel=document.createElement('label');notesLabel.textContent='Notes';box.append(notesLabel);
  const notes=document.createElement('textarea');notes.placeholder='Notes for this data point…';
  notes.oninput=()=>{item.notes=notes.value;setDirty();};
  box.append(notes);

  store.node=box;store.parts={key,sentence,notes,mainBtn,supportBtn,remove,shelf};
  return store;
 }

 function fill(store,item){
  const p=store.parts;
  if(document.activeElement!==p.key&&p.key.value!==(item.key||''))p.key.value=item.key||'';
  if(document.activeElement!==p.sentence&&p.sentence.value!==(item.sentence||''))p.sentence.value=item.sentence||'';
  if(document.activeElement!==p.notes&&p.notes.value!==(item.notes||''))p.notes.value=item.notes||'';
  p.key.disabled=p.sentence.disabled=p.notes.disabled=p.mainBtn.disabled=p.supportBtn.disabled=p.remove.disabled=!dir;
  p.mainBtn.textContent=item.screenshot?'Replace screenshot':'Paste screenshot';
  // Thumbnails are rebuilt only when the screenshots themselves change, never while typing.
  const shotSig=JSON.stringify([shots(item),!!dir]);
  if(shotSig!==store.shotSig){store.shotSig=shotSig;void fillShots(item,p.shelf,store);}
 }

 function refreshPicker(){
  const picker=$('data-entry');if(!picker)return;
  const items=list(),keep=currentData;
  picker.replaceChildren();
  if(!items.length){const option=document.createElement('option');option.textContent=dir?'No data points yet':'Choose a folder first';picker.append(option);picker.disabled=true;return;}
  picker.disabled=!dir;
  for(const item of items){const option=document.createElement('option');option.value=item.id;option.textContent=name(item);picker.append(option);}
  if(items.some(i=>i.id===keep))picker.value=keep;else{currentData=items[0].id;picker.value=currentData;}
  highlight();
 }

 function highlight(){
  for(const [id,store] of cards)store.node.classList.toggle('chosen',id===currentData);
 }

 // Only the parts that changed are redrawn, so typing and pasting don't make the section flicker.
 function draw(){
  const host=$('data-list');if(!host)return;
  $('data-add').disabled=!dir;
  const items=dir?list():[];
  for(const [id,store] of [...cards])if(!items.some(i=>i.id===id)){for(const u of store.urls)URL.revokeObjectURL(u);store.node.remove();cards.delete(id);}
  let position=0;
  for(const item of items){
   let store=cards.get(item.id);
   if(!store){store=build(item);cards.set(item.id,store);store.signature='';}
   if(host.children[position]!==store.node)host.insertBefore(store.node,host.children[position]||null);
   const next=signature(item);
   if(next!==store.signature){store.signature=next;fill(store,item);}
   position++;
  }
  $('data-note').textContent=!dir?'Choose a library folder to add data points.':items.length?items.length+(items.length===1?' data point':' data points')+' in this library.':'No data points yet.';
  refreshPicker();
 }

 function select(id,{scroll=true}={}){
  if(!list().some(i=>i.id===id))return false;
  currentData=id;const picker=$('data-entry');if(picker)picker.value=id;
  highlight();
  if(scroll)cards.get(id)?.node.scrollIntoView({block:'center',behavior:'smooth'});
  return true;
 }

 // Look a data point up by its key, the way a citation key finds its entry.
 const match=text=>{const want=String(text||'').trim().toLowerCase();return want?list().filter(i=>(i.key||'').trim().toLowerCase()===want):[];};

 function create(){
  if(!dir)return tell('Choose a library folder first.');
  if(!Array.isArray(data.datapoints))data.datapoints=[];
  const item={id:Library.uuid(),key:'',sentence:'',notes:'',screenshot:'',added:Date.now()};
  data.datapoints.push(item);currentData=item.id;setDirty();draw();
  cards.get(item.id)?.parts.key.focus();
 }

 function start(){
  $('data-add').onclick=create;
  $('data-entry').onchange=()=>select($('data-entry').value);
  draw();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
 return {draw,shots,select,match,name};
})();
