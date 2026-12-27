export type RatingKey = 'importance' | 'urgency' | 'valueAlignment';
export type Rating = number | null;
export interface EntryPhoto { id:string; name:string; width:number; height:number; size:number; }

export interface Entry {
  id: string;
  startAt: string;
  endAt: string;
  activityId: string;
  customText: string;
  photos?: EntryPhoto[];
  focus?: {mode:'quiet'|'challenge';plannedMinutes:number;outcome:'completed'|'interrupted';interruptionReason?:string;round:number};
  classification?: { method: 'user' | 'rule_confirmed'; confidence: number; matched?: string };
  ratings: Record<RatingKey, Rating>;
  feeling?: Rating; // 1 very unpleasant, 7 very pleasant; absent on legacy entries.
  ratingStatus: Record<RatingKey, 'answered' | 'not_applicable'>;
  valueIds: string[];
  goalIds: string[];
  captureMode: 'prompted' | 'manual' | 'backfill';
  recallConfidence: 'high' | 'medium' | 'low' | null;
  createdAt: string;
  updatedAt: string;
  revision: number;
  deletedAt: string | null;
  source?: {provider:'google_calendar';calendarId:string;eventId:string};
}

export interface CompassItem { id: string; text: string; updatedAt?: string; deletedAt?: string; }
export interface CustomActivity { id: string; name: string; createdAt: string; }

export interface Preferences {
  intervalMinutes: number;
  quietStart: string;
  quietEnd: string;
  reminders: boolean;
  notifications: boolean;
  locale: 'zh-TW' | 'en';
  sheetId: string | null;
  workStart?: string;
  workEnd?: string;
}

export interface QuestionnaireResult {
  id: string;
  instrument: string;
  version: string;
  locale: string;
  responses: Record<string, number>;
  completedAt: string | null;
}

export interface DailyJournal {
  id: string;
  day: string;
  note: string;
  mood?: Rating; // Daily mood is separate from each activity's in-the-moment feeling.
  updatedAt: string;
}
export interface Experiment {
  id:string; text:string; createdAt:string;
  ifContext?:string; thenAction?:string; metric?:string; reviewAt?:string;
  status?:'active'|'continue'|'adjust'|'stop'; resultNote?:string; updatedAt?:string;
  baselineStart?:string; baselineEnd?:string; baselineCoverage?:number; baselineRecorded?:number; baselineEntries?:number;
  reviewCoverage?:number; reviewRecorded?:number; reviewEntries?:number;
}
export interface InsightFeedback { id:string; decision:'helpful'|'not_applicable'; updatedAt:string; }

export interface AuditState {
  schemaVersion: '0.2';
  entries: Entry[];
  values: CompassItem[];
  goals: CompassItem[];
  preferences: Preferences;
  questionnaires: QuestionnaireResult[];
  journals?: DailyJournal[];
  experiments: Experiment[];
  insightFeedback?: InsightFeedback[];
  customActivities?: CustomActivity[];
  categoryOverrides?: Record<string, string>;
  restoreEpoch?: string;
  // Device-local metadata; never copied into Drive's profile.json.
  entryCache?: {initialized:boolean;loadedQuarters:string[];dirtyQuarters:string[]};
  updatedAt: string;
}

export interface Profile { sub: string; name: string; email: string; picture?: string; demo?: boolean; }

export const initialState = (): AuditState => ({
  schemaVersion: '0.2',
  entries: [],
  values: [],
  goals: [],
  preferences: { intervalMinutes: 30, quietStart: '22:00', quietEnd: '07:00', reminders: true, notifications: false, locale: 'zh-TW', sheetId: null, workStart: '09:00', workEnd: '17:00' },
  questionnaires: [],
  journals: [],
  experiments: [],
  insightFeedback: [],
  customActivities: [],
  categoryOverrides: {},
  updatedAt: new Date().toISOString(),
});

export const durationMinutes = (entry: Pick<Entry, 'startAt' | 'endAt'>) =>
  Math.max(0, (new Date(entry.endAt).getTime() - new Date(entry.startAt).getTime()) / 60_000);

export const activeEntries = (entries: Entry[]) => entries.filter((entry) => !entry.deletedAt);

export const toLocalInput = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const fromLocalInput = (value: string) => new Date(value).toISOString();

export function dayBounds(day: Date): [number, number] {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  return [start, end];
}

export function overlapMinutes(entry: Pick<Entry, 'startAt' | 'endAt'>, start: number, end: number): number {
  return Math.max(0, Math.min(new Date(entry.endAt).getTime(), end) - Math.max(new Date(entry.startAt).getTime(), start)) / 60_000;
}

// Category is a changeable view of a stable activity ID, never part of the log's identity.
export function categoryOf(activityId: string, overrides: Record<string,string> = {}): string {
  return overrides[activityId] ?? (activityId === 'sleep.night' ? 'rest' : activityId === 'social.family' ? 'home' : activityId.startsWith('custom.') ? 'other' : activityId.split('.')[0] || 'other');
}

