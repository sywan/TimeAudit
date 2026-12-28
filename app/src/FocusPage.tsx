import React,{useEffect,useRef,useState} from 'react';
import {Bell,BookOpen,Check,Clock3,Maximize2,Minimize2,Pause,Play,RotateCcw,Settings2,Volume2,VolumeX} from 'lucide-react';
import {activityLabel,categories,translate,type Locale} from './i18n';
import {activeEntries,categoryOf,type AuditState,type Entry} from './types';
import {loadTimerSound,saveTimerSound} from './storage';
import {completeTimer,defaultFocusTimer,monotonicRemaining,nextBreak,phaseDuration,timeRemaining,visibleSeconds,type FocusTimerState,type TimerSound} from './focusTimer';
import {schedulePreset,soundLength} from './focusSound';
import './focus.css';

const dateInput=(stamp:number)=>{const d=new Date(stamp),pad=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;};
const bounded=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,Math.round(value)||min));
const soundNames:{id:TimerSound;zh:string;en:string}[]=[{id:'soft',zh:'柔和提示',en:'Soft chime'},{id:'bell',zh:'清亮鈴聲',en:'Clear bell'},{id:'wood',zh:'木質輕敲',en:'Wood tap'},{id:'digital',zh:'數位提示',en:'Digital tone'},{id:'attention',zh:'醒目長鳴',en:'Attention beep'},{id:'custom',zh:'我的音訊檔',en:'My audio file'}];
function notify(locale:Locale,phase:FocusTimerState['phase']){
  try{if('Notification' in window&&Notification.permission==='granted')new Notification(locale==='zh-TW'?'Time Audit 計時結束':'Time Audit timer finished',{body:phase==='focus'?(locale==='zh-TW'?'請確認實際完成的活動。':'Review what you actually did.'):(locale==='zh-TW'?'休息結束，可以開始下一輪。':'Break finished. Ready for another round.')});}catch{/* Some mobile browsers do not support direct notifications. */}
}
export default function FocusPage({audit,locale,sub,entries,onSave}:{audit:AuditState;locale:Locale;sub:string;entries:Entry[];onSave:(entry:Entry)=>void}){
  const zh=locale==='zh-TW',key=`timeAuditFocus:${sub}`;
  const [timer,setTimer]=useState<FocusTimerState>(()=>{try{const saved=JSON.parse(localStorage.getItem(key)??'null');return saved&&typeof saved==='object'?{...defaultFocusTimer(),...saved}:defaultFocusTimer();}catch{return defaultFocusTimer();}});
  const [now,setNow]=useState(()=>performance.now());
  const clockAnchor=useRef<{wallDeadline:number;monoDeadline:number}|null>(null);
  const audioContext=useRef<AudioContext|null>(null);
  const activeSound=useRef<(()=>void)|null>(null);
  const playbackId=useRef(0);
  const previewTimeout=useRef<number|null>(null);
  const [previewing,setPreviewing]=useState<'start'|'end'|null>(null);
  const [audioStatus,setAudioStatus]=useState('');
  const [settingsOpen,setSettingsOpen]=useState(true);
  const [immersive,setImmersive]=useState(false);
  const [notificationPermission,setNotificationPermission]=useState(()=>typeof Notification==='undefined'?'unsupported':Notification.permission);
  const [reviewStart,setReviewStart]=useState(''),[reviewEnd,setReviewEnd]=useState(''),[reviewActivity,setReviewActivity]=useState(''),[reason,setReason]=useState(''),[message,setMessage]=useState('');
  const reviewCard=useRef<HTMLElement|null>(null);
  const previousStatus=useRef(timer.status);
  const previousPhase=useRef(timer.phase);
  const customSounds=useRef<{start:Blob|null;end:Blob|null}>({start:null,end:null});
  const [customSoundNames,setCustomSoundNames]=useState<{start:string;end:string}>({start:'',end:''});
  useEffect(()=>{let live=true;void Promise.all([loadTimerSound(sub,'start'),loadTimerSound(sub,'end')]).then(([start,end])=>{if(live){customSounds.current={start,end};setCustomSoundNames({start:start?'custom':'',end:end?'custom':''});}}).catch(console.warn);return()=>{live=false;};},[sub]);
  useEffect(()=>()=>{activeSound.current?.();if(previewTimeout.current!==null)window.clearTimeout(previewTimeout.current);void audioContext.current?.close();},[]);
  const stopSound=()=>{
    playbackId.current+=1;
    activeSound.current?.();activeSound.current=null;
    if(previewTimeout.current!==null){window.clearTimeout(previewTimeout.current);previewTimeout.current=null;}
    setPreviewing(null);setAudioStatus('');
  };
  const play=async(kind:'start'|'end',preview=false)=>{
    if(!timer.sound&&!preview)return;
    stopSound();
    const request=playbackId.current;
    const style=kind==='start'?timer.startSound:timer.endSound;
    const seconds=soundLength(kind==='start'?timer.startSoundSeconds:timer.endSoundSeconds);
    try{
      if(!window.AudioContext)throw new Error('AudioContext unavailable');
      if(!audioContext.current||audioContext.current.state==='closed')audioContext.current=new window.AudioContext();
      const context=audioContext.current;
      // Request resume inside the button gesture and report a blocked engine promptly.
      let timeoutId:number|undefined;
      try{await Promise.race([context.resume(),new Promise<never>((_,reject)=>{timeoutId=window.setTimeout(()=>reject(new Error('AudioContext resume timed out')),2500);})]);}
      finally{if(timeoutId!==undefined)window.clearTimeout(timeoutId);}
      if(context.state!=='running')throw new Error('AudioContext suspended');
      if(request!==playbackId.current)return;
      const blob=style==='custom'?customSounds.current[kind]:null;
      if(style==='custom'&&!blob)throw new Error('Custom sound missing on this device');
      if(blob){
        const buffer=await context.decodeAudioData(await blob.arrayBuffer());
        if(request!==playbackId.current)return;
        const source=context.createBufferSource(),gain=context.createGain();
        source.buffer=buffer;source.loop=true;gain.gain.value=Math.max(0,Math.min(1,timer.volume));
        source.connect(gain).connect(context.destination);
        source.onended=()=>{source.disconnect();gain.disconnect();};
        source.start(context.currentTime+0.02);source.stop(context.currentTime+seconds+0.02);
        activeSound.current=()=>{try{source.stop();}catch{/* Already finished. */}};
      }else activeSound.current=schedulePreset(context,kind,style,seconds,timer.volume);
      if(preview){
        setPreviewing(kind);
        setAudioStatus(zh?`正在試聽 ${seconds} 秒…`:`Previewing for ${seconds} seconds…`);
        previewTimeout.current=window.setTimeout(()=>{if(request===playbackId.current){setPreviewing(null);setAudioStatus('');activeSound.current=null;}},seconds*1000+100);
      }
    }catch(error){
      if(request===playbackId.current){setPreviewing(null);setAudioStatus(zh?'無法播放。請檢查裝置音量、靜音設定，或重新點「試聽」。':'Could not play. Check device volume and mute settings, then try Preview again.');}
      console.warn('Focus sound playback failed',error);
    }
  };
  const chooseSound=async(kind:'start'|'end',file:File|undefined)=>{if(!file)return;if(!file.type.startsWith('audio/')||file.size>2*1024*1024){setMessage(zh?'請選擇小於 2 MB 的音訊檔。':'Choose an audio file smaller than 2 MB.');return;}await saveTimerSound(sub,kind,file);customSounds.current[kind]=file;setCustomSoundNames(names=>({...names,[kind]:file.name}));change({[kind==='start'?'startSound':'endSound']:'custom'});setMessage(zh?'自訂提示音已儲存在這台裝置。':'Custom sound saved on this device.');};
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(timer));}catch{/* Private mode may block storage. */}},[key,timer]);
  useEffect(()=>{
    if(timer.status!=='running'||timer.deadline===null){clockAnchor.current=null;return;}
    if(clockAnchor.current){clockAnchor.current.monoDeadline+=timer.deadline-clockAnchor.current.wallDeadline;clockAnchor.current.wallDeadline=timer.deadline;}
    else clockAnchor.current={wallDeadline:timer.deadline,monoDeadline:performance.now()+Math.max(0,timer.deadline-Date.now())};
  },[timer.status,timer.deadline]);
  useEffect(()=>{const tick=()=>setNow(performance.now());const id=setInterval(tick,250);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick);};},[]);
  useEffect(()=>{
    const anchor=clockAnchor.current;
    if(timer.status==='running'&&timer.deadline!==null&&anchor&&now>=anchor.monoDeadline){
      const completedAt=Date.now()-Math.max(0,performance.now()-anchor.monoDeadline);
      setTimer(current=>current.status==='running'&&current.deadline===anchor.wallDeadline?completeTimer(current,completedAt):current);
    }
  },[now,timer.status,timer.deadline]);
  useEffect(()=>{if(previousStatus.current==='running'&&((timer.phase==='focus'&&timer.status==='review'&&timer.outcome==='completed')||(previousPhase.current!=='focus'&&timer.status==='ready'))){void play('end');if(timer.vibrate)navigator.vibrate?.([100,70,100]);notify(locale,previousPhase.current);}previousStatus.current=timer.status;previousPhase.current=timer.phase;},[timer.status,timer.outcome,timer.phase,timer.sound,timer.volume,timer.vibrate,locale]);
  useEffect(()=>{if(timer.status==='review'){setImmersive(false);setReviewStart(dateInput(timer.startedAt??Date.now()));setReviewEnd(dateInput(timer.completedAt??Date.now()));setReviewActivity(timer.activityId);requestAnimationFrame(()=>reviewCard.current?.scrollIntoView({block:'start',behavior:'smooth'}));}},[timer.status,timer.startedAt,timer.completedAt,timer.activityId]);
  const remaining=timer.status==='running'&&clockAnchor.current?monotonicRemaining(clockAnchor.current.monoDeadline,now):timeRemaining(timer,Date.now());
  const seconds=visibleSeconds(remaining),display=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  const change=(patch:Partial<FocusTimerState>)=>setTimer(current=>({...current,...patch}));
  const start=()=>{const current=Date.now();setMessage('');setSettingsOpen(false);setImmersive(true);setTimer(s=>({...s,status:'running',startedAt:s.startedAt??current,deadline:current+(s.status==='paused'?s.remainingMs:phaseDuration(s)),remainingMs:s.status==='paused'?s.remainingMs:phaseDuration(s),completedAt:null,outcome:null}));void play('start');};
  const pause=()=>{const left=clockAnchor.current?monotonicRemaining(clockAnchor.current.monoDeadline,performance.now()):timeRemaining(timer,Date.now());setTimer(s=>({...s,status:'paused',remainingMs:left,deadline:null}));};
  const stop=()=>{const left=clockAnchor.current?monotonicRemaining(clockAnchor.current.monoDeadline,performance.now()):timeRemaining(timer,Date.now());setTimer(s=>s.phase==='focus'&&s.startedAt?{...s,status:'review',deadline:null,remainingMs:left,completedAt:Date.now(),outcome:'interrupted'}:{...s,status:'ready',deadline:null,startedAt:null,remainingMs:phaseDuration(s)});};
  const setMode=(mode:FocusTimerState['mode'])=>setTimer(s=>({...s,mode,phase:'focus',round:1,remainingMs:s.focusMinutes*60_000}));
  const startBreak=(state:FocusTimerState)=>{if(state.mode==='quiet'){setTimer({...state,status:'ready',phase:'focus',round:1,startedAt:null,deadline:null,remainingMs:state.focusMinutes*60_000,completedAt:null,outcome:null});return;}const next=nextBreak(state);if(state.autoBreak){const t=Date.now();setTimer({...next,status:'running',startedAt:t,deadline:t+phaseDuration(next)});void play('start');}else setTimer(next);};
  const saveReview=()=>{
    const a=new Date(reviewStart).getTime(),b=new Date(reviewEnd).getTime();
    if(!reviewActivity||!Number.isFinite(a)||!Number.isFinite(b)||b<=a||b>Date.now()+60_000){setMessage(zh?'請選擇活動及有效的實際時間。':'Choose an activity and valid actual times.');return;}
    if(activeEntries(entries).some(entry=>Date.parse(entry.startAt)<b&&Date.parse(entry.endAt)>a)){setMessage(zh?'這段時間與已有紀錄重疊；請先調整時間。':'This overlaps an existing entry. Adjust the times first.');return;}
    const timestamp=new Date().toISOString();
    onSave({id:crypto.randomUUID(),startAt:new Date(a).toISOString(),endAt:new Date(b).toISOString(),activityId:reviewActivity,customText:'',ratings:{importance:null,urgency:null,valueAlignment:null},ratingStatus:{importance:'not_applicable',urgency:'not_applicable',valueAlignment:'not_applicable'},valueIds:[],goalIds:[],captureMode:'manual',recallConfidence:null,createdAt:timestamp,updatedAt:timestamp,revision:1,deletedAt:null,focus:{mode:timer.mode,plannedMinutes:timer.focusMinutes,outcome:timer.outcome??'completed',interruptionReason:reason||undefined,round:timer.round}});
    setReason('');setMessage(zh?'已儲存實際專注時間。':'Actual focus time saved.');startBreak(timer);
  };
  const skipReview=()=>{setMessage(zh?'這段時間未寫入活動紀錄。':'This time was not added to your activity log.');startBreak(timer);};
  const saveBreak=()=>{const item=timer.lastBreak;if(!item)return;if(activeEntries(entries).some(entry=>Date.parse(entry.startAt)<item.endAt&&Date.parse(entry.endAt)>item.startAt)){setMessage(zh?'休息與已有紀錄重疊，請到「今天」手動調整。':'The break overlaps another entry; adjust it in Today.');return;}const stamp=new Date().toISOString();onSave({id:crypto.randomUUID(),startAt:new Date(item.startAt).toISOString(),endAt:new Date(item.endAt).toISOString(),activityId:'rest.break',customText:'',ratings:{importance:null,urgency:null,valueAlignment:null},ratingStatus:{importance:'not_applicable',urgency:'not_applicable',valueAlignment:'not_applicable'},valueIds:[],goalIds:[],captureMode:'manual',recallConfidence:null,createdAt:stamp,updatedAt:stamp,revision:1,deletedAt:null});setTimer(s=>({...s,lastBreak:undefined}));setMessage(zh?'休息已加入活動紀錄。':'Break added to your activity log.');};
  const canConfigure=timer.status==='ready'&&timer.phase==='focus';
  const recent=activeEntries(entries).filter(entry=>entry.focus&&Date.parse(entry.endAt)>=Date.now()-7*86_400_000);
  const completed=recent.filter(entry=>entry.focus?.outcome==='completed').length;
  const focusMinutes=Math.round(recent.reduce((sum,entry)=>sum+(Date.parse(entry.endAt)-Date.parse(entry.startAt))/60_000,0));
  return <div className="focus-page"><div className="focus-heading"><div><span className="overline">FOCUS · TIME AUDIT</span><h1>{zh?'專注計時':'Focus timer'}</h1><p>{zh?'先計時，再確認實際做了什麼。':'Time your work, then confirm what you actually did.'}</p></div><a className="secondary-button" href={`${import.meta.env.BASE_URL}manual.html#focus`} target="_blank" rel="noreferrer"><BookOpen size={16}/>{zh?'使用說明':'How it works'}</a></div>
    <div className={`focus-layout ${settingsOpen?'':'focus-layout-solo'}`}><section className={`card focus-clock-card ${immersive?'focus-immersive':''}`}><div className="focus-clock-toolbar"><button className="secondary-button" type="button" onClick={()=>{setSettingsOpen(value=>!value);setImmersive(false);}}><Settings2 size={16}/>{settingsOpen?(zh?'收起設定':'Hide settings'):(zh?'顯示設定':'Show settings')}</button><button className="secondary-button focus-expand" type="button" onClick={()=>setImmersive(value=>!value)}>{immersive?<Minimize2 size={16}/>:<Maximize2 size={16}/>}{immersive?(zh?'離開全畫面':'Exit full screen'):(zh?'全畫面':'Full screen')}</button></div><div className="focus-modes" role="group" aria-label={zh?'計時模式':'Timer mode'}><button className={timer.mode==='quiet'?'selected':''} disabled={!canConfigure} onClick={()=>setMode('quiet')}>{zh?'安靜陪伴':'Quiet companion'}</button><button className={timer.mode==='challenge'?'selected':''} disabled={!canConfigure} onClick={()=>setMode('challenge')}>{zh?'專注挑戰':'Focus challenge'}</button></div><div className="focus-dial" style={{'--progress':`${100*(1-remaining/Math.max(1,phaseDuration(timer)))}%`} as React.CSSProperties}><span>{timer.phase==='focus'?(zh?'專注':'Focus'):timer.phase==='shortBreak'?(zh?'短休息':'Short break'):(zh?'長休息':'Long break')}</span><strong aria-live="off">{display}</strong><small>{timer.mode==='challenge'?`${zh?'第':'Round '}${timer.round}${zh?'輪':''}`:(zh?'你的時間，由你決定':'Your pace, your time')}</small></div>{timer.status!=='review'?<div className="focus-controls">{timer.status==='running'?<button className="primary-button" onClick={pause}><Pause size={18}/>{zh?'暫停':'Pause'}</button>:<button className="primary-button" onClick={start}><Play size={18}/>{timer.status==='paused'?(zh?'繼續':'Resume'):(zh?'開始':'Start')}</button>}{timer.status==='running'||timer.status==='paused'?<><button className="secondary-button" onClick={()=>setTimer(s=>({...s,deadline:s.deadline===null?null:s.deadline+5*60_000,remainingMs:s.remainingMs+5*60_000}))}>+5 {zh?'分鐘':'min'}</button><button className="secondary-button" onClick={stop}>{zh?'提前結束':'End early'}</button></>:null}</div>:<div className="focus-review-next"><strong>{zh?'計時已結束，請完成這一輪':'Timer finished — complete this round'}</strong><p>{zh?'請在下方選擇「儲存並繼續」或「不儲存，繼續」。':'Choose Save and continue or Continue without saving below.'}</p><button className="secondary-button" onClick={()=>reviewCard.current?.scrollIntoView({block:'start',behavior:'smooth'})}>{zh?'前往確認':'Review now'}</button></div>}<p className="hint focus-note">{zh?'離開此頁再回來會依實際時間更新倒數。瀏覽器在背景或關閉時不保證準時發聲；回到 App 仍可確認紀錄。':'The countdown uses real time when you return. Browsers may delay sound while backgrounded or closed; you can still review the session on return.'}</p></section>
    <div className="focus-side" style={{display:settingsOpen?'grid':'none'}}><section className="card focus-config"><h2>{zh?'本輪設定':'This session'}</h2><label>{zh?'預計活動':'Planned activity'}<select disabled={!canConfigure} value={timer.activityId} onChange={event=>change({activityId:event.target.value})}><option value="">{zh?'稍後選擇':'Choose later'}</option>{categories.map(category=><optgroup key={category.id} label={translate(locale,category.key)}>{category.activities.filter(item=>item.id!=='other.custom').map(item=><option key={item.id} value={item.id}>{activityLabel(locale,item.id)}</option>)}{(audit.customActivities??[]).filter(item=>categoryOf(item.id,audit.categoryOverrides)===category.id).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>)}</select></label><div className="focus-settings-grid"><label>{zh?'專注分鐘':'Focus min'}<input type="number" min="1" max="180" disabled={!canConfigure} value={timer.focusMinutes} onChange={e=>{const n=bounded(Number(e.target.value),1,180);change({focusMinutes:n,remainingMs:n*60_000});}}/></label><label>{zh?'短休息':'Short break'}<input type="number" min="1" max="60" disabled={!canConfigure} value={timer.shortBreakMinutes} onChange={e=>change({shortBreakMinutes:bounded(Number(e.target.value),1,60)})}/></label><label>{zh?'長休息':'Long break'}<input type="number" min="1" max="90" disabled={!canConfigure} value={timer.longBreakMinutes} onChange={e=>change({longBreakMinutes:bounded(Number(e.target.value),1,90)})}/></label><label>{zh?'每幾輪長休息':'Long break every'}<input type="number" min="2" max="12" disabled={!canConfigure} value={timer.longBreakEvery} onChange={e=>change({longBreakEvery:bounded(Number(e.target.value),2,12)})}/></label></div>{timer.mode==='challenge'&&<label className="focus-check"><input type="checkbox" checked={timer.autoBreak} onChange={e=>change({autoBreak:e.target.checked})}/>{zh?'確認紀錄後自動開始休息':'Start break after review automatically'}</label>}</section><section className="card focus-config">
      <h2>{zh?'提示方式':'Alerts'}</h2>
      <label className="focus-check"><input type="checkbox" checked={timer.sound} onChange={e=>change({sound:e.target.checked})}/>{timer.sound?<Volume2 size={17}/>:<VolumeX size={17}/>} {zh?'播放提示音':'Play alert sounds'}</label>
      <p className="focus-setting-help">{zh?'開始與結束可各自選聲音與長度，點「試聽」播放。較長的提示會重複聲響；自訂音檔也會依設定長度循環或截斷。提示音不需要通知權限。':'Choose separate sounds and lengths for start and end. Preview them below. Longer alerts repeat; custom audio loops or stops at the chosen length. Sounds do not need notification permission.'}</p>
      {(['start','end'] as const).map(kind=><div className="focus-sound-row" key={kind}>
        <label>{kind==='start'?(zh?'開始聲音':'Start sound'):(zh?'結束聲音':'End sound')}
          <select value={kind==='start'?timer.startSound:timer.endSound} onChange={e=>change({[kind==='start'?'startSound':'endSound']:e.target.value as TimerSound})}>
            {soundNames.map(sound=><option key={sound.id} value={sound.id} disabled={sound.id==='custom'&&!customSoundNames[kind]}>{zh?sound.zh:sound.en}</option>)}
          </select>
        </label>
        <label className="focus-sound-length">{kind==='start'?(zh?'開始長度':'Start length'):(zh?'結束長度':'End length')} · {soundLength(kind==='start'?timer.startSoundSeconds:timer.endSoundSeconds)} {zh?'秒':'sec'}
          <input type="range" min="0.5" max="12" step="0.5" value={soundLength(kind==='start'?timer.startSoundSeconds:timer.endSoundSeconds)} onChange={e=>change({[kind==='start'?'startSoundSeconds':'endSoundSeconds']:Number(e.target.value)})}/>
        </label>
        <button className="secondary-button" type="button" onClick={()=>previewing===kind?stopSound():void play(kind,true)}>{previewing===kind?(zh?'停止':'Stop'):(zh?'試聽':'Preview')}</button>
        <label className="text-button focus-upload">{zh?'上傳音訊':'Upload audio'}<input type="file" accept="audio/*" hidden onChange={event=>{void chooseSound(kind,event.target.files?.[0]);event.target.value='';}}/></label>
        {customSoundNames[kind]&&<button className="text-button" type="button" onClick={()=>{void saveTimerSound(sub,kind,null);customSounds.current[kind]=null;setCustomSoundNames(names=>({...names,[kind]:''}));change({[kind==='start'?'startSound':'endSound']:'soft'});}}>{zh?'移除自訂音':'Remove custom'}</button>}
      </div>)}
      {audioStatus&&<p className="focus-audio-status" role="status">{audioStatus}</p>}
      {timer.sound&&<label>{zh?'音量':'Volume'}<input type="range" min="0.1" max="1" step="0.1" value={timer.volume} onChange={e=>change({volume:Number(e.target.value)})}/></label>}
      <label className="focus-check"><input type="checkbox" checked={timer.vibrate} onChange={e=>change({vibrate:e.target.checked})}/><Bell size={17}/>{zh?'裝置震動（若支援）':'Vibrate if supported'}</label>
      <div className="focus-notification-block"><strong>{zh?'瀏覽器通知（選用）':'Browser notifications (optional)'}</strong><p>{zh?'通知與提示音分開設定。允許通知後，瀏覽器才可顯示計時結束訊息；背景或關閉時仍可能延遲。':'Notifications are separate from sound. Permission allows a completion message; background delivery may still be delayed.'}</p><button className="secondary-button" type="button" disabled={notificationPermission==='granted'||notificationPermission==='denied'||notificationPermission==='unsupported'} onClick={async()=>{if('Notification' in window)setNotificationPermission(await Notification.requestPermission());}}>{notificationPermission==='granted'?(zh?'已允許通知':'Notifications enabled'):notificationPermission==='denied'?(zh?'通知已封鎖，請到瀏覽器設定開啟':'Blocked in browser settings'):(zh?'允許瀏覽器通知':'Allow browser notifications')}</button></div>
    </section></div></div>
    {timer.status==='review'&&<section className="card focus-review" ref={reviewCard} role="status"><span className="overline">REVIEW</span><h2>{timer.outcome==='completed'?(zh?'本輪時間到了':'Session complete'):(zh?'提前結束這一輪':'Session ended early')}</h2><p>{zh?'計時已停止。請選擇以下其中一項，才能進入休息或下一輪；只有儲存才會寫入活動紀錄。':'The timer has stopped. Choose one option below to reach the break or next round. Only saving adds an activity entry.'}</p><div className="focus-settings-grid"><label>{zh?'實際開始':'Actual start'}<input type="datetime-local" value={reviewStart} onChange={e=>setReviewStart(e.target.value)}/></label><label>{zh?'實際結束':'Actual end'}<input type="datetime-local" value={reviewEnd} onChange={e=>setReviewEnd(e.target.value)}/></label></div><label>{zh?'實際活動':'Actual activity'}<select value={reviewActivity} onChange={e=>setReviewActivity(e.target.value)}><option value="">{zh?'請選擇':'Choose an activity'}</option>{categories.map(category=><optgroup key={category.id} label={translate(locale,category.key)}>{category.activities.filter(item=>item.id!=='other.custom').map(item=><option key={item.id} value={item.id}>{activityLabel(locale,item.id)}</option>)}{(audit.customActivities??[]).filter(item=>categoryOf(item.id,audit.categoryOverrides)===category.id).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>)}</select></label>{timer.outcome==='interrupted'&&<label>{zh?'中斷原因（可選）':'Interruption reason (optional)'}<select value={reason} onChange={e=>setReason(e.target.value)}><option value="">{zh?'不填':'Skip'}</option><option value="external">{zh?'外部打斷':'External interruption'}</option><option value="finished">{zh?'提早完成':'Finished early'}</option><option value="changed">{zh?'改做其他事':'Changed activity'}</option><option value="other">{zh?'其他':'Other'}</option></select></label>}<div className="focus-controls"><button className="primary-button" onClick={saveReview}><Check size={17}/>{zh?'儲存並繼續':'Save and continue'}</button><button className="secondary-button" onClick={skipReview}><RotateCcw size={17}/>{zh?'不儲存，繼續':'Continue without saving'}</button></div></section>}
    {timer.phase!=='focus'&&timer.status==='ready'&&<button className="text-button" onClick={()=>setTimer(s=>({...s,phase:'focus',status:'ready',round:s.round+1,remainingMs:s.focusMinutes*60_000,startedAt:null,deadline:null}))}>{zh?'略過休息，開始下一輪':'Skip break and prepare next round'}</button>}{timer.lastBreak&&<section className="card focus-review"><h2>{zh?'剛才的休息':'Your last break'}</h2><p>{zh?'休息可選擇記錄，也可以略過。':'You may log this break or leave it out.'}</p><div className="focus-controls"><button className="secondary-button" onClick={saveBreak}>{zh?'記錄休息':'Log break'}</button><button className="text-button" onClick={()=>change({lastBreak:undefined})}>{zh?'略過':'Skip'}</button></div></section>}<section className="card focus-summary"><span className="overline">LAST 7 DAYS</span><h2>{zh?'近期專注回顧':'Recent focus'}</h2><div><strong>{completed}</strong><span>{zh?'完成輪次':'completed rounds'}</span><strong>{focusMinutes}</strong><span>{zh?'實際記錄分鐘':'logged minutes'}</span></div><small>{zh?'依目前已載入的紀錄統計；未儲存的計時不計入。':'Based on loaded entries. Unsaved timer sessions are excluded.'}</small></section>{message&&<p className="focus-message" role="status">{message}</p>}<p className="hint"><Clock3 size={15}/>{zh?'專注紀錄可在「今天」與「日曆」中再編輯感受、評分或拆分活動。':'Edit feelings, ratings, or split the activity later in Today or Calendar.'}</p></div>;
}
