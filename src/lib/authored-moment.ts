// A narrow display rule for the owner's active note-taking conversation.
// Clipboard and attachment contents have no reliable authorship signal.
export function authoredMoment(text:string, pasted=false) {
  const line=text.trim();
  const statement=line.replace(/[.!]$/,"");
  const timing=/ +(today|tomorrow|on (\d{4}-\d{2}-\d{2}))$/i.exec(statement);
  const words=timing ? statement.slice(0,timing.index) : statement;
  if(pasted || line.length>140 || !/^[\p{L}\p{M} ,’'-]+$/u.test(words) ||
    /(?:^|\s)['‘]|\b(?:secrets?|private|confidential|passwords?|passcodes?|codes?|keys?|tokens?|credentials?|address|diagnosis|medical|therapy|therapist|prescription|medication|treatment|illness|hospital|doctor|patient|clinic|accounts?|bank|credit|card|social security|pin|ssn|recovery|seed phrase|api|bearer|login|authentication|passphrase|sensitive|off the record|in confidence|they|she|he|said|says|wrote|forwarded|copied|transcript|quoted|told me|on behalf)\b/i.test(line)) return null;
  const plan=/^I(?:['’]m| am) (?:organizing|organising|planning|hosting|building|making|visiting|arranging|starting|putting together|traveling to|travelling to|preparing for) (.+)$/i.exec(words) ??
    /^I(?: (?:plan|intend) to|(?:['’]m| am) going to) (?:organize|organise|host|build|visit|start|make) (.+)$/i.exec(words) ??
    /^My (?:next |upcoming )?(?:trip|project|plan) is (.+)$/i.exec(words);
  if(plan && !/\b(?:might|maybe|if|used to|cancelled|canceled|not|never|someone else)\b/i.test(statement))
    return {line,plan:true,subject:plan[1],timing:timing && !/\b(?:today|tomorrow|or|instead)\b/i.test(words) ? (timing[2]??timing[1].toLowerCase()) : undefined};
  const memory=/^I (?:really |just |finally )?(?:enjoyed|liked|loved|remember|remembered|finished reading|read|visited|discovered|learned|noticed|tried|watched|heard|finished|joined|attended|planted|built|made|went to|went on) (.+)$/i.exec(words);
  if(memory) return {line,plan:false,subject:memory[1]};
  return null;
}
