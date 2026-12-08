export function personalPilotSettings(env?:NodeJS.ProcessEnv): {scope:string;epoch:string;owner:string;key:string;zone:string;aliases:string[]};
export const selectedModel: "gpt-4.1-mini-2025-04-14";
export const selectedBudget: "whole-v2/omit-contact-turns/1-request/32768-input/2048-output";
export function personalImportSettings(env?:NodeJS.ProcessEnv): ReturnType<typeof personalPilotSettings> &
  ({model:null} | {model:typeof selectedModel;modelKey:string});
export function issuePilotGrant(epoch:string,root?:string):Promise<void>;
export function reservePilotGrant(epoch:string,root?:string):Promise<void>;
