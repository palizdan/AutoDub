let currentStatus = 'Idle';
let offscreenCreating = null;
let activeStreamId = null;
chrome.storage.local.get(['ladStatus'], (res) => {
  if (res.ladStatus) currentStatus = res.ladStatus;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'STATUS_UPDATE' && typeof message.status === 'string') { currentStatus = message.status; chrome.storage.local.set({ladStatus:currentStatus}); }
  if (message.type === 'SESSION_FAILED') { chrome.storage.local.set({isDubbingEnabled:false}); }
  if (['PLAYER_STATE','PLAYER_SETTINGS','PLAYER_START','PLAYER_STOP'].includes(message.type)) {
    if (sender.id !== chrome.runtime.id || !sender.tab?.url?.startsWith('https://www.youtube.com/')) {sendResponse({ok:false});return;}
    const tab=sender.tab;
    (async()=>{
      const captures=(await chrome.tabCapture.getCapturedTabs()).filter(c=>c.status==='active'||c.status==='pending');
      const own=captures.some(c=>c.tabId===tab.id),other=captures.some(c=>c.tabId!==tab.id);
      if(message.type==='PLAYER_STATE'){
        const settings=await chrome.storage.local.get(['targetLang','backgroundMode','speed','originalVolume','dubVolume']);
        const key=await chrome.storage.local.get(['apiKey']);return {ok:true,active:own,otherActive:other,hasKey:Boolean(key.apiKey),settings};
      }
      if(message.type==='PLAYER_STOP') {if(own){await stopDubbing();await chrome.storage.local.set({isDubbingEnabled:false});}return {ok:own,error:own?'':'No capture in this tab.'};}
      if(other)return {ok:false,error:'Dubbing is active in another tab.'};
      const v=message.settings||{},settings={};
      if(!own && typeof v.targetLang==='string' && /^[a-z]{2,3}(?:-[A-Za-z]{2,8})?$/.test(v.targetLang))settings.targetLang=v.targetLang;
      if(['mix','ambience','duck'].includes(v.backgroundMode))settings.backgroundMode=v.backgroundMode;
      for(const [k,min,max] of [['speed',.85,1.25],['originalVolume',0,100],['dubVolume',0,120]])if(typeof v[k]==='number'&&Number.isFinite(v[k]))settings[k]=Math.max(min,Math.min(max,v[k]));
      await chrome.storage.local.set(settings);
      if(message.type==='PLAYER_SETTINGS'){chrome.runtime.sendMessage({type:'UPDATE_SETTINGS',settings}).catch(()=>{});return {ok:true};}
      if(own)return {ok:true};
      const key=await chrome.storage.local.get(['apiKey']);if(!key.apiKey)return {ok:false,error:'Enter your Gemini API key in the Chrome toolbar.'};
      const ok=await startDubbing(tab);await chrome.storage.local.set({isDubbingEnabled:ok});return {ok,error:ok?'':'Chrome requires you to open AutoDub from the toolbar once. Then try again.'};
    })().then(sendResponse).catch(()=>sendResponse({ok:false,error:'AutoDub could not start this session.'}));return true;
  }
  if (message.type === 'GET_STATUS') {
    sendResponse({ status: currentStatus });
    return true;
  }

  if (message.type === 'TOGGLE_DUBBING') {
    if (message.enabled) {
      startDubbing();
    } else {
      stopDubbing();
    }
  }

  if (message.type === 'SETTINGS_CHANGED') {
    chrome.storage.local.get(['apiKey', 'targetLang', 'model', 'speed', 'backgroundMode', 'originalVolume', 'dubVolume', 'clarity', 'naturalPersian'], (res) => {
      chrome.runtime.sendMessage({
        type: 'UPDATE_SETTINGS',
        settings: res
      }).catch(() => {});
    });
  }


});

async function setStatus(status) {
  currentStatus = status;
  chrome.storage.local.set({ ladStatus: status });
  chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', status }).catch(() => {});
}

async function setupOffscreenDocument() {
  const offscreenUrl = chrome.runtime.getURL('scripts/offscreen.html');
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [offscreenUrl]
  });

  if (existingContexts.length > 0) {
    return;
  }

  if (offscreenCreating) {
    await offscreenCreating;
  } else {
    offscreenCreating = chrome.offscreen.createDocument({
      url: 'scripts/offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Capturing tab audio for translation'
    });
    await offscreenCreating;
    offscreenCreating = null;
  }
}

// Remove global currentSession variable since Service Worker can reset
async function startDubbing(selectedTab) {
  try {
    setStatus('Starting...');
    
    // Get the active tab
    const tab = selectedTab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (!tab) throw new Error('No active tab found');

    let domain = 'unknown';
    try {
      if (tab.url) {
        domain = new URL(tab.url).hostname.replace(/^www\./, '');
      }
    } catch(e) {}

    // Make sure we have setup the offscreen document
    await setupOffscreenDocument();

    // Get stream ID for the active tab
    activeStreamId = await new Promise((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (streamId) => {
        if (chrome.runtime.lastError) {
          return reject(new Error(chrome.runtime.lastError.message));
        }
        resolve(streamId);
      });
    });

    // Send stream ID and settings to offscreen document
    chrome.storage.local.get(['apiKey', 'targetLang', 'model', 'speed', 'backgroundMode', 'originalVolume', 'dubVolume', 'clarity', 'naturalPersian'], (res) => {
      const session = {
        id: crypto.randomUUID(),
        startTime: Date.now(),
        lang: res.targetLang || 'fa',
        domain: domain
      };
      // Persist the current session state
      chrome.storage.local.set({ lad_current_session: session });

      chrome.runtime.sendMessage({
        type: 'START_CAPTURE',
        streamId: activeStreamId,
        settings: res
      }).catch(() => {});
    });

    // Send message to content script to mute the video
    chrome.tabs.sendMessage(tab.id, { type: 'MUTE_VIDEO' }).catch(() => {});

    setStatus('Listening...');
    return true;
  } catch (error) {
    console.error('Error starting dubbing:', error);
    setStatus('Error: ' + error.message);
    return false;
  }
}

async function stopDubbing() {
  setStatus('Idle');
  
  chrome.storage.local.get(['lad_current_session', 'lad_sessions'], (storage) => {
    const session = storage.lad_current_session;
    if (session) {
      const durationSec = Math.floor((Date.now() - session.startTime) / 1000);
      if (durationSec >= 3) {
        session.durationSec = durationSec;
        const sessions = storage.lad_sessions || [];
        sessions.unshift(session);
        if (sessions.length > 2000) sessions.length = 2000;
        chrome.storage.local.set({ lad_sessions: sessions, lad_current_session: null });
      } else {
        chrome.storage.local.remove('lad_current_session');
      }
    }
  });

  // Stop capture in offscreen document
  chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' }).catch(() => {});

  // Send message to content script to unmute the video
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { type: 'UNMUTE_VIDEO' }).catch(() => {});
  }
}
