# AutoDub

Live AI audio translation for Chrome. Design by [Yasin](https://palizdan.com/).

## Install

1. Download and extract this repository.
2. Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose the folder containing `manifest.json`.
3. Open an audio or video tab. Click AutoDub, enter your own Gemini API key and save it. Choose a language and start dubbing.

## Controls

- Gemini 3.5 Live Translate (original engine) and Gemini 4 Live Translate (experimental).
- Speech tempo: 0.85–1.25×; independent dub and background volume.
- Original mix, speech-reduced stereo background focus, or automatic ducking while translated speech plays.
- Speech clarity and experimental Iranian Persian translation guidance with Gemini 4.
- AutoDub’s blue player button opens the extension on YouTube. If Chrome prevents starting capture from the player, open AutoDub in the Chrome toolbar first.
- Redesigned local usage dashboard with listening trends, languages, source websites and activity hours.

The YouTube content script adds a player button only; it does not read video transcripts, account information or start audio capture. AutoDub sends audio from the selected tab directly to Google's Gemini API while dubbing is running. API keys are stored in the user's local browser extension storage, not in this repository. API model availability, limits and billing depend on the user's own Google account; audio processing and translation quality are not guaranteed. Background focus is not full neural source separation. Original effects follow the video; translated speech may lag.

## Credits and license

Derived from [ALAD](https://github.com/navidseyedain/ALAD) by Navid Seyedain (MIT). The original license is retained in `LICENSE`. Phosphor icons are provided under their own MIT license in `icons/phosphor/LICENSE`. AutoDub interface design: [Yasin](https://palizdan.com/).
