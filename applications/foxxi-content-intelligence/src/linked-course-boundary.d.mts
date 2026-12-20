export const FOXXI_LINKED_ASK: '/api/linked-course/v1/ask';
export type LinkedQuestion = Readonly<{placement:string; selection:string; question:string}>;
export type ScopedGraph = Readonly<{tenantId:string; peerId:string; ltiIssuer:string; ltiClientId:string; ltiDeploymentId:string;
  ltiContextId:string; ltiResourceLinkId:string; sourceId:string; revision:string}>;
export type LinkedActor = Readonly<{subject:string; tenantId:string; sessionEpoch:string; issuer:string}>;
export type LinkedCitation = Readonly<{sourceId:string; revision:string; sectionId:string; title:string; href:string; excerpt:string}>;
export type LinkedResult = Readonly<{status:'grounded'|'no-evidence'; answer:string|null; citations:ReadonlyArray<LinkedCitation>}>;
export type LinkedEvidence = (scope:ScopedGraph,sectionId:string,question:string)=>Promise<LinkedResult>;
export interface LinkedSourceRuntime {
  resolve(actor:LinkedActor, locator:Pick<LinkedQuestion,'placement'|'selection'>):Promise<Readonly<{
    generation:string; providerOrigin:string; placement:Readonly<{scope:ScopedGraph;sectionId:string}>; evidence:LinkedEvidence
  }>|null>;
}
export type BrowserIdentity = Readonly<{epoch:string; bearer:string}>;
export declare function createIsolatedFoxxiLinkedAsk(config:{
  enabled:boolean; origin:string; authenticate(h:Readonly<{authorization:string|null; cookie:string|null; origin:string}>):Promise<LinkedActor|null>;
  admit(scope:Readonly<{subject:string;tenantId:string}>):Promise<boolean>|boolean;
  resolve: LinkedSourceRuntime['resolve'];
}): (request:Request)=>Promise<Response>;
export declare function createLinkedSingleTurnController(config:{origin:string; providerOrigin:string;
  post:typeof fetch; session:()=>BrowserIdentity|null; view:(result:LinkedResult|null)=>void;
}): Readonly<{ask(input:LinkedQuestion):Promise<boolean>;clear():void}>;

