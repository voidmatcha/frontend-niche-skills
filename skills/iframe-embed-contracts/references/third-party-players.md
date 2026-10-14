# Third-party player embeds

Use this reference after `iframe-embed-contracts` item 10 triggers on a hosted video player (YouTube IFrame player as the worked case) whose URL parameters or UI do not match the page's design.

## Parameters force behavior on, not off

- `cc_load_policy=1` shows captions by default "even if the user has turned captions off". The parameter reference documents no "off" value and says "The default behavior is based on user preference", so `cc_load_policy=0` or omitting it leaves the viewer's own caption setting and the video's defaults in effect. Captions can then render over the page's own synced subtitles.
- `controls=0` means "Player controls do not display in the player": the control bar only. The reference lists `modestbranding` and `showinfo` as "deprecated and are no longer functional", so no documented parameter removes the title or logo chrome.

## Undocumented caption workaround

- In one production embed, calling the player's `unloadModule('captions')` (and `'cc'`) hid the captions, but they came back after pause then play. Repeating the call on every `PLAYING` state change kept them off across three replays and one seek on a public captioned video.
- `unloadModule` does not appear in the IFrame Player API reference, which documents only `getOptions`/`getOption`/`setOption` for the `captions` module. Treat it as an unsupported internal that can break without notice: guard it with a `typeof` check and keep a browser test that fails if captions reappear.

## Player chrome on hover and at playback start

- In the same tests the player drew its title, center play/pause, and logo chrome on hover and briefly at each playback start; its autohide class landed about 3.0–3.5 s after play began, wherever the pointer was.
- `pointer-events: none` on the iframe stopped the hover chrome but not the play-start chrome, and the page then needed its own click layer, with keyboard access, to pause and resume.
- These timings are observations from one setup, not documented behavior. Re-measure before relying on them.

## Sources

- YouTube embedded player parameters — `cc_load_policy` ("Setting the parameter's value to 1 causes closed captions to be shown by default, even if the user has turned captions off. The default behavior is based on user preference."), `controls=0` ("Player controls do not display in the player"), and `modestbranding`/`showinfo` listed as "deprecated and are no longer functional" (checked 2026-10-14): <https://developers.google.com/youtube/player_parameters>
- YouTube IFrame Player API reference — module options are `getOptions()`/`getOption()`/`setOption()`, the `captions` module is the only documented one (options `fontSize` and `reload`), and no `unloadModule` method is documented (checked 2026-10-14): <https://developers.google.com/youtube/iframe_api_reference>
