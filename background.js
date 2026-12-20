chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error);

// Right-click the extension icon → Open Paper City (it lives in paper-city/ inside this extension)
chrome.runtime.onInstalled.addListener(()=>chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'open-paper-city',title:'Open Paper City',contexts:['action']})));
chrome.contextMenus.onClicked.addListener(info=>{if(info.menuItemId==='open-paper-city')chrome.tabs.create({url:chrome.runtime.getURL('paper-city/city.html')});});

// Floating "Find in session" bubble on Overleaf: open the side panel and run the search there.
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type!=='FIND_SELECTION_IN_SESSION')return;
 chrome.storage.local.set({pendingFindSelection:Date.now()},()=>{
  if(sender.tab&&chrome.sidePanel.open)chrome.sidePanel.open({windowId:sender.tab.windowId}).catch(()=>{});
  chrome.runtime.sendMessage({type:'RUN_FIND_SELECTION'}).catch(()=>{});
  reply({ok:true});
 });
 return true;
});
