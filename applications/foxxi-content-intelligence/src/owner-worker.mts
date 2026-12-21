import {recoverSignedRequest,trustedAddressMap} from './auth.ts';
import {immutableCourseReader} from './immutable-linked-course.ts';
import {composeFoxxiNativeGraph} from './linked-native-runtime.mjs';
import {createFoxxiGraphAuthority} from './private-native-graph-authority.mjs';

/** Private startup adapter; deliberately not mounted on a public or generic LTI route. */
export function preparePrivateOwnerWorker(config) {
 const {enabled,tenant,viewerOrigin,ownPod,fixedPeer,nativeFor,readFreshDirectory,readNativeLearner,readPersistedSource,adminWebId,commandAudience,clock}=config;
 if(enabled!==true || ![readFreshDirectory,readNativeLearner,readPersistedSource,nativeFor,clock].every(f=>typeof f==='function'))return null;
 const source=composeFoxxiNativeGraph({enabled,tenant,audience:viewerOrigin,nativeFor,clock,receiver:undefined,source:{
  ownPod,fixedPeer,readPersistedSource,makeImmutableReader:immutableCourseReader,
  makeAuthority:({readOwnPublication})=>createFoxxiGraphAuthority({enabled,fixedPlacement:fixedPeer,commandAudience,adminWebId,
      recoverSignedRequest,trustedAddressMap,readDirectory:readFreshDirectory,nativeFor,readOwnPublication,readLearner:readNativeLearner,now:clock}),
 }})?.protectedSource;
 return source ? Object.freeze({command:source.ownerCommand,authorize:source.authorize,read:source.read}) : null;
}
