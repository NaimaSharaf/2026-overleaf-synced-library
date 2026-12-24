'use strict';
// Data section: points that belong to the whole library, not to one citation.
// Each point has a key you can look up (like a citation key), notes,
// its own screenshot and any number of supporting screenshots.
globalThis.DataPoints=(()=>{
 const list=()=>Array.isArray(data?.datapoints)?data.datapoints:[];
 const shots=item=>[item?.screenshot,...(item?.screenshots||[])].filter(Boolean);
 const support=item=>(item?.screenshots||[]).filter(Boolean);
 const name=item=>(item?.title||'').trim()||(item?.key||'').trim()||'Untitled data point';
 const cards=new Map();          // id → {node, signature, urls, parts}
 let currentData=null;

 function setSupport(item,paths){paths=[...new Set(paths.filter(Boolean))];if(paths.length)item.screenshots=paths;else delete item.screenshots;}
 const signature=item=>JSON.stringify([item.title||'',item.key||'',item.sentence||'',item.notes||'',shots(item),!!dir]);

 async function add(file,place,get){
  const row=get();if(!row)return;
  const image=await Library.picture(file),path='images/'+Library.uuid()+'.png';
  pending.set(path,image);
  if(place==='main')row.screenshot=path;else setSupport(row,[...support(row),path]);
  setDirty();draw();
 }

 // Two ways to paste, as in the entry editor: click the button (asks for clipboard access) or focus it and press ⌘V / Ctrl+V.
 function paster(button,place,get){
  button.onclick=async()=>{
   try{
    if(!await chrome.permissions.request({permissions:['clipboardRead']}))throw Error('Use ⌘V / Ctrl+V on this button instead.');
    for(const entry of await navigator.clipboard.read()){
     const type=entry.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
     if(type)return void await add(await entry.getType(type),place,get);
    }
    throw Error('No screenshot found in the clipboard.');
   }catch(error){tell(error.message);}
  };
  button.addEventListener('paste',event=>{
   event.preventDefault();
   const files=Array.from(event.clipboardData.items).filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
   if(!files.length)return tell('No image in clipboard.');
   (async()=>{try{for(const file of files)await add(file,place,get);}catch(error){tell(error.message);}})();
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
   drop.onclick=()=>{const row=list().find(i=>i.id===item.id)||item;if(kind==='main')row.screenshot='';else setSupport(row,support(row).filter(p=>p!==path));setDirty();draw();};
   bar.append(drop);figure.append(bar);parts.push(figure);
  }
  shelf.replaceChildren(...parts);
 }

 const live=id=>list().find(i=>i.id===id);

 // Drag a card by its handle to change the order data points are saved and shown in.
 let dragData=null;
 function reorder(movedId,targetId,after){
  const items=list();
  const from=items.findIndex(i=>i.id===movedId);
  if(from<0||movedId===targetId)return;
  const [moved]=items.splice(from,1);
  const to=items.findIndex(i=>i.id===targetId);
  items.splice(to<0?items.length:(after?to+1:to),0,moved);
  data.datapoints=items;setDirty();draw();select(movedId,{scroll:false});
  tell('Order changed.');
 }

 function build(first){
  const id=first.id,item=()=>live(id)||first;
  const store={node:null,signature:'',shotSig:'',urls:[]};
  const box=document.createElement('section');box.className='datapoint';box.dataset.id=id;
  box.addEventListener('focusin',()=>{if(currentData!==id)select(id,{scroll:false});});

  const grip=document.createElement('button');grip.type='button';grip.className='dp-grip';grip.textContent='⠿';
  grip.title='Drag to move this data point up or down';
  grip.addEventListener('pointerdown',()=>{box.draggable=true;});
  grip.addEventListener('pointerup',()=>{box.draggable=false;});
  box.addEventListener('dragstart',event=>{
   if(!box.draggable){event.preventDefault();return;}
   dragData=id;box.classList.add('dp-dragging');event.dataTransfer.effectAllowed='move';
   event.dataTransfer.setData('text/x-data-point',id);
  });
  box.addEventListener('dragend',()=>{
   dragData=null;box.draggable=false;box.classList.remove('dp-dragging');
   for(const [,store] of cards)store.node.classList.remove('dp-before','dp-after');
  });
  box.addEventListener('dragover',event=>{
   if(!dragData||dragData===id)return;
   event.preventDefault();event.dataTransfer.dropEffect='move';
   const box2=box.getBoundingClientRect(),after=event.clientY>box2.top+box2.height/2;
   box.classList.toggle('dp-after',after);box.classList.toggle('dp-before',!after);
  });
  box.addEventListener('dragleave',event=>{if(!box.contains(event.relatedTarget))box.classList.remove('dp-before','dp-after');});
  box.addEventListener('drop',event=>{
   if(!dragData||dragData===id)return;
   event.preventDefault();event.stopPropagation();
   const after=box.classList.contains('dp-after');
   box.classList.remove('dp-before','dp-after');
   const moved=dragData;dragData=null;box.draggable=false;
   reorder(moved,id,after);
  });

  const titleRow=document.createElement('div');titleRow.className='weblink-row';
  const title=document.createElement('input');title.placeholder='Title for this data point';title.maxLength=200;title.autocomplete='off';
  const titleApply=document.createElement('button');titleApply.type='button';titleApply.className='primary';titleApply.textContent='Update title';
  titleApply.title='Apply this title: it names the point in the Current data point list';
  const applyTitle=()=>{const row=item();const value=title.value.trim();if(value===(row.title||'').trim())return tell('Title unchanged.');row.title=value;setDirty();draw();select(id,{scroll:false});tell(value?'Title updated to “'+value+'”.':'Title cleared.');};
  titleApply.onclick=applyTitle;
  title.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();applyTitle();}};
  titleRow.append(grip,title,titleApply);box.append(titleRow);

  const head=document.createElement('div');head.className='weblink-row';
  const key=document.createElement('input');key.placeholder='Key for this data point, e.g. fig3-binding';key.maxLength=150;key.autocomplete='off';
  key.oninput=()=>{item().key=key.value;setDirty();refreshPicker();};
  const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='Remove';remove.title='Remove this data point';
  remove.onclick=()=>{data.datapoints=list().filter(d=>d.id!==id);if(currentData===id)currentData=null;setDirty();draw();};
  head.append(key,remove);box.append(head);

  const row=document.createElement('div');row.className='row';
  const mainBtn=document.createElement('button');mainBtn.type='button';mainBtn.className='primary';
  mainBtn.title='The screenshot for this data point (focus this button and press ⌘V / Ctrl+V)';
  const supportBtn=document.createElement('button');supportBtn.type='button';supportBtn.textContent='Paste supporting screenshot';
  supportBtn.title='Add another screenshot that supports this point';
  paster(mainBtn,'main',item);paster(supportBtn,'support',item);   // item() is resolved at paste time
  row.append(mainBtn,supportBtn);box.append(row);

  const shelf=document.createElement('div');shelf.className='datashots';box.append(shelf);

  const notesLabel=document.createElement('label');notesLabel.textContent='Notes';box.append(notesLabel);
  const notes=document.createElement('textarea');notes.placeholder='Notes for this data point…';
  notes.oninput=()=>{item().notes=notes.value;setDirty();};
  box.append(notes);

  store.node=box;store.parts={grip,title,titleApply,key,notes,mainBtn,supportBtn,remove,shelf};
  return store;
 }

 function fill(store,item){
  const p=store.parts;
  if(document.activeElement!==p.title&&p.title.value!==(item.title||''))p.title.value=item.title||'';
  if(document.activeElement!==p.key&&p.key.value!==(item.key||''))p.key.value=item.key||'';
  if(document.activeElement!==p.notes&&p.notes.value!==(item.notes||''))p.notes.value=item.notes||'';
  p.grip.disabled=p.title.disabled=p.titleApply.disabled=p.key.disabled=p.notes.disabled=p.mainBtn.disabled=p.supportBtn.disabled=p.remove.disabled=!dir;
  p.mainBtn.textContent=item.screenshot?'Replace screenshot':'Paste screenshot';
  // Thumbnails are rebuilt only when the screenshots themselves change, never while typing.
  const shotSig=JSON.stringify([shots(item),!!dir]);
  if(shotSig!==store.shotSig){store.shotSig=shotSig;void fillShots(item,p.shelf,store);}
 }

 // Points are all on screen as cards; this only keeps track of which one is current.
 function refreshPicker(){
  const items=list();
  if(!items.length){currentData=null;return;}
  if(!items.some(i=>i.id===currentData))currentData=items[0].id;
  highlight();
 }

 function highlight(){
  for(const [id,store] of cards)store.node.classList.toggle('chosen',id===currentData);
 }

 // Only the parts that changed are redrawn, so typing and pasting don't make the section flicker.
 function draw(){
  const host=$('data-list');if(!host)return;
  $('data-add').disabled=!dir;
  { const f=$('data-name'); if(f){ f.disabled=!dir; f.placeholder=dir?'Name it, e.g. Fig 3 binding curve':'Choose a folder first'; } }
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
  currentData=id;
  highlight();
  if(scroll)cards.get(id)?.node.scrollIntoView({block:'center',behavior:'smooth'});
  return true;
 }

 // Look a data point up by its key, the way a citation key finds its entry.
 const match=text=>{const want=String(text||'').trim().toLowerCase();return want?list().filter(i=>(i.key||'').trim().toLowerCase()===want):[];};

 // Type a name, press Add (or Enter): the new point is created with that name.
 function create(){
  if(!dir)return tell('Choose a library folder first.');
  if(!Array.isArray(data.datapoints))data.datapoints=[];
  const field=$('data-name'),title=(field?.value||'').trim();
  if(!title){field?.focus();return tell('Type a name for the data point first.');}
  const item={id:Library.uuid(),title,key:'',sentence:'',notes:'',screenshot:'',added:Date.now()};
  data.datapoints.push(item);currentData=item.id;setDirty();draw();
  if(field)field.value='';
  select(item.id);
  tell('Added “'+title+'”.');
 }

 function start(){
  $('data-add').onclick=create;
  const field=$('data-name');
  if(field)field.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();create();}};
  draw();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
 return {draw,shots,select,match,name};
})();
