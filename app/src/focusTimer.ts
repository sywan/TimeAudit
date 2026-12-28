export type FocusMode='quiet'|'challenge';
export type TimerPhase='focus'|'shortBreak'|'longBreak';
export type TimerStatus='ready'|'running'|'paused'|'review';
export type TimerSound='soft'|'bell'|'wood'|'digital'|'attention'|'custom';
export interface FocusTimerState {
  mode:FocusMode; phase:TimerPhase; status:TimerStatus;
  focusMinutes:number; shortBreakMinutes:number; longBreakMinutes:number; longBreakEvery:number;
  autoBreak:boolean; sound:boolean; vibrate:boolean; volume:number; startSound:TimerSound; endSound:TimerSound;
  startSoundSeconds:number; endSoundSeconds:number;
  activityId:string; round:number; startedAt:number|null; deadline:number|null; remainingMs:number;
  completedAt:number|null; outcome:'completed'|'interrupted'|null;
  lastBreak?:{startAt:number;endAt:number};
}
export const defaultFocusTimer=():FocusTimerState=>({mode:'quiet',phase:'focus',status:'ready',focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longBreakEvery:4,autoBreak:false,sound:true,vibrate:false,volume:0.35,startSound:'soft',endSound:'soft',startSoundSeconds:1.5,endSoundSeconds:2.5,activityId:'',round:1,startedAt:null,deadline:null,remainingMs:25*60_000,completedAt:null,outcome:null});
export const phaseDuration=(s:FocusTimerState)=>60_000*(s.phase==='focus'?s.focusMinutes:s.phase==='shortBreak'?s.shortBreakMinutes:s.longBreakMinutes);
export const timeRemaining=(s:FocusTimerState,now:number)=>s.status==='running'&&s.deadline!==null?Math.max(0,s.deadline-now):s.remainingMs;
// A monotonic clock keeps a live countdown steady if the device wall clock changes.
export const monotonicRemaining=(deadline:number,now:number)=>Math.max(0,deadline-now);
export const visibleSeconds=(remainingMs:number)=>Math.ceil(Math.max(0,remainingMs)/1000);
export function completeTimer(s:FocusTimerState,now:number):FocusTimerState{
  if(s.phase==='focus')return {...s,status:'review',deadline:null,remainingMs:0,completedAt:now,outcome:'completed'};
  return {...s,status:'ready',phase:'focus',round:s.round+1,deadline:null,startedAt:null,remainingMs:s.focusMinutes*60_000,completedAt:null,outcome:null,lastBreak:s.startedAt?{startAt:s.startedAt,endAt:now}:undefined};
}
export function nextBreak(s:FocusTimerState):FocusTimerState{
  const long=s.round%s.longBreakEvery===0;
  return {...s,phase:long?'longBreak':'shortBreak',status:'ready',startedAt:null,deadline:null,remainingMs:(long?s.longBreakMinutes:s.shortBreakMinutes)*60_000,completedAt:null,outcome:null};
}
