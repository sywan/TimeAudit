import type {TimerSound} from './focusTimer';

export interface TonePulse {at:number;frequency:number;length:number;level:number;wave:OscillatorType}

export const soundLength=(seconds:number)=>Math.min(12,Math.max(0.5,Number.isFinite(seconds)?seconds:1.5));

export function tonePulses(kind:'start'|'end',style:TimerSound,seconds:number):TonePulse[]{
  const duration=soundLength(seconds);
  const effective=style==='custom'?'soft':style;
  const notes=effective==='attention'?
    (kind==='start'?[880]:[988,880]):
    effective==='bell'?(kind==='start'?[880,1175]:[1175,880,659]):
    effective==='wood'?(kind==='start'?[392,523]:[523,392,330]):
    effective==='digital'?(kind==='start'?[698,988]:[988,698,494]):
    (kind==='start'?[659,880]:[784,659,523]);
  const spacing=effective==='attention'?0.35:effective==='bell'?0.22:0.18;
  const pulseLength=effective==='attention'?0.55:effective==='bell'?0.56:effective==='wood'?0.14:effective==='digital'?0.2:0.4;
  const period=Math.max(effective==='attention'?0.72:0.85,notes.length*spacing+0.38);
  const level=effective==='attention'?0.11:effective==='bell'?0.16:effective==='wood'?0.11:effective==='digital'?0.085:0.14;
  const wave:OscillatorType=effective==='wood'?'triangle':effective==='digital'||effective==='attention'?'square':'sine';
  const pulses:TonePulse[]=[];
  for(let cycle=0;cycle<duration;cycle+=period){
    notes.forEach((frequency,index)=>{
      const at=cycle+index*spacing;
      if(at<duration)pulses.push({at,frequency,length:Math.min(pulseLength,duration-at),level,wave});
    });
  }
  return pulses;
}

export function schedulePreset(context:AudioContext,kind:'start'|'end',style:TimerSound,seconds:number,volume:number):()=>void{
  const beginning=context.currentTime+0.02;
  const sources:OscillatorNode[]=[];
  for(const pulse of tonePulses(kind,style,seconds)){
    const oscillator=context.createOscillator(),gain=context.createGain(),at=beginning+pulse.at;
    oscillator.type=pulse.wave;oscillator.frequency.value=pulse.frequency;
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(Math.min(1,Math.max(0,volume))*pulse.level,at+Math.min(0.015,pulse.length/3));
    gain.gain.exponentialRampToValueAtTime(0.001,at+pulse.length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    oscillator.start(at);oscillator.stop(at+pulse.length+0.01);
    sources.push(oscillator);
  }
  return ()=>sources.forEach(source=>{try{source.stop();}catch{/* Already finished. */}});
}
