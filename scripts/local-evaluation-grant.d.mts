export type EvaluationGrant = {scope:string; ticket:string; until:number};
export function evaluationScope(env?:NodeJS.ProcessEnv):string;
export function claimEvaluation(code:string):Promise<EvaluationGrant>;
export function checkEvaluation(grant:EvaluationGrant):Promise<void>;
export function revokeEvaluation():Promise<void>;
export function issueEvaluation():Promise<string>;
