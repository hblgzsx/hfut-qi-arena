export const AUTOMATIC_SPEECH_FAILED='qi-automatic-speech-failed';
export function pauseAutomaticSpeech(message:string){window.dispatchEvent(new CustomEvent(AUTOMATIC_SPEECH_FAILED,{detail:message}));}