export function publicEquivalentForCustomName(name: string): string | null {
  const normalized = name.normalize('NFKC').replace(/[\s/／、・·]/g,'');
  const equivalents: Record<string,string> = {
    '團契讀書會':'faith.fellowship', '团契读书会':'faith.fellowship',
    '撰寫程式':'learning.programming', '编写程序':'learning.programming',
    '打電話':'social.phone', '打电话':'social.phone',
    '深入放鬆':'health.deepRelaxation', '深入放松':'health.deepRelaxation',
    '深度放鬆':'health.deepRelaxation', '深度放松':'health.deepRelaxation',
    '洗碗塊':'home.dishes', '洗碗筷':'home.dishes', '洗碗':'home.dishes',
    '授課':'work.teaching', '授课':'work.teaching',
    '課程準備':'work.teaching', '课程准备':'work.teaching',
    '授課課程準備':'work.teaching', '授课课程准备':'work.teaching',
    '研究會議':'learning.researchMeeting', '研究会议':'learning.researchMeeting',
    '家庭相處':'social.family', '家庭相处':'social.family',
    '家庭旅遊':'home.familyTravel', '家庭旅游':'home.familyTravel',
    '理財':'finance.general', '理财':'finance.general',
  };
  return equivalents[normalized]??null;
}

// Move matching personal activities into the new public categories without changing
// their stable IDs or overriding a category the person has already chosen.
export function withV09CategoryDefaults(state: AuditState): AuditState {
  const overrides = {...(state.categoryOverrides??{})};
  let changed = false;
  // Remove the unused personal "授課" duplicate only after records have moved
  // to the built-in activity. Keep its ID if any live entry still refers to it.
  const active = activeEntries(state.entries);
  const hasTeachingEntry = active.some(entry=>entry.activityId==='work.teaching');
  const referencedIds = new Set(active.map(entry=>entry.activityId));
  const customActivities = (state.customActivities??[]).filter(activity=>{
    const legacyTeaching = /^(授課|授课)$/.test(activity.name.normalize('NFKC').replace(/\s/g,''));
    if (!legacyTeaching || !hasTeachingEntry || referencedIds.has(activity.id)) return true;
    delete overrides[activity.id];
    changed = true;
    return false;
  });
  for (const activity of customActivities) {
    const equivalent = publicEquivalentForCustomName(activity.name);
    if (equivalent && overrides[activity.id] !== categoryOf(equivalent) && (!Object.hasOwn(overrides,activity.id) || overrides[activity.id] === 'other')) {
      overrides[activity.id] = categoryOf(equivalent);
      changed = true;
    }
  }
  return changed ? {...state,customActivities,categoryOverrides:overrides} : state;
}

export function getGaps(entries: Entry[], start: number, end: number): Array<[number, number]> {
  const intervals = activeEntries(entries)
    .map(e => [Math.max(start, new Date(e.startAt).getTime()), Math.min(end, new Date(e.endAt).getTime())] as [number, number])
    .filter(([a,b]) => b > a)
    .sort((a,b) => a[0] - b[0]);
  const gaps: Array<[number,number]> = [];
  let cursor = start;
  for (const [a,b] of intervals) { if (a > cursor) gaps.push([cursor,a]); cursor = Math.max(cursor,b); }
  if (cursor < end) gaps.push([cursor,end]);
  return gaps;
}

export function makeDemoState(): AuditState {
  const state = initialState();
  state.values = [
    {id:'v-health',text:'健康與穩定'}, {id:'v-family',text:'親密關係'}, {id:'v-growth',text:'成長與創造'},
  ];
  state.goals = [{id:'g-write',text:'完成提案初稿'}, {id:'g-move',text:'每週運動三次'}];
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (start: number, end: number, activityId: string, text: string, ratings: [Rating,Rating,Rating]) => {
    const s = new Date(d.getTime()+start*60_000).toISOString();
    const e = new Date(d.getTime()+end*60_000).toISOString();
    state.entries.push({id:crypto.randomUUID(),startAt:s,endAt:e,activityId,customText:text,ratings:{importance:ratings[0],urgency:ratings[1],valueAlignment:ratings[2]},ratingStatus:{importance:ratings[0]===null?'not_applicable':'answered',urgency:ratings[1]===null?'not_applicable':'answered',valueAlignment:ratings[2]===null?'not_applicable':'answered'},valueIds:[],goalIds:[],captureMode:'manual',recallConfidence:null,createdAt:now.toISOString(),updatedAt:now.toISOString(),revision:1,deletedAt:null});
  };
  add(-60, 420, 'sleep.night', '', [7,1,7]);
  add(420, 480, 'life.meal', '', [5,3,6]);
  add(480, 540, 'travel.commute', '', [4,5,4]);
  add(540, 660, 'work.deep', '整理研究與提案', [7,4,7]);
  add(660, 720, 'work.meeting', '', [5,6,5]);
  add(720, 780, 'life.meal', '', [6,3,6]);
  const yesterday = new Date(d.getTime()-86400000);
  const ys = new Date(yesterday.getFullYear(),yesterday.getMonth(),yesterday.getDate());
  const savedD=d; d.setTime(ys.getTime());
  add(0,420,'sleep.night','',[7,1,7]);
  add(540,660,'work.writing','',[7,4,6]);
  add(660,720,'work.messages','',[3,6,3]);
  add(780,900,'work.deep','',[7,3,7]);
  d.setTime(savedD.getTime());
  return state;
}
