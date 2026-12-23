// Other places in the document where this same paper is cited. Each mention keeps its own
// sentence and screenshots; the weblink, notes and PDF stay on the entry, because it is one
// paper. Capture selection adds a mention automatically when the citation key already exists.
globalThis.Mentions=(()=>{
 const $=id=>document.getElementById(id);
 const urls=new Map();

 function thumbs(box,item){
  const paths=Library.shots(item);
  box.replaceChildren();
  paths.forEach((path,i)=>{
   const figure=document.createElement('figure');figure.className='mn-shot';
   const img=document.createElement('img');img.alt='Screenshot '+(i+1);img.title='Click to enlarge';
   figure.append(img);
   (async()=>{
    try{
     if(!urls.has(path))urls.set(path,URL.createObjectURL(await Library.image(dir,path,pending)));
     img.src=urls.get(path);
     img.onclick=()=>Library.enlarge(paths.map(p=>urls.get(p)).filter(Boolean),i,'Mention screenshot');
    }catch{figure.replaceChildren(Object.assign(document.createElement('span'),{className:'small',textContent:'Screenshot missing'}));}
   })();
   const x=document.createElement('button');x.type='button';x.className='shot-btn';x.textContent='✕';
   x.title='Remove this screenshot';
   x.onclick=()=>{
    globalThis.Undo?.mark('screenshot removal');
    const list=Library.shots(item);const [gone]=list.splice(i,1);pending.delete(gone);
    Library.setShots(item,list);draw();setDirty();
   };
   const bar=document.createElement('figcaption');bar.className='shot-bar';
   const mover=globalThis.shotMover?.(path,item);if(mover)bar.append(mover);
   figure.append(x);if(bar.childNodes.length)figure.append(bar);box.append(figure);
  });
 }

 function block(row,mention,index){
  const card=document.createElement('section');card.className='mention';
  const head=document.createElement('div');head.className='mn-head';
  const title=document.createElement('strong');title.textContent='Mention '+(index+2);
  const remove=document.createElement('button');remove.type='button';remove.className='link';remove.textContent='Remove';
  remove.title='Remove this mention and its screenshots from the entry';
  remove.onclick=()=>{
   if(Library.shots(mention).length&&!confirm('Remove this mention and its '+Library.shots(mention).length+' screenshot(s)?'))return;
   globalThis.Undo?.mark('mention');
   for(const path of Library.shots(mention))pending.delete(path);
   row.mentions=Library.mentions(row).filter(m=>m.id!==mention.id);
   if(!row.mentions.length)delete row.mentions;
   draw();setDirty();tell('Mention removed.');
  };
  head.append(title,remove);

  const text=document.createElement('textarea');
  text.className='mn-text';text.value=mention.sentence||'';
  text.setAttribute('aria-label','Sentence for mention '+(index+2));
  text.addEventListener('focus',()=>globalThis.Undo?.mark('typing'));
  text.oninput=()=>{mention.sentence=text.value;setDirty();};

  const tools=document.createElement('div');tools.className='row';
  const paste=document.createElement('button');paste.type='button';
  paste.textContent=Library.shots(mention).length?'Paste another screenshot':'Paste screenshot';
  paste.title='Click, then press ⌘V / Ctrl+V — or use the file button';
  paste.onclick=async()=>{
   try{
    if(!await chrome.permissions.request({permissions:['clipboardRead']}))throw Error('Press ⌘V / Ctrl+V on this button instead.');
    for(const item of await navigator.clipboard.read()){
     const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
     if(type){globalThis.Undo?.mark('screenshot');await attach(await item.getType(type),mention);return;}
    }
    throw Error('No screenshot found in the clipboard.');
   }catch(error){tell(error.message);}
  };
  paste.addEventListener('paste',event=>{
   event.preventDefault();
   const files=[...event.clipboardData.items].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
   if(!files.length){tell('No image in the clipboard.');return;}
   globalThis.Undo?.mark('screenshot');
   (async()=>{for(const file of files)await attach(file,mention);})();
  });
  const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh this sentence';
  refresh.title='Take this sentence from where the citation key appears in the open Overleaf file';
  refresh.onclick=()=>void globalThis.refreshMentionSentence(mention,index);
  const wipe=document.createElement('button');wipe.type='button';wipe.textContent='Remove all';
  wipe.title='Remove every screenshot from this mention';
  wipe.disabled=!Library.shots(mention).length;
  wipe.onclick=()=>{
   const list=Library.shots(mention);
   if(list.length>1&&!confirm('Remove all '+list.length+' screenshots from this mention?'))return;
   globalThis.Undo?.mark('screenshot removal');
   for(const path of list)pending.delete(path);
   Library.setShots(mention,[]);
   globalThis.draw();setDirty();tell('Screenshots removed from this mention.');
  };
  tools.append(refresh,paste,wipe);

  const shots=document.createElement('div');shots.className='mn-shots';
  thumbs(shots,mention);

  // Dropping an image straight onto the mention.
  card.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();card.classList.add('over');}});
  card.addEventListener('dragleave',e=>{if(!card.contains(e.relatedTarget))card.classList.remove('over');});
  card.addEventListener('drop',e=>{
   const files=[...(e.dataTransfer?.files||[])].filter(f=>f.type.startsWith('image/'));
   if(!files.length)return;
   e.preventDefault();e.stopPropagation();card.classList.remove('over');
   globalThis.Undo?.mark('screenshot');
   (async()=>{for(const file of files)await attach(file,mention);})();
  });

  card.append(head,text,shots,tools);
  return card;
 }

 function draw(){
  const box=$('mentions');if(!box)return;
  const row=currentRow();
  const list=row?Library.mentions(row):[];
  box.replaceChildren();
  box.hidden=!row;
  if(!row)return;
  const head=document.createElement('div');head.className='mn-head';
  const label=document.createElement('span');label.className='small';
  label.textContent=list.length?'This paper is cited '+(list.length+1)+' times':'';
  const add=document.createElement('button');add.type='button';add.className='link';add.textContent='＋ Add mention';
  add.title='Another place this paper is cited: its own sentence and screenshots, same PDF and weblink';
  add.onclick=()=>{
   globalThis.Undo?.mark('mention');
   row.mentions=[...Library.mentions(row),Library.newMention('')];
   globalThis.draw();setDirty();
  };
  head.append(label,add);
  box.append(head);
  if(!list.length){
   const hint=document.createElement('p');hint.className='small';
   hint.textContent='Capture the same citation key somewhere else in the document and it lands here as Mention 2, with its own screenshots and the same PDF and weblink.';
   box.append(hint);
  }
  list.forEach((mention,i)=>box.append(block(row,mention,i)));
  // Forget object URLs for screenshots that are gone.
  const live=new Set((data?.rows||[]).flatMap(r=>r.kind==='section'?[]:Library.allShots(r)));
  for(const [path,url] of urls)if(!live.has(path)){URL.revokeObjectURL(url);urls.delete(path);}
 }
 return {draw};
})();
