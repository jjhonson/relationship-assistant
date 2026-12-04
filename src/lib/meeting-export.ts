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
function normalizeMeetingHeaderSyntax(text:string){
  // Copy exports can carry Markdown headings/bold labels. Normalize known
  // metadata markers for parsing only, never change the saved input digest.
  return text.replace(/^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*|__)?(Meeting Title|Meeting Date|Date|Meeting Participants|Participants|Meeting Transcript|Call Transcript|Transcript)(?:\*\*|__)?[ \t]*:[ \t]*(?:\*\*|__)?[ \t]*/gim,"$1: ")
    .replace(/^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*|__)?(Meeting Transcript|Call Transcript|Transcript)(?:\*\*|__)?[ \t]*$/gim,"$1:");
}
// Section boundaries are provider-neutral. They are an optional shortcut for
// clearly labelled documents, not a requirement for model interpretation.
const sectionPattern=/^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*|__)?(Meeting Transcript|Call Transcript|Transcript|Meeting Summary|Call Summary|AI[- ]generated Summary|AI Summary|Summary|Meeting Notes|Notes|Action Items|Next Steps)(?:\*\*|__)?[ \t]*:?[ \t]*(?:\*\*|__)?[ \t]*$/gim;
function meetingSections(text:string){
  return [...text.matchAll(sectionPattern)].map(match=>({index:match.index!,end:match.index!+match[0].length,
    transcript:/transcript$/i.test(match[1])}));
}
function explicitDocumentStart(text:string){
  return /^(?:(?:#{1,6}[ \t]+)?(?:\*\*|__)?(?:Meeting Title|Meeting Date|Date|Meeting Participants|Participants|Meeting Transcript|Call Transcript|Transcript|Meeting Summary|Call Summary|AI[- ]generated Summary|AI Summary|Summary|Meeting Notes|Notes|Action Items|Next Steps)(?:\*\*|__)?(?:[ \t]*:|[ \t]*(?:\r?\n|$)))/i.test(text.trim());
}
export function hasMultipleMeetingTranscriptSections(text:string):boolean{
  return explicitDocumentStart(text)&&meetingSections(text).filter(section=>section.transcript).length>1;
}
function parseCombinedMeetingSections(text:string):MeetingExport|null|undefined{
  const input=withoutMeetingExportFooter(text);
  if(!explicitDocumentStart(input))return undefined;
  const sections=meetingSections(input);
  const transcripts=sections.filter(section=>section.transcript);
  if(transcripts.length>1)return null;
  if(transcripts.length!==1||!sections.some(section=>!section.transcript))return undefined;
  const transcript=transcripts[0];
  // Only the leading metadata supplies deterministic identity/date evidence.
  // The full original (including supplementary notes) goes to extraction.
  const header=normalizeMeetingHeaderSyntax(input.slice(0,sections[0].index)).trim();
  const metadata=header?parseLegacyMeetingExport(header+"\nTranscript:\nMetadata placeholder"):{participants:[],dateText:"",body:""};
  if(!metadata)return null;
  const body=withoutMeetingExportFooter(input.slice(transcript.end,sections.find(section=>section.index>transcript.index)?.index??input.length));
  if(!body)return null;
  return {body,dateText:metadata.dateText,participants:metadata.participants};
}
export function parseMeetingExport(text:string):MeetingExport|null{
  const combined=parseCombinedMeetingSections(text);
  return combined===undefined?parseLegacyMeetingExport(text):combined;
}
function parseLegacyMeetingExport(text:string):MeetingExport|null{
  const input=normalizeMeetingHeaderSyntax(withoutMeetingExportFooter(text));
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


/** Read an explicit header date even when the copied meeting lacks the full
 * recognized envelope. Only inspect leading metadata, never a spoken date.
 * Repeated/conflicting date lines must remain unresolved. */
export function meetingHeaderDay(text:string,today:string){
  const parsed=parseMeetingExport(text);
  if(parsed)return meetingExportDay(parsed.dateText,today);
  const prefix=normalizeMeetingHeaderSyntax(withoutMeetingExportFooter(text).slice(0,1200)).trim();
  if(!/^(?:Meeting Title|Meeting Date|Meeting Participants|Date)\s*:/i.test(prefix))return null;
  const lines=prefix.split(/\r?\n/);
  const header:string[]=[];
  for(const line of lines){
    const trimmed=line.trim();
    if(!trimmed)continue;
    if(/^(?:Meeting Title|Meeting Date|Date|Meeting Participants|Participants)\s*:/i.test(trimmed))header.push(trimmed);
    else break;
  }
  const dates=[...header.join("\n").matchAll(/(?:^|\s)(?:Meeting Date|Date):[ \t]*([A-Za-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})(?=\s*(?:$|\n|Meeting Participants:|Participants:|Transcript:))/gim)];
  if(dates.length!==1)return null;
  return meetingExportDay(dates[0][1],today);
}
/** A short recent same-year window is a reasonable default for the personal
 * alpha. Older, future, conflicting and impossible dates still need review. */
export function recentAssumedMeetingDay(day:string,today:string):boolean{
  const elapsed=(Date.parse(today+"T00:00:00Z")-Date.parse(day+"T00:00:00Z"))/86400000;
  return day.slice(0,4)===today.slice(0,4)&&Number.isFinite(elapsed)&&elapsed>=0&&elapsed<=90;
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
  if(!meeting)return explicitDocumentStart(text) || meetingSections(text).length > 0;
  const labels=speakerLabels(meeting.body);
  // Two distinct actual labels are required before extracting actionable
  // commitments; anonymous diarization alone is not owner attribution.
  return labels.length!==2||meeting.participants.length>2||labels.some(label=>/^(?:speaker|participant)\s*\d+$/i.test(label));
}
