// Other places in the document where this same paper is cited. Each mention keeps its own
// sentence and screenshots; the weblink, notes and PDF stay on the entry, because it is one
// paper. Capture selection adds a mention automatically when the citation key already exists.
globalThis.Mentions=(()=>{
 const $=id=>document.getElementById(id);
 const urls=new Map();

 function thumbs(box,item,id){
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
    const live=globalThis.mentionTarget(id);if(!live)return;
    globalThis.Undo?.mark('screenshot removal');
    const list=Library.shots(live);const [gone]=list.splice(i,1);pending.delete(gone);
    Library.setShots(live,list);draw();setDirty();
   };
   const bar=document.createElement('figcaption');bar.className='shot-bar';
   const mover=globalThis.shotMover?.(path,id);if(mover)bar.append(mover);
   figure.append(x);if(bar.childNodes.length)figure.append(bar);box.append(figure);
  });
 }

 // ⌘V / Ctrl+V pastes into the mention you last clicked, wherever the focus ended up: the
 // buttons are rebuilt on every redraw, so a listener on the button alone would be lost.
 let aimed=null;
 function aim(id){aimed=id||null;}
 function aimedMention(){return aimed?globalThis.mentionTarget(aimed):null;}
 document.addEventListener('paste',event=>{
  const mention=aimedMention();if(!mention)return;
  const main=document.getElementById('sentence'),notes=document.getElementById('notes');
  if(document.activeElement===main||document.activeElement===notes)return;   // typing, not filing
  const files=[...(event.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
  if(!files.length)return;
  event.preventDefault();
  globalThis.Undo?.mark('screenshot');
  (async()=>{for(const file of files)await attach(file,aimed);reveal(aimed);})();
 },true);

 function block(row,mention,index){
  // Only the id is held: the library object is replaced on every save or reload.
  const mid=mention.id;
  const now=()=>globalThis.mentionTarget(mid);
  const card=document.createElement('section');card.className='mention';
  const head=document.createElement('div');head.className='mn-head';
  const title=document.createElement('strong');title.textContent='Mention '+(index+2);
  const remove=document.createElement('button');remove.type='button';remove.className='link';remove.textContent='Remove';
  remove.title='Remove this mention and its screenshots from the entry';
  remove.onclick=()=>{
   const live=now(),here=currentRow();if(!live||!here)return;
   if(Library.shots(live).length&&!confirm('Remove this mention and its '+Library.shots(live).length+' screenshot(s)?'))return;
   globalThis.Undo?.mark('mention');
   for(const path of Library.shots(live))pending.delete(path);
   here.mentions=Library.mentions(here).filter(m=>m.id!==mid);
   if(!here.mentions.length)delete here.mentions;
   draw();setDirty();tell('Mention removed.');
  };
  head.append(title,remove);

  const text=document.createElement('textarea');
  text.className='mn-text';text.value=mention.sentence||'';
  text.setAttribute('aria-label','Sentence for mention '+(index+2));
  text.addEventListener('focus',()=>globalThis.Undo?.mark('typing'));
  text.oninput=()=>{const live=now();if(!live)return;live.sentence=text.value;setDirty();};

  const tools=document.createElement('div');tools.className='row';
  const paste=document.createElement('button');paste.type='button';
  paste.textContent=Library.shots(mention).length?'Paste another screenshot':'Paste screenshot';
  paste.title='Click, then press ⌘V / Ctrl+V — or use the file button';
  // A focused editable box is what Chrome reliably delivers a paste to, so each card has a
  // hidden one. Clicking Paste focuses it and also tries the clipboard directly.
  const catcher=document.createElement('div');
  catcher.className='mn-catch';catcher.contentEditable='true';catcher.spellcheck=false;
  catcher.setAttribute('aria-label','Paste a screenshot for mention '+(index+2));
  catcher.addEventListener('paste',event=>{
   const files=[...(event.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
   event.preventDefault();
   if(!files.length){tell('Nothing was pasted: the clipboard holds no image.');return;}
   globalThis.Undo?.mark('screenshot');
   (async()=>{for(const file of files)await attach(file,mid);reveal(mid);})();
  });
  catcher.addEventListener('input',()=>{catcher.textContent='';});
  paste.onclick=async()=>{
   aim(mid);
   catcher.focus();
   tell('Ready for Mention '+(index+2)+' — press ⌘V / Ctrl+V to paste the screenshot.');
   const filed=await globalThis.pasteScreenshotInto(mid,{quiet:true});
   if(filed)reveal(mid);
  };
  const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh this sentence';
  refresh.title='Take this sentence from where the citation key appears in the open Overleaf file';
  refresh.onclick=()=>void globalThis.refreshMentionSentence(mid,index);
  const wipe=document.createElement('button');wipe.type='button';wipe.textContent='Remove all';
  wipe.title='Remove every screenshot from this mention';
  wipe.disabled=!Library.shots(mention).length;
  wipe.onclick=()=>{
   const live=now();if(!live)return;
   const list=Library.shots(live);
   if(list.length>1&&!confirm('Remove all '+list.length+' screenshots from this mention?'))return;
   globalThis.Undo?.mark('screenshot removal');
   for(const path of list)pending.delete(path);
   Library.setShots(live,[]);
   globalThis.draw();setDirty();tell('Screenshots removed from this mention.');
  };
  tools.append(refresh,paste,wipe);

  const shots=document.createElement('div');shots.className='mn-shots';
  thumbs(shots,mention,mid);

  // Dropping an image straight onto the mention.
  card.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();card.classList.add('over');}});
  card.addEventListener('dragleave',e=>{if(!card.contains(e.relatedTarget))card.classList.remove('over');});
  card.addEventListener('drop',e=>{
   const files=[...(e.dataTransfer?.files||[])].filter(f=>f.type.startsWith('image/'));
   if(!files.length)return;
   e.preventDefault();e.stopPropagation();card.classList.remove('over');
   globalThis.Undo?.mark('screenshot');
   (async()=>{for(const file of files)await attach(file,mid);reveal(mid);})();
  });

  card.dataset.id=mention.id;
  card.addEventListener('pointerdown',()=>aim(mid),true);
  card.append(head,text,shots,tools,catcher);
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
  add.title='Capture the next place this paper is cited in the open Overleaf file';
  add.onclick=()=>void globalThis.addNextMention();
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

 // After a screenshot is filed, bring that mention into view and flash it, so a paste never
 // looks as though nothing happened.
 function reveal(id){
  const card=document.querySelector('.mention[data-id="'+id+'"]');if(!card)return;
  card.scrollIntoView({behavior:'smooth',block:'center'});
  card.classList.add('over');setTimeout(()=>card.classList.remove('over'),900);
 }
 return {draw,aim,reveal};
})();
