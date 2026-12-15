/**
 * The page's audio session: Safari's Audio Session API (iOS 17 and later), a no-op elsewhere.
 * 'playback' keeps music and cues in one category, so the game's own Sound and Music switches
 * decide what is heard (as in the earlier build), instead of the music following one rule and
 * the cues another.
 *
 * January, voice tricks: microphone capture needs the session handled here. Inside the gesture
 * that starts listening, set the type to 'play-and-record' before getUserMedia; when the stream
 * stops, set it back to 'playback' and resume the AudioContext, which iOS may have suspended or
 * rerouted to the earpiece while recording.
 */
type SessionNavigator = Navigator & { readonly audioSession?: { type: string } };

export function preferPlaybackSession(nav: Navigator): void {
  const session = (nav as SessionNavigator).audioSession;
  if (session) session.type = 'playback';
}
