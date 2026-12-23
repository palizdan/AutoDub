// scripts/offscreen.js — Audio capture & playback architecture

let stream = null;
let captureCtx = null;     // AudioContext for CAPTURE (native sample rate)
let playbackCtx = null;    // AudioContext for PLAYBACK (24kHz)
let monitorGain = null;
let monitorMix = null, monitorAmbience = null;
let dubActiveUntil=0;
let cleanupCapture = null;
let dubGain = null, highpass = null, presence = null, limiter = null;
let drainTimer = null, lastPacket = 0, lastQueueWarning = 0;
let sound = {speed:1, backgroundMode:'mix', originalVolume:0, dubVolume:100, clarity:true};
function monitorTarget(settings,dubSpeaking) {
  const volume=settings.originalVolume/100;
  return settings.backgroundMode==='duck' && dubSpeaking ? volume*.18 : volume;
}
function setMonitor() {
  if(!monitorGain || !captureCtx)return;
  const t=captureCtx.currentTime;
  monitorGain.gain.setTargetAtTime(monitorTarget(sound,!!playbackCtx && playbackCtx.currentTime<dubActiveUntil),t,.055);
  if(monitorMix && monitorAmbience){
    const focus=sound.backgroundMode==='ambience';
    monitorMix.gain.setTargetAtTime(focus?0:1,t,.03);
    monitorAmbience.gain.setTargetAtTime(focus?1:0,t,.03);
  }
}
// Live mid/side matrix: dialogue is often centered. Keep stereo difference,
// and retain bass / high-frequency center plus 8% mid band for effects.
function setupMonitor(source,ctx) {
  monitorGain=ctx.createGain(); monitorGain.gain.value=sound.originalVolume/100;
  monitorMix=ctx.createGain();monitorMix.gain.value=sound.backgroundMode==='ambience'?0:1;
  monitorAmbience=ctx.createGain();monitorAmbience.gain.value=sound.backgroundMode==='ambience'?1:0;
  source.connect(monitorMix); monitorMix.connect(monitorGain);
  const split=ctx.createChannelSplitter(2), merge=ctx.createChannelMerger(2);
  // Upmix mono first, so it remains in the center rather than appearing as a side channel.
  const stereo=ctx.createGain(); stereo.channelCount=2;stereo.channelCountMode='explicit';stereo.channelInterpretation='speakers';source.connect(stereo);stereo.connect(split);
  const mid=ctx.createGain(),side=ctx.createGain();
  function route(from,to,channel,gain){const n=ctx.createGain();n.gain.value=gain;from.connect(n,channel);n.connect(to);}
  route(split,mid,0,.5);route(split,mid,1,.5);route(split,side,0,.5);route(split,side,1,-.5);
  const low=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=170;low.Q.value=.707;
  const high=ctx.createBiquadFilter();high.type='highpass';high.frequency.value=6300;high.Q.value=.707;
  const keptCenter=ctx.createGain(),centerBleed=ctx.createGain();centerBleed.gain.value=.08;
  mid.connect(low);mid.connect(high);mid.connect(centerBleed);low.connect(keptCenter);high.connect(keptCenter);centerBleed.connect(keptCenter);
  const left=ctx.createGain(),right=ctx.createGain(),negative=ctx.createGain();negative.gain.value=-1;
  keptCenter.connect(left);keptCenter.connect(right);side.connect(left);side.connect(negative);negative.connect(right);
  left.connect(merge,0,0);right.connect(merge,0,1);merge.connect(monitorAmbience);monitorAmbience.connect(monitorGain);monitorGain.connect(ctx.destination);
}

function applySound(settings={}) {
  for (const [k,min,max] of [['speed',.85,1.25],['originalVolume',0,100],['dubVolume',0,120]]) {
    if(typeof settings[k]==='number' && Number.isFinite(settings[k])) sound[k]=Math.max(min,Math.min(max,settings[k]));
  }
  if(['mix','ambience','duck'].includes(settings.backgroundMode))sound.backgroundMode=settings.backgroundMode;
  if(typeof settings.clarity==='boolean') sound.clarity=settings.clarity;
  setMonitor();
  if(dubGain && playbackCtx) {
    dubGain.gain.setTargetAtTime(sound.dubVolume/100,playbackCtx.currentTime,.025);
    highpass.frequency.setTargetAtTime(sound.clarity?85:10,playbackCtx.currentTime,.025);
    presence.gain.setTargetAtTime(sound.clarity?2:0,playbackCtx.currentTime,.025);
    limiter.threshold.setTargetAtTime(sound.clarity?-19:0,playbackCtx.currentTime,.025);
  }
}

