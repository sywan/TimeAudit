import type {ExportDay} from './exportDocx.ts';
import {categoryOf,type AuditState} from './types.ts';
import {activityLabel,categories,translate,type Locale} from './i18n.ts';

const quote=(value:unknown)=>`"${String(value??'').replaceAll('"','""')}"`;
export function buildActivitiesCsv(days:ExportDay[],audit:AuditState,locale:Locale):string{
  const header=['day','entryId','actualStartAt','actualEndAt','daySegmentStartAt','daySegmentEndAt','segmentMinutes','activityId','activity','category','description','feeling','importance','urgency','valueAlignment','captureMode','recallConfidence','photoCount','focusMode','focusOutcome','focusPlannedMinutes','focusRound','interruptionReason'];
  const rows=[header.map(quote).join(',')];
  for(const {day,entries} of days){
    const start=new Date(`${day}T00:00:00`).getTime(),date=new Date(`${day}T12:00:00`),end=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1).getTime();
    for(const entry of entries){
      const category=categoryOf(entry.activityId,audit.categoryOverrides),categoryKey=categories.find(item=>item.id===category)?.key;
      const from=Math.max(start,Date.parse(entry.startAt)),to=Math.min(end,Date.parse(entry.endAt));
      const cells=[day,entry.id,entry.startAt,entry.endAt,new Date(from).toISOString(),new Date(to).toISOString(),Math.round((to-from)/60000),entry.activityId,activityLabel(locale,entry.activityId,audit.customActivities),categoryKey?translate(locale,categoryKey):category,entry.customText,entry.feeling,entry.ratings.importance,entry.ratings.urgency,entry.ratings.valueAlignment,entry.captureMode,entry.recallConfidence,entry.photos?.length??0,entry.focus?.mode,entry.focus?.outcome,entry.focus?.plannedMinutes,entry.focus?.round,entry.focus?.interruptionReason];
      rows.push(cells.map(quote).join(','));
    }
  }
  return '\uFEFF'+rows.join('\r\n')+'\r\n';
}
