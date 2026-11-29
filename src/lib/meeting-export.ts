/** Recognize explicit copied meeting exports, with or without turn labels.
 * The format is a clue, not an identity claim. Never infer a person's name
 * from a meeting title or treat an incidental mention as a participant.
 */
export type MeetingExport={body:string;dateText:string;participants:string[]};
const headerFields="Meeting Title|Meeting Date|Date|Meeting Participants|Participants|Transcript";
/** The copy/share export appends a link after the conversation. Strip only
 * the recognized terminal footer for interpretation; the original capture
 * and its retry digest remain unchanged. Never fetch or follow this URL. */
export function withoutMeetingExportFooter(text:string):string{
  return text.trim().replace(/(?:^|[ \t\r\n]+)(?:---[ \t\r\n]+)?Chat with meeting transcript:[ \t]*https:\/\/notes\.granola\.ai\/t\/[A-Za-z0-9_-]+\/?[ \t\r\n]*$/i,"").trim();
}
export function parseMeetingExport(text:string):MeetingExport|null{
  const input=withoutMeetingExportFooter(text);
  // Anchor the export at the beginning so a quoted header in a user question
  // cannot become an instruction to write. Bound metadata scanning.
  if(!/^(?:Meeting Title|Meeting Date|Date|Meeting Participants|Participants|Meeting Transcript|Call Transcript|Transcript)\s*:/i.test(input))return null;
  const marker=/\b(?:Meeting Transcript|Call Transcript|Transcript)\s*:/i.exec(input.slice(0,4000));
  if(!marker)return null;
  const prefix=input.slice(0,marker.index).trim();
  const body=input.slice(marker.index+marker[0].length).trim();
  if(!body)return null;
  const fields=[...prefix.matchAll(new RegExp("(?:^|\\s)("+headerFields+")\\s*:","gi"))];
  if(prefix&&(!fields.length||fields[0].index!==0))return null;
  const values=new Map<string,string>();
  for(let i=0;i<fields.length;i++){
    const match=fields[i],key=match[1].toLowerCase();
    if(values.has(key))return null;
    const value=prefix.slice((match.index??0)+match[0].length,fields[i+1]?.index??prefix.length).trim();
    if(value.length>1000)return null;
    values.set(key,value);
  }
  if(values.has("date")&&values.has("meeting date"))return null;
  // A transcript marker by itself is an explicit request to retain extracted
  // conversation memory, even when transcription did not label speakers.
  const participants=(values.get("meeting participants")??values.get("participants")??"")
    .split(/[,;\n]/).map(part=>part.trim()).filter(Boolean);
  return {body,dateText:values.get("date")??values.get("meeting date")??"",participants};
}
const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
export function meetingExportDay(dateText:string,today:string):{day:string;assumedYear:boolean}|null{
  const input=dateText.trim();
  const valid=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=today&&
    Number.isFinite(Date.parse(day+"T00:00:00Z"))&&new Date(day+"T00:00:00Z").toISOString().slice(0,10)===day;
  if(!valid(today))return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(input))return valid(input)?{day:input,assumedYear:false}:null;
  const match=/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/i.exec(input);
  if(!match)return null;
  const month=months.findIndex(name=>name===match[1].toLowerCase()||name.slice(0,3)===match[1].toLowerCase());
  if(month<0)return null;
  const day=(match[3]??today.slice(0,4))+"-"+String(month+1).padStart(2,"0")+"-"+match[2].padStart(2,"0");
  return valid(day)?{day,assumedYear:!match[3]}:null;
}

const metadata=/^(?:meeting(?: title| participants| date| transcript)?|call (?:date|transcript)|date|subject|from|to|cc|note|notes|participants|summary|transcript|agenda|chat with meeting transcript)$/i;
export function speakerLabels(text:string):string[]{
  const conversation=withoutMeetingExportFooter(text);
  const labels=[...conversation.matchAll(/^[ \t]*([\p{L}][\p{L}\p{M}\d .'-]{0,79})[ \t]*:[ \t]*\S/gmu)]
    .map(match=>match[1].trim().replace(/\s+/g," ")).filter(label=>!metadata.test(label));
  // Some copied exports flatten speaker turns onto a single line. Only
  // recognize these conventional generic labels inline; never guess a name
  // from arbitrary prose preceding a colon.
  const inline=[...conversation.matchAll(/(?:^|[\s.!?])((?:Me|Them|I|Other person|Other speaker)):[ \t]*\S/giu)]
    .map(match=>match[1]);
  const genericPair=inline.some(label=>/^(me|i)$/i.test(label))&&inline.some(label=>/^(them|other person|other speaker)$/i.test(label));
  return [...new Map([...labels,...(genericPair?inline:[])].map(label=>[label.toLowerCase(),label])).values()];
}
export function hasUncertainMeetingSpeakers(text:string):boolean{
  const meeting=parseMeetingExport(text);
  if(!meeting)return false;
  const labels=speakerLabels(meeting.body);
  // Two distinct actual labels are required before extracting actionable
  // commitments; anonymous diarization alone is not owner attribution.
  return labels.length<2||labels.every(label=>/^(?:speaker|participant)\s*\d+$/i.test(label));
}
