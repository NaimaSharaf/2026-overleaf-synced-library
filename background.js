chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error);

// Right-click the extension icon → Open Paper City (it lives in paper-city/ inside this extension)
chrome.runtime.onInstalled.addListener(()=>chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'open-paper-city',title:'Open Paper City',contexts:['action']})));
chrome.contextMenus.onClicked.addListener(info=>{if(info.menuItemId==='open-paper-city')chrome.tabs.create({url:chrome.runtime.getURL('paper-city/city.html')});});

// Floating buttons on the Overleaf page: open the side panel and run the chosen action there.
const PAGE_ACTIONS={
 FIND_SELECTION_IN_SESSION:{flag:'pendingFindSelection',run:'RUN_FIND_SELECTION'},
 CAPTURE_SELECTION_FROM_PAGE:{flag:'pendingCaptureSelection',run:'RUN_CAPTURE_SELECTION'}
};
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 const action=PAGE_ACTIONS[message?.type];if(!action)return;
 chrome.storage.local.set({[action.flag]:Date.now()},()=>{
  if(sender.tab&&chrome.sidePanel.open)chrome.sidePanel.open({windowId:sender.tab.windowId}).catch(()=>{});
  chrome.runtime.sendMessage({type:action.run}).catch(()=>{});
  reply({ok:true});
 });
 return true;
});
