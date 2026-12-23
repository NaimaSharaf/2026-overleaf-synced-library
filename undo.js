// Undo for the capture panel. Before anything that changes the library, mark() stores a copy
// of the whole library (rows, screenshots waiting to be written, and which entry is current).
// Undo puts the most recent copy back and saves it like any other change, so the viewer and
// Paper City follow along. Text you type in the boxes is marked once per visit to that box.
globalThis.Undo=(()=>{
 const $=id=>document.getElementById(id);
 const LIMIT=40;
 const stack=[];

 function refresh(){
  const btn=$('undo');if(!btn)return;
  const last=stack[stack.length-1];
  btn.disabled=!last||!data;
  btn.title=last?'Undo '+last.label+' (⌘Z / Ctrl+Z)':'Nothing to undo yet';
  btn.textContent=last?'↶ Undo '+last.label:'↶ Undo';
 }
 // label: short, lowercase, e.g. "entry removal" — shown on the button.
 function mark(label){
  if(!data)return;
  stack.push({label,rows:structuredClone(data.rows),name:data.name,datapoints:structuredClone(data.datapoints||[]),shots:new Map(pending),current});
  if(stack.length>LIMIT)stack.shift();
  refresh();
 }
 // Drop the newest mark, for an action that asked for one and then did nothing.
 function cancel(){stack.pop();refresh();}

 function undo(){
  const step=stack.pop();
  if(!step||!data){refresh();return;}
  data.rows=step.rows;data.name=step.name;data.datapoints=step.datapoints;
  pending=step.shots;
  current=step.current;
  setDirty();draw();
  tell('Undid '+step.label+'.');
  refresh();
 }

 document.addEventListener('DOMContentLoaded',()=>{
  $('undo').onclick=undo;
  refresh();
 });
 // ⌘Z / Ctrl+Z, except while typing in a box (there the browser's own undo is more useful).
 document.addEventListener('keydown',e=>{
  if(!(e.key==='z'&&(e.metaKey||e.ctrlKey))||e.shiftKey)return;
  const el=document.activeElement;
  if(el&&(el.tagName==='TEXTAREA'||el.tagName==='INPUT'||el.isContentEditable))return;
  e.preventDefault();undo();
 });
 return {mark,cancel,refresh,undo};
})();
