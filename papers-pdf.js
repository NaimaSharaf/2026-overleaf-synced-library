// PDFs for the entries in a library. Each library folder gets a subfolder named
//   <year> Key paper [<Overleaf document title>]
// made as soon as the folder is connected, so PDFs you download yourself can go straight in.
// The PDF button on a captured entry saves the paper open in the current tab (or a file you
// pick) in there, named after the citation key, and lights up once that entry has one.
globalThis.PaperPDF=(()=>{
 const clean=t=>String(t||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/\s+/g,' ').trim();

 // <library folder>_Key papers, e.g. "LipoCatch_Key papers", beside the library's own files.
 // A library copied or renamed into a new folder brings its old "<old name>_Key papers" along;
 // that folder is adopted, so the PDFs already filed stay with their entries.
 let adopted='';
 function defaultName(){return (clean(dir?.name)||'Library')+'_Key papers';}
 function folderName(){return adopted||defaultName();}
 async function findAdopted(){
  adopted='';
  if(!dir)return;
  const wanted=defaultName(),found=[];
  try{
   for await (const [name,handle] of dir.entries())
    if(handle.kind==='directory'&&/_Key papers$/.test(name))found.push(name);
  }catch{return;}
  if(found.includes(wanted))return;        // this library's own folder is already there
  if(found.length===1)adopted=found[0];    // came across with a copy or a rename
 }
 // create:false just looks, so nothing is made in a folder that is only being read.
 async function folder(create=true){
  if(!dir)throw Error('Choose a library folder first.');
  return dir.getDirectoryHandle(folderName(),{create});
 }
 // Called when a library is connected: the folder is there before you need it.
 async function ensure(){
  try{
   await findAdopted();
   await folder(true);
   // An earlier version made "<year> Key paper [document title]"; say so rather than
   // silently leaving two folders side by side.
   for await (const [name,handle] of dir.entries())
    if(handle.kind==='directory'&&/^\d{4} Key paper \[/.test(name)){
     return name;   // reported by the panel once the library is connected
    }
  }catch(error){console.warn('[OSL] PDF folder',error);}
  return '';
 }

 // Named the way the Dakboard extension names a saved PDF:
 //   YYMMDD_Author_Year_keyword_keyword_keyword.pdf
 // The parts come from the citation key, so flerlage2021influenza becomes
 //   261223_Flerlage_2021_influenza.pdf
 const tidy=t=>String(t||'').replace(/[\\/:*?"<>|]+/g,'').replace(/\s+/g,'');
 const yymmdd=d=>String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
 function fileName(row){
  const key=tidy(row.keyword);
  const split=key.match(/^([A-Za-z][A-Za-z'-]*?)(\d{4})(.*)$/);
  const parts=[];
  if(split){
   parts.push(split[1].charAt(0).toUpperCase()+split[1].slice(1),split[2]);
   const rest=split[3].replace(/[_-]+/g,' ').replace(/([a-z\d])([A-Z])/g,'$1 $2').trim();
   parts.push(...rest.split(/\s+/).filter(Boolean).slice(0,3));
  }else if(key)parts.push(key);
  return [yymmdd(new Date()),...parts].filter(Boolean).join('_')+'.pdf';
 }
 // Adding a PDF to an entry that already has one replaces it: the old file is deleted first,
 // so the folder keeps one PDF per entry rather than a trail of _2, _3 copies.
 async function dropOld(into,row){
  if(!row.pdf)return;
  try{await into.removeEntry(row.pdf);}catch(error){if(error.name!=='NotFoundError')throw error;}
  row.pdf='';
 }
 async function freeName(into,name){
  const stem=name.slice(0,-4);
  for(let i=1;i<500;i++){
   const candidate=i>1?stem+'_'+i+'.pdf':name;   // never overwrite, as Dakboard does
   try{await into.getFileHandle(candidate);}catch(error){if(error.name==='NotFoundError')return candidate;throw error;}
  }
  throw Error('Too many files with that name.');
 }
 const isPDF=async blob=>new TextDecoder().decode(await blob.slice(0,1024).arrayBuffer()).includes('%PDF-');

 // The PDF open in the current tab, or — if that tab is not a PDF — one you choose on disk.
 async function fetchPDF(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  let url=null;
  try{
   url=new URL(tab?.url||'');
   if(url.protocol==='chrome-extension:')url=new URL(url.searchParams.get('file')||url.searchParams.get('src'));
   if(!['https:','http:'].includes(url.protocol))url=null;
  }catch{url=null;}
  if(url){
   url.hash='';
   const origin=url.origin+'/*';
   const allowed=await chrome.permissions.contains({origins:[origin]}).catch(()=>false)
    ||await chrome.permissions.request({origins:[origin]}).catch(()=>false);
   if(allowed){
    try{
     const response=await fetch(url.href,{credentials:'include',signal:AbortSignal.timeout(120000)});
     if(response.ok){
      const blob=await response.blob();
      if(await isPDF(blob))return blob;
     }
    }catch{}
   }
  }
  // Nothing usable in the tab: let her pick the PDF she downloaded.
  tell('That tab is not a PDF — choose the PDF file to file with this entry.');
  const [handle]=await showOpenFilePicker({id:'paper-pdf',startIn:'downloads',multiple:false,
   types:[{description:'PDF documents',accept:{'application/pdf':['.pdf']}}]});
  const file=await handle.getFile();
  if(!await isPDF(file))throw Error('That file is not a PDF.');
  return file;
 }

 async function save(row){
  if(!row)return;
  globalThis.Undo?.mark('PDF');
  try{
   const into=await folder(true);
   const blob=await fetchPDF();
   const had=row.pdf;
   await dropOld(into,row);
   const name=await freeName(into,fileName(row));
   await Library.write(into,name,blob);
   row.pdf=name;setDirty();draw();
   tell((had?'Replaced the PDF with ':'Saved ')+name+' in “'+folderName()+'”.');
  }catch(error){
   globalThis.Undo?.cancel();
   tell(error.name==='AbortError'?'PDF not saved.':'Could not save the PDF: '+error.message);
  }
 }
 // Open a PDF already filed with this entry, in a new tab.
 async function open(row){
  try{
   const into=await folder(false);
   const file=await (await into.getFileHandle(row.pdf)).getFile();
   const url=URL.createObjectURL(file);
   await chrome.tabs.create({url});
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(error){
   if(error.name==='NotFoundError'){
    // The file is gone (deleted, or left behind when the library folder was copied).
    delete row.pdf;setDirty();draw();
    tell('“'+(row.keyword||'this entry')+'” has no PDF in “'+folderName()+'” any more — the button is clear again, so you can file one.');
    return;
   }
   tell('Could not open the PDF: '+error.message);
  }
 }
 // A PDF dragged onto the drop box, or chosen with the file picker.
 async function attach(row,file){
  if(!row){tell('Select an entry first.');return;}
  if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){tell('That file is not a PDF.');return;}
  globalThis.Undo?.mark('PDF');
  try{
   if(!await isPDF(file))throw Error('That file is not a PDF.');
   const into=await folder(true);
   const had=row.pdf;
   await dropOld(into,row);
   const name=await freeName(into,fileName(row));
   await Library.write(into,name,file);
   row.pdf=name;setDirty();draw();
   tell((had?'Replaced '+had+' with ':'Filed '+file.name+' as ')+name+' in \u201c'+folderName()+'\u201d.');
  }catch(error){globalThis.Undo?.cancel();tell('Could not file the PDF: '+error.message);}
 }
 async function pick(row){
  try{
   const [handle]=await showOpenFilePicker({id:'paper-pdf',startIn:'downloads',multiple:false,
    types:[{description:'PDF documents',accept:{'application/pdf':['.pdf']}}]});
   await attach(row,await handle.getFile());
  }catch(error){if(error.name!=='AbortError')tell(error.message);}
 }
 // The drop box under the Weblink row, for the entry being edited.
 function refreshDrop(){
  const box=document.getElementById('pdf-drop');if(!box)return;
  const row=currentRow();
  box.hidden=!row;
  if(!row)return;
  box.classList.toggle('filed',!!row.pdf);
  box.textContent=row.pdf?'\u2713 '+row.pdf+' — click to open, or drop another PDF to replace it':'Drop a PDF here to file it with this entry, or click to choose one';
 }
 return {ensure,folderName,save,open,attach,pick,refreshDrop};
})();
