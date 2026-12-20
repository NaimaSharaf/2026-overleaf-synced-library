// Overleaf Synced Library - floating "Find selection in session" button.
// Select a citation key in Overleaf and this bubble appears under it; clicking it
// opens the side panel and runs the same search as the panel's Find selection in session.
(() => {
 if(window.__oslFindBubble)return;window.__oslFindBubble=true;   // one bubble per frame
 let btn=null,enabled=true;
 console.log('[OSL] find-in-session bubble ready in',location.href);

 chrome.storage.local.get({findBubbleEnabled:true},got=>{enabled=got.findBubbleEnabled!==false;});
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.findBubbleEnabled){enabled=changes.findBubbleEnabled.newValue!==false;if(!enabled)removeBtn();}
 });

 function removeBtn(){if(btn){btn.remove();btn=null;}}

 function selectedText(){
  const sel=window.getSelection();
  if(!sel||sel.isCollapsed)return '';
  return (sel.toString()||'').replace(/\s+/g,' ').trim();
 }

 function showBtn(rect){
  removeBtn();
  btn=document.createElement('button');
  btn.className='osl-find-btn';
  btn.type='button';
  btn.textContent='Find in session';
  btn.title='Copy this citation key and find its entry in the open session';
  // The Overleaf Highlights extension puts its "+ Highlight" bubble in the same spot: sit below it.
  const other=document.querySelector('.olh-add-btn');
  const gap=other?other.getBoundingClientRect().height+14:8;
  btn.style.top=(window.scrollY+rect.bottom+gap)+'px';
  btn.style.left=(window.scrollX+rect.left)+'px';
  // Keep the editor's selection: the panel reads it when the search runs.
  btn.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
  btn.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();
   chrome.runtime.sendMessage({type:'FIND_SELECTION_IN_SESSION'}).catch(()=>{});
   btn.textContent='Searching…';
   btn.classList.add('osl-done');
   setTimeout(removeBtn,900);
  });
  document.body.appendChild(btn);
 }

 document.addEventListener('mouseup',()=>{
  setTimeout(()=>{
   if(!enabled){removeBtn();return;}
   if(!selectedText()){removeBtn();return;}
   const rect=window.getSelection().getRangeAt(0).getBoundingClientRect();
   if(!rect||(rect.width===0&&rect.height===0)){removeBtn();return;}
   showBtn(rect);
  },10);
 },true);

 document.addEventListener('mousedown',e=>{if(btn&&!btn.contains(e.target))removeBtn();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')removeBtn();},true);
})();