// Playback state (gapless scheduling)
let scheduledSources = [];
let scheduledOutputEndTime = 0;
let startedPlaying = false;
let queuedPcm = [];
let queuedSamples = 0;
let playbackSampleRate = 24000;

const CHUNK_MS = 100;        // 100ms chunks
const TARGET_RATE = 16000;   // Gemini expects 16kHz input
const BUFFER_BEFORE_PLAY_MS = 180;  // buffer 180ms before playing

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_CAPTURE') {
    if (message.settings && window.geminiService) {
      window.geminiService.updateSettings(message.settings);
    }
    applySound(message.settings);
    startCapture(message.streamId);
  } else if (message.type === 'STOP_CAPTURE') {
    stopCapture();
  } else if (message.type === 'UPDATE_SETTINGS') {
    applySound(message.settings);
    if (message.settings && window.geminiService) {
      window.geminiService.updateSettings(message.settings);
    }
  }
});

// ─── Base64 helpers ─────────────────────────────────────────
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 32768;
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    const slice = bytes.subarray(offset, offset + CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64) {
  const str = atob(b64);
  const buf = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) buf[i] = str.charCodeAt(i);
  return buf.buffer;
}

// ─── Resample Float32 from srcRate to dstRate ──────────────────
// Preserve fractional sample position across worklet blocks, including 44.1 kHz.
function makeResampler(srcRate,dstRate){
  const step=srcRate/dstRate;
  let phase=0,sum=0;
  return input=>{
    if(srcRate===dstRate)return input;
    const out=[];
    for(let i=0;i<input.length;i++){
      let remaining=1;
      while(remaining>1e-8){const used=Math.min(remaining,step-phase);sum+=input[i]*used;phase+=used;remaining-=used;if(phase>=step-1e-8){out.push(sum/step);phase=0;sum=0;}}
    }
    return Float32Array.from(out);
  };
}

// ─── Float32 → Int16 PCM ──────────────────────────────────────
function float32ToInt16(float32) {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 32768 : s * 32767;
  }
  return int16.buffer;
}

