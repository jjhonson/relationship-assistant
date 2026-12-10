// A narrow display rule for the owner's active note-taking conversation.
// Clipboard and attachment contents have no reliable authorship signal.
export function authoredMoment(text:string, pasted=false) {
  const line=text.trim();
  if(pasted || line.length>140 || !/^[\p{L}\p{M} ,’'-]+[.!]?$/u.test(line) ||
    /(?:^|\s)['‘]|\b(?:secrets?|private|confidential|passwords?|passcodes?|codes?|keys?|tokens?|credentials?|address|diagnosis|medical|therapy|therapist|prescription|medication|treatment|illness|hospital|doctor|patient|clinic|accounts?|bank|credit|card|social security|pin|ssn|recovery|seed phrase|api|bearer|login|authentication|passphrase|sensitive|off the record|in confidence|they|she|he|said|says|wrote|forwarded|copied|transcript|quoted|told me|on behalf)\b/i.test(line)) return null;
  const statement=line.replace(/[.!]$/,"");
  const plan=/^I(?:['’]m| am) (?:organizing|organising|planning|hosting|building|making|visiting|arranging|starting|putting together|traveling to|travelling to|preparing for) (.+)$/i.exec(statement) ??
    /^I (?:plan|intend) to (?:organize|organise|host|build|visit|start|make) (.+)$/i.exec(statement) ??
    /^My (?:next |upcoming )?(?:trip|project|plan) is (.+)$/i.exec(statement);
  if(plan && !/\b(?:might|maybe|if|used to|cancelled|canceled|not|never|someone else)\b/i.test(statement))
    return {line,plan:true,subject:plan[1]};
  const memory=/^I (?:really |just |finally )?(?:enjoyed|liked|loved|remember|remembered|finished reading|read|visited|discovered|learned|noticed|tried|watched|heard|finished) (.+)$/i.exec(statement);
  if(memory) return {line,plan:false,subject:memory[1]};
  return null;
}
