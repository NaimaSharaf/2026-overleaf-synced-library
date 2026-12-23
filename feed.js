// Running list of everything captured in this library, newest first — the same row layout as
// the Dakboard captured-papers table: read toggle, screenshot, citation key with its heading,
// sentence, link and date, and a note you can type straight into.
globalThis.Feed=(()=>{
 const $=id=>document.getElementById(id);
 const urls=new Map();          // images/… → object URL, reused between redraws
 const wanted=new Set();        // paths already being loaded
 let query='';

 const esc=t=>String(t??'');
 const host=link=>{try{return new URL(link).hostname.replace(/^www\./,'');}catch{return '';}};
 const dateStr=ms=>ms?new Date(ms).toLocaleDateString([],{month:'short',day:'numeric',year:'numeric'}):'';

 // The heading an entry sits under, used as its badge.
 function headings(){
  const map=new Map();let head='';
  for(const row of data?.rows||[]){
   if(row.kind==='section'){head=row.title?.trim()||'';continue;}
   map.set(row.id,head);
  }
  return map;
 }
 function entries(){
  const rows=(data?.rows||[]).filter(r=>r.kind!=='section');
  const q=query.toLowerCase();
  const matched=q?rows.filter(r=>[r.keyword,r.sentence,r.link,r.notes].join(' ').toLowerCase().includes(q)):rows;
  return matched.slice().sort((a,b)=>(b.added||0)-(a.added||0));
 }
 async function thumb(img,path){
  if(urls.has(path)){img.src=urls.get(path);return;}
  if(wanted.has(path))return;
  wanted.add(path);
  try{const url=URL.createObjectURL(await Library.image(dir,path,pending));urls.set(path,url);img.src=url;}
  catch{img.replaceWith(noShot());}
  finally{wanted.delete(path);}
 }
 function noShot(){const d=document.createElement('div');d.className='noshot';d.textContent='no shot';return d;}

 function card(row,head){
  const el=document.createElement('article');
  el.className='fd-row'+(row.read?' read':'')+(row.id===current?' on':'');
  el.dataset.id=row.id;

  const readBtn=document.createElement('button');
  readBtn.type='button';readBtn.className='fd-read';
  readBtn.textContent=row.read?'✓ Read':'○ Unread';
  readBtn.title=row.read?'Read — click to mark unread':'Unread — click to mark read';
  readBtn.onclick=e=>{e.stopPropagation();globalThis.Undo?.mark(row.read?'unread change':'read change');row.read=!row.read;setDirty();draw();};

  const shot=document.createElement('div');shot.className='fd-shot';
  const paths=Library.shots(row);
  // Prefer the page shot taken by Capture weblink; fall back to the first screenshot.
 const preview=paths.includes(row.pageShot)?row.pageShot:paths[0];
 if(preview){const img=document.createElement('img');img.alt='Screenshot for '+(row.keyword||'this entry');img.title='Open this entry';shot.append(img);void thumb(img,preview);}
  else shot.append(noShot());

  const body=document.createElement('div');body.className='fd-body';
  const title=document.createElement('div');title.className='fd-cite';
  title.textContent=row.keyword||'No citation yet';
  if(head){const badge=document.createElement('span');badge.className='fd-badge';badge.textContent=head;title.append(badge);}
  const sentence=document.createElement('div');sentence.className='fd-text';sentence.textContent=esc(row.sentence);
  const meta=document.createElement('div');meta.className='fd-meta';
  if(row.link){const a=document.createElement('a');a.href=row.link;a.target='_blank';a.rel='noopener';a.textContent='↗ '+host(row.link);a.onclick=e=>e.stopPropagation();meta.append(a);}
  const when=document.createElement('span');when.className='fd-date';
  when.textContent=(row.link?' · ':'')+dateStr(row.added);meta.append(when);
  if(paths.length>1){const n=document.createElement('span');n.className='fd-date';n.textContent=' · '+paths.length+' screenshots';meta.append(n);}
  const mentions=Library.mentions(row).length;
  if(mentions){const n=document.createElement('span');n.className='fd-date';n.textContent=' · cited '+(mentions+1)+' times';meta.append(n);}

  // Note: type straight into it, saved on the entry like the Notes box above.
  const note=document.createElement('div');note.className='fd-note';note.dataset.ph='Add a note…';
  note.contentEditable='plaintext-only';note.spellcheck=false;note.textContent=row.notes||'';
  note.onclick=e=>e.stopPropagation();
  note.onblur=()=>{const v=note.textContent.trim();if(v!==(row.notes||'')){globalThis.Undo?.mark('note change');row.notes=v;setDirty();if(row.id===current)$('notes').value=v;}};
  note.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();note.blur();}if(e.key==='Escape'){note.textContent=row.notes||'';note.blur();}};

  body.append(title,sentence,meta,note);

  const acts=document.createElement('div');acts.className='fd-acts';
  const open=document.createElement('button');open.type='button';open.className='fd-go';open.textContent='→';
  open.title='Edit this entry above';open.onclick=e=>{e.stopPropagation();select(row);};
  const del=document.createElement('button');del.type='button';del.className='fd-x';del.textContent='×';
  del.title='Remove this entry from the library';
  del.onclick=e=>{
   e.stopPropagation();
   if(!confirm('Remove "'+(row.keyword||'this entry')+'" and its screenshots from the library?'))return;
   globalThis.Undo?.mark('entry removal');
   for(const path of Library.shots(row))pending.delete(path);
   data.rows=data.rows.filter(r=>r.id!==row.id);
   if(current===row.id)current=null;
   setDirty();draw();tell('Entry removed.');
  };
  acts.append(open,del);

  // PDF: save the paper into the library's PDF folder, or open the one already filed.
  const pdfBtn=document.createElement('button');
  pdfBtn.type='button';pdfBtn.className='fd-pdf'+(row.pdf?' on':'');
  pdfBtn.textContent=row.pdf?'✓ PDF':'PDF';
  pdfBtn.title=row.pdf?'Open '+row.pdf:'Save this paper\u2019s PDF into the library folder';
  pdfBtn.onclick=e=>{e.stopPropagation();row.pdf?globalThis.PaperPDF.open(row):globalThis.PaperPDF.save(row);};

  const left=document.createElement('div');left.className='fd-left';left.append(shot,readBtn,pdfBtn);
  el.append(left,body,acts);
  el.onclick=()=>select(row);
  return el;
 }
 function select(row){globalThis.selectEntry(row.id);}

 function draw(){
  const list=$('feed');if(!list)return;
  const head=headings(),rows=entries();
  list.replaceChildren(...rows.map(row=>card(row,head.get(row.id)||'')));
  $('feed-empty').hidden=rows.length>0;
  $('feed-empty').textContent=query?'Nothing matches "'+query+'".':'Nothing captured yet. Capture a selection or a weblink and it appears here.';
  $('feed-count').textContent=rows.length?rows.length+(rows.length===1?' entry':' entries'):'';
  // Drop object URLs for screenshots no longer in the library.
  const live=new Set((data?.rows||[]).flatMap(r=>r.kind==='section'?[]:Library.shots(r)));
  for(const [path,url] of urls)if(!live.has(path)){URL.revokeObjectURL(url);urls.delete(path);}
 }

 document.addEventListener('DOMContentLoaded',()=>{
  $('feed-search').addEventListener('input',e=>{query=e.target.value.trim();draw();});
 });
 return {draw};
})();
