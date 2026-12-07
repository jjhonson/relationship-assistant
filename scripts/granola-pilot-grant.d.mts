export function personalPilotSettings(env?:NodeJS.ProcessEnv): {scope:string;epoch:string;owner:string;key:string;zone:string;aliases:string[]};
export const personalImportSettings: typeof personalPilotSettings;
export function issuePilotGrant(epoch:string,root?:string):Promise<void>;
export function reservePilotGrant(epoch:string,root?:string):Promise<void>;
