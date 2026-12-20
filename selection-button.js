// Overleaf Synced Library - floating buttons for the current selection.
// Select a citation key in Overleaf and a small bar appears under it: find that key
// in the open session, or capture it as an entry — the same two actions as the side panel.
(() => {
 if(window.__oslFindBubble)return;window.__oslFindBubble=true;   // one bar per frame
 let bar=null,enabled=true;
 console.log('[OSL] selection buttons ready in',location.href);

 const ACTIONS=[
  {label:'Find in session',busy:'Searching…',type:'FIND_SELECTION_IN_SESSION',
   title:'Copy this citation key and find its entry in the open session'},
  {label:'Capture selection',busy:'Capturing…',type:'CAPTURE_SELECTION_FROM_PAGE',
   title:'Capture this selection into the open session, as the panel’s Capture selection button does'}
 ];

 chrome.storage.local.get({findBubbleEnabled:true},got=>{enabled=got.findBubbleEnabled!==false;});
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.findBubbleEnabled){enabled=changes.findBubbleEnabled.newValue!==false;if(!enabled)removeBar();}
 });

 function removeBar(){if(bar){bar.remove();bar=null;}}

 function selectedText(){
  const sel=window.getSelection();
  if(!sel||sel.isCollapsed)return '';
  return (sel.toString()||'').replace(/\s+/g,' ').trim();
 }

 function showBar(rect){
  removeBar();
  bar=document.createElement('div');
  bar.className='osl-bubble';
  // The Overleaf Highlights extension puts its "+ Highlight" bubble in the same spot: sit below it.
  const other=document.querySelector('.olh-add-btn');
  const gap=other?other.getBoundingClientRect().height+14:8;
  bar.style.top=(window.scrollY+rect.bottom+gap)+'px';
  bar.style.left=(window.scrollX+rect.left)+'px';
  // Keep the editor's selection: the panel reads it when the action runs.
  bar.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
  for(const action of ACTIONS){
   const button=document.createElement('button');
   button.className='osl-find-btn';button.type='button';button.textContent=action.label;button.title=action.title;
   button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
   button.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    chrome.runtime.sendMessage({type:action.type}).catch(()=>{});
    button.textContent=action.busy;button.classList.add('osl-done');
    for(const other of bar.querySelectorAll('button'))if(other!==button)other.disabled=true;
    setTimeout(removeBar,900);
   });
   bar.append(button);
  }
  document.body.appendChild(bar);
 }

 document.addEventListener('mouseup',()=>{
  setTimeout(()=>{
   if(!enabled){removeBar();return;}
   if(!selectedText()){removeBar();return;}
   const rect=window.getSelection().getRangeAt(0).getBoundingClientRect();
   if(!rect||(rect.width===0&&rect.height===0)){removeBar();return;}
   showBar(rect);
  },10);
 },true);

 document.addEventListener('mousedown',e=>{if(bar&&!bar.contains(e.target))removeBar();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')removeBar();},true);
})();
