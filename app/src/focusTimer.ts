export type FocusMode='quiet'|'challenge';
export type TimerPhase='focus'|'shortBreak'|'longBreak';
export type TimerStatus='ready'|'running'|'paused'|'review';
export type TimerSound='soft'|'bell'|'wood'|'digital'|'attention'|'custom';
export interface FocusTimerState {
  mode:FocusMode; phase:TimerPhase; status:TimerStatus;
  focusMinutes:number; shortBreakMinutes:number; longBreakMinutes:number; longBreakEvery:number;
  targetRounds:number; autoLog:boolean;
  autoBreak:boolean; sound:boolean; vibrate:boolean; volume:number; startSound:TimerSound; endSound:TimerSound;
  startSoundSeconds:number; endSoundSeconds:number;
  activityId:string; round:number; startedAt:number|null; deadline:number|null; remainingMs:number;
  completedAt:number|null; outcome:'completed'|'interrupted'|null;
  lastBreak?:{startAt:number;endAt:number};
}
export const defaultFocusTimer=():FocusTimerState=>({mode:'challenge',phase:'focus',status:'ready',focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longBreakEvery:4,targetRounds:2,autoLog:false,autoBreak:true,sound:true,vibrate:false,volume:0.35,startSound:'soft',endSound:'soft',startSoundSeconds:1.5,endSoundSeconds:2.5,activityId:'',round:1,startedAt:null,deadline:null,remainingMs:25*60_000,completedAt:null,outcome:null});
export const phaseDuration=(s:FocusTimerState)=>60_000*(s.phase==='focus'?s.focusMinutes:s.phase==='shortBreak'?s.shortBreakMinutes:s.longBreakMinutes);
export const timeRemaining=(s:FocusTimerState,now:number)=>s.status==='running'&&s.deadline!==null?Math.max(0,s.deadline-now):s.remainingMs;
// A monotonic clock keeps a live countdown steady if the device wall clock changes.
export const monotonicRemaining=(deadline:number,now:number)=>Math.max(0,deadline-now);
export const visibleSeconds=(remainingMs:number)=>Math.ceil(Math.max(0,remainingMs)/1000);
export interface CompletedFocus {round:number;startAt:number;endAt:number}
export function advanceTimer(s:FocusTimerState,now:number):{timer:FocusTimerState;completed:CompletedFocus[];transitions:number}{
  if(s.status!=='running'||s.deadline===null||now<s.deadline)return {timer:s,completed:[],transitions:0};
  let current=s,transitions=0;
  const completed:CompletedFocus[]=[];
  // At most 12 focus rounds and 12 breaks. Catch up after a backgrounded tab or reload.
  while(current.status==='running'&&current.deadline!==null&&now>=current.deadline&&transitions<24){
    const endedAt=current.deadline;
    if(current.phase==='focus'&&current.startedAt!==null)completed.push({round:current.round,startAt:current.startedAt,endAt:endedAt});
    transitions+=1;
    if(current.mode==='quiet'){
      current={...current,status:'ready',phase:'focus',round:1,autoLog:false,startedAt:null,deadline:null,remainingMs:current.focusMinutes*60_000,completedAt:endedAt,outcome:'completed'};
    }else if(current.phase==='focus'){
      const phase:TimerPhase=current.round%current.longBreakEvery===0?'longBreak':'shortBreak';
      const duration=(phase==='longBreak'?current.longBreakMinutes:current.shortBreakMinutes)*60_000;
      current={...current,status:'running',phase,startedAt:endedAt,deadline:endedAt+duration,remainingMs:duration,completedAt:null,outcome:null};
    }else if(current.round>=Math.min(12,Math.max(1,current.targetRounds))){
      current={...current,status:'ready',phase:'focus',round:1,autoLog:false,startedAt:null,deadline:null,remainingMs:current.focusMinutes*60_000,completedAt:endedAt,outcome:'completed'};
    }else{
      const duration=current.focusMinutes*60_000;
      current={...current,status:'running',phase:'focus',round:current.round+1,startedAt:endedAt,deadline:endedAt+duration,remainingMs:duration,completedAt:null,outcome:null};
    }
  }
  return {timer:current,completed,transitions};
}
export function completeTimer(s:FocusTimerState,now:number):FocusTimerState{
  if(s.phase==='focus')return {...s,status:'review',deadline:null,remainingMs:0,completedAt:now,outcome:'completed'};
  return {...s,status:'ready',phase:'focus',round:s.round+1,deadline:null,startedAt:null,remainingMs:s.focusMinutes*60_000,completedAt:null,outcome:null,lastBreak:s.startedAt?{startAt:s.startedAt,endAt:now}:undefined};
}
export function nextBreak(s:FocusTimerState):FocusTimerState{
  const long=s.round%s.longBreakEvery===0;
  return {...s,phase:long?'longBreak':'shortBreak',status:'ready',startedAt:null,deadline:null,remainingMs:(long?s.longBreakMinutes:s.shortBreakMinutes)*60_000,completedAt:null,outcome:null};
}