// ─── CAPTURE: Grab tab audio, resample, send to Gemini ──────────
async function startCapture(streamId) {
  try {
    log('Starting capture...');
    
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      },
      video: false
    });

    // Create capture AudioContext at NATIVE sample rate
    captureCtx = new AudioContext();
    const source = captureCtx.createMediaStreamSource(stream);
    
    // Monitor gain: let user hear original audio at low volume
    setupMonitor(source,captureCtx);

    // PCM capture: resample to 16kHz and chunk into 100ms buffers
    const chunkSize = Math.floor(TARGET_RATE * CHUNK_MS / 1000); // 1600 samples per chunk
    let accumulator = new Float32Array(0);
    const convertRate=makeResampler(captureCtx.sampleRate,TARGET_RATE);

    const processCapturedAudio = (float32Data) => {
      // Resample from native rate to 16kHz
      const resampled = convertRate(float32Data);
      
      // Accumulate
      const newBuf = new Float32Array(accumulator.length + resampled.length);
      newBuf.set(accumulator, 0);
      newBuf.set(resampled, accumulator.length);
      accumulator = newBuf;
      
      // Emit full chunks
      while (accumulator.length >= chunkSize) {
        const chunk = accumulator.slice(0, chunkSize);
        accumulator = accumulator.slice(chunkSize);
        
        const int16Buf = float32ToInt16(chunk);
        const b64 = arrayBufferToBase64(int16Buf);
        if (window.geminiService) {
          window.geminiService.sendAudio(b64);
        }
      }
    };

    // Try AudioWorklet first, fall back to ScriptProcessor
    let cleanupFn;
    if ('audioWorklet' in captureCtx) {
      try {
        await captureCtx.audioWorklet.addModule('pcm-processor.js');
        const workletNode = new AudioWorkletNode(captureCtx, 'pcm-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1]
        });
        workletNode.port.onmessage = (e) => {
          // pcm-processor sends Float32 channel data
          processCapturedAudio(new Float32Array(e.data));
        };
        // Connect: source → worklet → silence (gain=0 → destination)
        const silenceGain = captureCtx.createGain();
        silenceGain.gain.value = 0;
        source.connect(workletNode);
        workletNode.connect(silenceGain);
        silenceGain.connect(captureCtx.destination);
        cleanupFn = () => { workletNode.port.close(); workletNode.disconnect(); silenceGain.disconnect(); };
      } catch (e) {
        log('AudioWorklet failed, using ScriptProcessor: ' + e.message);
        const scriptNode = captureCtx.createScriptProcessor(4096, 1, 1);
        scriptNode.onaudioprocess = (event) => {
          processCapturedAudio(event.inputBuffer.getChannelData(0));
        };
        const silenceGain = captureCtx.createGain();
        silenceGain.gain.value = 0;
        source.connect(scriptNode);
        scriptNode.connect(silenceGain);
        silenceGain.connect(captureCtx.destination);
        cleanupFn = () => { scriptNode.disconnect(); silenceGain.disconnect(); };
      }
    } else {
      const scriptNode = captureCtx.createScriptProcessor(4096, 1, 1);
      scriptNode.onaudioprocess = (event) => {
        processCapturedAudio(event.inputBuffer.getChannelData(0));
      };
      const silenceGain = captureCtx.createGain();
      silenceGain.gain.value = 0;
      source.connect(scriptNode);
      scriptNode.connect(silenceGain);
      silenceGain.connect(captureCtx.destination);
      cleanupFn = () => { scriptNode.disconnect(); silenceGain.disconnect(); };
    }
    cleanupCapture = cleanupFn;

    if (captureCtx.state === 'suspended') await captureCtx.resume();

    // Create PLAYBACK AudioContext at 24kHz
    playbackCtx = new AudioContext({ sampleRate: 24000 });
    if (playbackCtx.state === 'suspended') await playbackCtx.resume();
    resetPlaybackState();
    highpass=playbackCtx.createBiquadFilter(); highpass.type='highpass'; highpass.frequency.value=sound.clarity?85:10;
    presence=playbackCtx.createBiquadFilter(); presence.type='peaking'; presence.frequency.value=2700; presence.Q.value=.85; presence.gain.value=sound.clarity?2:0;
    limiter=playbackCtx.createDynamicsCompressor(); limiter.threshold.value=sound.clarity?-19:0; limiter.knee.value=16; limiter.ratio.value=2.5; limiter.attack.value=.012; limiter.release.value=.15;
    dubGain=playbackCtx.createGain(); dubGain.gain.value=sound.dubVolume/100;
    highpass.connect(presence); presence.connect(limiter); limiter.connect(dubGain); dubGain.connect(playbackCtx.destination);
    drainTimer=setInterval(()=> { setMonitor(); if(playbackCtx && queuedSamples && Date.now()-lastPacket>350) {startedPlaying=true;drainQueue(true);} else if(startedPlaying)drainQueue(); },60);

    // Connect Gemini
    if (window.geminiService) {
      window.geminiService.onAudioData = onGeminiAudio;
      window.geminiService.onError = (err) => { stopCapture(); log('Error: ' + err.message); chrome.runtime.sendMessage({type:'SESSION_FAILED'}).catch(()=>{}); };
      window.geminiService.onStatus = (status) => { log(status); };
      window.geminiService.connect();
    }

    log('Capture started OK');
  } catch (error) {
    stopCapture(); log('Capture Error: ' + error.message); chrome.runtime.sendMessage({type:'SESSION_FAILED'}).catch(()=>{});
  }
}

// ─── PLAYBACK: Gapless scheduling ─────────────────────────────────
function resetPlaybackState() {
  stopScheduledSources();
  queuedPcm = [];
  queuedSamples = 0;
  startedPlaying = false;
  scheduledOutputEndTime = 0;
}

function onGeminiAudio(base64Data, sampleRate) {
  if (!playbackCtx) return;
  if (playbackCtx.state === 'suspended') playbackCtx.resume();

  const pcmBuf = base64ToArrayBuffer(base64Data);
  if (pcmBuf.byteLength < 2) return;

  if (sampleRate > 0) playbackSampleRate = sampleRate;
  lastPacket = Date.now();
  
  const numSamples = pcmBuf.byteLength / 2;
  queuedPcm.push(pcmBuf.slice(0));  // copy
  queuedSamples += numSamples;

  // Preserve speech instead of silently dropping words at 700 ms. Warn if
  // the user chooses a pace that cannot keep up. Pause video to catch up.
  const delay=queuedSamples/playbackSampleRate;
  if (delay>8 && Date.now()-lastQueueWarning>4000) {lastQueueWarning=Date.now();log('Dub lag: '+Math.round(delay)+'s — pause video or increase speed');}
  if (delay>45) { stopCapture(); log('Error: dub queue exceeded 45 seconds. Stopped to avoid accumulating audio.'); chrome.runtime.sendMessage({type:'SESSION_FAILED'}).catch(()=>{}); return; }

  // Wait for enough data before starting playback
  const bufferedMs = (queuedSamples / playbackSampleRate) * 1000;
  if (!startedPlaying) {
    if (bufferedMs < BUFFER_BEFORE_PLAY_MS) return;
    startedPlaying = true;
    log('Playback started');
  }

  drainQueue();
}

