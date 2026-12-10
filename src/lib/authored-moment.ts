// A narrow display rule for the owner's active note-taking conversation.
// Clipboard and attachment contents have no reliable authorship signal.
export function authoredMoment(text:string, pasted=false) {
  const line=text.trim();
  if(pasted || line.length>140 || !/^[\p{L}\p{M} ,’'-]+[.!]?$/u.test(line) ||
    /(?:^|\s)['‘]|\b(?:secret|private|confidential|password|passcode|code|keys?|token|credential|address|diagnosis|medical|account|bank|credit|card|social security|pin|ssn|recovery|seed phrase|they|she|he|said|says|wrote|forwarded|copied|transcript|quoted|told me|on behalf)\b/i.test(line)) return null;
  const statement=line.replace(/[.!]$/,"");
  const plan=/^I(?:['’]m| am) (?:organizing|organising|planning|hosting|building|making|visiting|arranging|starting|preparing for) (.+)$/i.exec(statement) ??
    /^I (?:plan|intend) to (?:organize|organise|host|build|visit|start|make) (.+)$/i.exec(statement);
  if(plan && !/\b(?:might|maybe|if|used to|cancelled|canceled|not|never|someone else)\b/i.test(statement))
    return {line,plan:true,subject:plan[1]};
  const memory=/^I (?:enjoyed|liked|loved|remember|remembered|finished reading|read) (.+)$/i.exec(statement);
  if(memory) return {line,plan:false,subject:memory[1]};
  return null;
}
