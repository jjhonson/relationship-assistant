export const secretLiteral = /\b(?:not_[a-z0-9]{14}\b|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\b|sk-|sb_secret_|gh[pousr]_|github_pat_|xox[baprs]-|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|Bearer\s+|authorization\s*[:=]\s*Basic\s+|(?:api[_ -]?key|pass(?:word|phrase)|access[_ -]?token|secret(?:[_ -]?(?:access[_ -]?)?key)?)\s*(?:[:=]|\bis\b))|[a-z\d_-]{40,}/i;
// Omit the entire utterance, including a URL's credentials/query or adjacent
// prose. An index and actor survive, but this turn cannot support any claim.
export const contactLiteral = /(?:[\p{L}\p{N}._%+'-]@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)|[a-z0-9]\.(?:com|org|net|edu|gov|io|dev|app|test)\b)/iu;
