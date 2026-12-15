# Distraction Blocker for Chromium Browsers

A Manifest V3 browser extension that blocks distracting websites, including YouTube and Instagram by default.

## Load it in Chromium

1. Open `extensions`.
2. Enable **Developer mode** in the top-right.
3. Click **Load unpacked**.
4. Select this project folder.
5. Pin **Distraction Blocker** from the extensions menu.

## Use it

- Use the popup switch to enable or pause blocking.
- Add a website such as `youtube.com` or `reddit.com` to block the whole site.
- Add a website with a path, such as `youtube.com/shorts` or `instagram.com/reels`, to block only that part of the site.
- Remove websites from the popup list, unless blocking is locked (see below).
- Upload your own image or GIF to show on the blocked page, or go back to the default.

## Stay committed

Two optional settings in the popup make blocking harder to switch off. You can use either one or both.

### Minimum blocking time

Turn on **Minimum blocking time** and set how long, from 1 minute up to 72 hours. When you turn blocking on, it stays on until that time is up, and the popup counts down the time left. Turning the setting on while blocking is already on starts the timer straight away.

While the timer is running:

- blocking can't be turned off;
- the timer can't be changed or switched off;
- websites can't be removed, but new ones can still be added.

### Maths puzzles

Turn on **Maths puzzles to turn off** and blocking can only be turned off by answering 10 maths questions. They appear one at a time, and each one has to be answered correctly before the next appears. As soon as you type the right answer, the next question appears without pressing Enter. **Cancel** starts again from question 1 with new questions.

Each question has two numbers, both 144 or under, and a whole-number answer:

- **Addition and subtraction:** numbers up to 144; subtraction answers are never negative.
- **Multiplication:** both numbers from 2 to 12.
- **Division:** a number up to 144 divided by a number from 2 to 12.

While blocking is on, this setting can't be switched off and websites can't be removed, but new ones can still be added.

### Using both

The timer comes first: blocking can't be turned off at all until the time is up, and after that, the 10 questions must be answered.
