'use strict';
// Library upkeep: compact the change journal (saves get slower as it grows) and
// delete screenshots in images/ that no entry or data point refers to any more.
(()=>{
 const $=id=>document.getElementById(id);
 const stamp=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');
  return String(d.getFullYear()).slice(2)+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes());};
 const mb=bytes=>(bytes/1048576).toFixed(bytes<10485760?1:0)+' MB';

 // Nothing is rewritten until the edits in memory have reached disk.
 async function settle(){
  if(!dir)throw Error('Choose a library folder first.');
  if(typeof commit==='function')commit();
  if(dirty&&sync){tell('Saving before tidying up…');await flush();}
  if(dirty)throw Error('Changes could not be saved; nothing was changed on disk.');
  if(sync?.conflicts.length)throw Error('Resolve the conflicting entries first.');
 }

 const referenced=()=>new Set([
  ...(data?.rows||[]).flatMap(row=>Library.allShots(row)),
  ...(data?.datapoints||[]).flatMap(item=>globalThis.DataPoints?.shots(item)||[])
 ].filter(Boolean));

 // ---- compacting ----
 // Every save appends a file to changes/, and every sync replays the whole journal.
 // Folding it into sync-base.json makes the library start from today instead of from day one.
 $('compact-library').onclick=()=>(async()=>{
  await settle();
  const journal=await dir.getDirectoryHandle('changes',{create:true});
  const names=[];
  for await(const [name,handle] of journal.entries())if(handle.kind==='file'&&name.endsWith('.json'))names.push(name);
  if(!names.length)return tell('Nothing to compact: the change journal is already empty.');
  if(!confirm('Fold '+names.length+' change file'+(names.length===1?'':'s')+' into the library base?\n\n'
   +'Your entries, data points and screenshots stay exactly as they are. The old files are kept in a changes-archive folder you can delete once you are happy.\n\n'
   +'Close the viewer and any other window on this library first.'))return tell('Cancelled. Nothing was changed.');

  tell('Compacting the change journal…');
  const archive=await (await dir.getDirectoryHandle('changes-archive',{create:true})).getDirectoryHandle(stamp(),{create:true});
  for(const name of names){
   const file=await (await journal.getFileHandle(name)).getFile();
   await Library.write(archive,name,file);
  }
  // The base must be written before the journal is cleared, so a failure leaves the library readable.
  await Library.write(dir,'sync-base.json',JSON.stringify({...data,revision:null},null,2));
  for(const name of names)await journal.removeEntry(name);
  await connect(dir);
  tell('Compacted: '+names.length+' change file'+(names.length===1?'':'s')+' folded into the library base '
   +'(copies kept in changes-archive/'+archive.name+', safe to delete). Saving should be quick again.');
 })().catch(e=>tell('Compacting failed: '+e.message));

 // ---- unused screenshots ----
 $('clean-images').onclick=()=>(async()=>{
  await settle();
  let images;try{images=await dir.getDirectoryHandle('images');}catch{return tell('No images folder in this library.');}
  const keep=referenced(),unused=[];let total=0,kept=0,keptBytes=0;
  for await(const [name,handle] of images.entries()){
   if(handle.kind!=='file')continue;
   const file=await handle.getFile();total+=file.size;
   if(keep.has('images/'+name))  {kept++;keptBytes+=file.size;continue;}
   if(pending.has('images/'+name))continue;              // written but not yet referenced
   if(Date.now()-file.lastModified<60000)continue;       // just arrived: leave it alone
   unused.push({name,size:file.size});
  }
  const freed=unused.reduce((sum,f)=>sum+f.size,0);
  if(!unused.length)return tell('Nothing to clean: all '+kept+' screenshot'+(kept===1?'':'s')+' ('+mb(keptBytes)+') are in use.');
  if(!confirm('Delete '+unused.length+' unused screenshot'+(unused.length===1?'':'s')+' ('+mb(freed)+')?\n\n'
   +kept+' screenshot'+(kept===1?' is':'s are')+' still in use and will be kept. This cannot be undone.'))return tell('Cancelled. Nothing was deleted.');
  tell('Deleting unused screenshots…');
  let gone=0;for(const file of unused){await images.removeEntry(file.name);gone++;}
  tell('Deleted '+gone+' unused screenshot'+(gone===1?'':'s')+', freeing '+mb(freed)+'. '+kept+' in use ('+mb(keptBytes)+'), '+mb(total-freed)+' left in images/.');
 })().catch(e=>tell('Cleaning up failed: '+e.message));
})();