function drainQueue(flush=false) {
  if (!playbackCtx || !startedPlaying) return;
  const minChunkSamples = Math.max(1, Math.floor(playbackSampleRate * (sound.speed === 1 ? 80 : 240) / 1000));
  while (queuedSamples > 0) {
    const aheadMs = (scheduledOutputEndTime - playbackCtx.currentTime) * 1000;
    if (aheadMs >= 520) break;
    if (!flush && queuedSamples < minChunkSamples) break;
    const take = Math.min(minChunkSamples,queuedSamples);
    const pcmBuffer=takeQueuedSamples(take);
    if(!pcmBuffer)break;
    scheduleGapless(pcmBuffer);
  }
}

function takeQueuedSamples(count) {
  if (count <= 0 || queuedSamples < count) {
    if (queuedSamples <= 0) return null;
    count = queuedSamples;
  }
  const out = new Int16Array(count);
  let written = 0;
  while (written < count && queuedPcm.length > 0) {
    const src = new Int16Array(queuedPcm[0]);
    const need = count - written;
    if (src.length <= need) {
      out.set(src, written);
      written += src.length;
      queuedPcm.shift();
    } else {
      out.set(src.subarray(0, need), written);
      const remaining = src.subarray(need);
      queuedPcm[0] = remaining.buffer.slice(remaining.byteOffset, remaining.byteOffset + remaining.byteLength);
      written += need;
    }
  }
  queuedSamples -= written;
  return out.buffer;
}

function scheduleGapless(int16Buffer) {
  if (!playbackCtx) return;

  // Convert Int16 PCM to AudioBuffer
  const samples = stretchSpeech(new Int16Array(int16Buffer),sound.speed,playbackSampleRate);
  const audioBuffer = playbackCtx.createBuffer(1, samples.length, playbackSampleRate);
  const channelData = audioBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    channelData[i] = samples[i] / 32768;
  }

  const sourceNode = playbackCtx.createBufferSource();
  const gainNode = playbackCtx.createGain();
  sourceNode.buffer = audioBuffer;
  sourceNode.connect(gainNode);
  gainNode.connect(highpass || playbackCtx.destination);

  const now = playbackCtx.currentTime;
  const startAt = scheduledOutputEndTime > now + 0.02
    ? scheduledOutputEndTime
    : now + 0.02;

  // Fade in if starting fresh
  if (scheduledOutputEndTime <= now) {
    gainNode.gain.setValueAtTime(0, startAt);
    gainNode.gain.linearRampToValueAtTime(1, startAt + Math.min(0.012, audioBuffer.duration / 2));
  } else {
    gainNode.gain.setValueAtTime(1, startAt);
  }

  sourceNode.start(startAt);
  scheduledOutputEndTime = startAt + audioBuffer.duration;
  // Duck by actual translated speech energy, not by whether the model is connected.
  let energy=0;for(let i=0;i<samples.length;i+=8){let v=samples[i]/32768;energy+=v*v;}
  if(Math.sqrt(energy/Math.max(1,Math.ceil(samples.length/8)))>.012){dubActiveUntil=scheduledOutputEndTime+.20;setMonitor();}
  scheduledSources.push(sourceNode);

  sourceNode.onended = () => {
    scheduledSources = scheduledSources.filter(s => s !== sourceNode);
    sourceNode.disconnect();
    gainNode.disconnect();
    drainQueue();
  };
}

function stopScheduledSources() {
  for (const s of scheduledSources) {
    try { s.stop(); } catch (e) {}
  }
  scheduledSources = [];
}

// ─── STOP ─────────────────────────────────────────────────────────
function stopCapture() {
  if (drainTimer) { clearInterval(drainTimer); drainTimer=null; }
  if (window.geminiService) window.geminiService.disconnect();
  if (cleanupCapture) { cleanupCapture(); cleanupCapture = null; }
  if (monitorGain) { monitorGain.disconnect(); monitorGain = null; }
  monitorMix=null;monitorAmbience=null;dubActiveUntil=0;
  stopScheduledSources();
  if (captureCtx) { captureCtx.close(); captureCtx = null; }
  if (playbackCtx) { playbackCtx.close(); playbackCtx = null; }
  dubGain=highpass=presence=limiter=null;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  resetPlaybackState();
}

// ─── LOGGING ──────────────────────────────────────────────────────
function log(msg) {
  console.log('[LAD]', msg);
  chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', status: msg }).catch(() => {});
}
