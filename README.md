<p align="center"><img src="docs/hero.svg" alt="AutoDub — Live audio translation for Chrome" width="100%"></p>

<p align="center"><a href="https://github.com/palizdan/AutoDub/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/palizdan/AutoDub?style=flat-square&color=256fea"></a> <img alt="Chrome" src="https://img.shields.io/badge/Chrome-116%2B-256fea?style=flat-square"> <img alt="License" src="https://img.shields.io/badge/License-MIT-256fea?style=flat-square"> <a href="https://palizdan.com/"><img alt="Design by Yasin" src="https://img.shields.io/badge/Design%20by-Yasin-256fea?style=flat-square"></a></p>

<p align="center"><a href="https://github.com/palizdan/AutoDub/releases/download/v1.6.1/AutoDub-1.6.1.zip"><strong>⬇ Download AutoDub 1.6.1 · دانلود افزونه</strong></a> &nbsp;·&nbsp; <a href="#english">English guide</a> &nbsp;·&nbsp; <a href="#فارسی--راهنمای-نصب">راهنمای فارسی</a></p>

---

## فارسی | راهنمای نصب

AutoDub افزونه‌ای متن‌باز برای دوبلهٔ زندهٔ صدای تب مرورگر با Gemini است. می‌توانید ویدئوهای انگلیسی یوتیوب را به فارسی گوش کنید و سرعت دوبله، بلندی صدای ترجمه و پس‌زمینه را تنظیم کنید.

### ۱. نصب در کروم

1. [فایل ZIP افزونه را دانلود کنید](https://github.com/palizdan/AutoDub/releases/download/v1.6.1/AutoDub-1.6.1.zip) و از حالت فشرده خارج کنید.
2. در نوار آدرس کروم، `chrome://extensions` را باز کنید.
3. **Developer mode** را روشن کنید؛ سپس **Load unpacked** را بزنید و پوشهٔ AutoDub را که فایل `manifest.json` در آن قرار دارد انتخاب کنید.
4. آیکون AutoDub را از منوی افزونه‌ها در نوار ابزار سنجاق کنید.

### ۲. اتصال به Gemini

1. به [Google AI Studio](https://aistudio.google.com/apikey) بروید و با حساب گوگل خود یک کلید API ایجاد کنید.
2. در AutoDub، بخش **Gemini API key → Show** را باز کنید؛ کلید را وارد و ذخیره کنید. کلید را برای دیگران ارسال نکنید.
3. در تنظیمات ترجمه ابتدا Gemini 3.5 را انتخاب کنید. Gemini 4 برای مقایسهٔ کیفیت و زبان فارسی روان‌تر آزمایشی است. دسترسی، سهمیه و هزینه تابع حساب Google شماست؛ اشتراک Gemini لزوماً به معنی اعتبار API نیست.

### ۳. دوبلهٔ ویدئو

ویدئویی را در یوتیوب یا تب دیگری باز کنید؛ در AutoDub زبان **Persian** را انتخاب کرده و **Start dubbing** را بزنید. دکمهٔ آبی کنار CC در پخش‌کنندهٔ یوتیوب تنظیمات سریع را باز می‌کند. اگر کروم شروع ضبط از این منو را مجاز ندانست، بار اول افزونه را از نوار ابزار کروم باز کنید و دوبله را شروع کنید.

| کنترل | کاربرد |
| --- | --- |
| Speed | تغییر سرعت دوبله از ۰٫۸۵ تا ۱٫۲۵ برابر |
| Dub voice | تنظیم بلندی صدای ترجمه |
| Background | تنظیم بلندی صدای اصلی و افکت‌ها |
| Original mix | پخش تمام صدای اصلی ویدئو در کنار ترجمه |
| Background focus | کاهش گفتار متمرکز در کانال استریو؛ جداسازی کامل تضمین نمی‌شود |
| Auto duck | کاهش صدای اصلی هنگام پخش گفتار ترجمه‌شده |
| Usage statistics | مشاهدهٔ زمان و الگوی استفاده؛ آمار فقط در مرورگر ذخیره می‌شود |

**حریم خصوصی:** فقط هنگام شروع دوبله، صدای تب انتخاب‌شده برای ترجمه به API رسمی Gemini ارسال می‌شود. کلید API، آمار و تنظیمات شما در مرورگر ذخیره می‌شوند؛ کلید یا داده‌های حساب کسی در فایل دانلودی وجود ندارد. افکت‌های اصلی به‌صورت هم‌زمان با تصویر پخش می‌شوند؛ ترجمه می‌تواند کمی تأخیر داشته باشد. افزونه غیررسمی و آزمایشی است.

---

## English

AutoDub is an open-source Chrome extension for live speech-to-speech translation using Google's Gemini API. It supports a range of target languages, including Persian, with a compact audio mixer and a YouTube player shortcut.

### Install

1. [Download AutoDub 1.6.1 (ZIP)](https://github.com/palizdan/AutoDub/releases/download/v1.6.1/AutoDub-1.6.1.zip) and extract it.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** and click **Load unpacked**. Select the extracted AutoDub folder containing `manifest.json`.
4. Pin AutoDub in the Chrome toolbar.

### Connect and start

1. Get your own Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. Open **Gemini API key → Show**, paste your key and save it locally. Never share it.
3. Play a video, select the target language, then click **Start dubbing**. Use the blue AutoDub control next to CC on YouTube. If Chrome requires an explicit toolbar action to grant tab capture, start dubbing from the toolbar first.
4. Choose Gemini 3.5 or experimental Gemini 4 from Translation settings. Stop and restart when changing the engine or translation style.

| Feature | What it does |
| --- | --- |
| Speech speed | 0.85–1.25× with pitch-conscious time stretching |
| Audio mixer | Independent translated voice and source ambience volumes |
| Background focus | Reduces centered dialogue; not full neural source separation |
| Auto duck | Lowers source sound while translated voice plays |
| Usage statistics | Local listening trends, languages, source domains and hours |

AutoDub sends the selected tab's audio to Google's Gemini API only while dubbing is running. The YouTube content script scopes itself to the player interface. It does not retrieve the user's account or transcripts. The API key and usage records stay in local browser storage; use your own key. API availability, quality, quota and billing depend on the provider and account. Original effects follow the video; translated speech may lag. AutoDub is experimental, not an official Google or YouTube extension.

---

<p align="center"><strong>Design by <a href="https://palizdan.com/">Yasin</a></strong> · <a href="https://github.com/palizdan/AutoDub/releases">Releases</a> · <a href="https://github.com/palizdan/AutoDub/issues">Issues</a></p>

## License & credits

MIT. Derived from [ALAD](https://github.com/navidseyedain/ALAD) by Navid Seyedain; the original copyright and license are retained in `LICENSE`. Phosphor icons are provided under their MIT license in `icons/phosphor/LICENSE`. AutoDub interface design: [Yasin](https://palizdan.com/).
