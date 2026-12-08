<div align="center">

# Tecla Certa

**A browser extension that turns YouTube piano tutorials into a scored game.**

[![Website](https://img.shields.io/badge/Website-open-D4AF37?style=for-the-badge&labelColor=0a0a0a)](https://teclacerta.vercel.app)
[![Download](https://img.shields.io/badge/Download-TeclaCerta.zip-D4AF37?style=for-the-badge&labelColor=0a0a0a)](TeclaCerta.zip?raw=true)
![Chrome and Edge](https://img.shields.io/badge/Chrome%20and%20Edge-extension-c9d1d9?style=for-the-badge&labelColor=0a0a0a)
![License](https://img.shields.io/badge/license-MIT-c9d1d9?style=for-the-badge&labelColor=0a0a0a)

</div>

## Overview

The tutorial video fills the screen, you play your real keyboard, and a scoreboard at the top shows how many notes you hit, like 10 / 12. The interface is in Portuguese.

## Install

1. [Download TeclaCerta.zip](TeclaCerta.zip?raw=true) and extract it to a permanent folder
2. Open `chrome://extensions` and turn on Developer mode
3. Click Load unpacked and choose the `TeclaCerta` folder
4. Open a tutorial on YouTube, or reload the tab if it was already open

## Play

1. Click the Tecla Certa button in the corner of the page, or the extension icon
2. Click the microphone button and play a key to test it
3. Click the fullscreen play button

The video is muted during a round so the microphone does not hear the tutorial itself. With headphones the sound can stay on.

## What you see on screen

1. Notes hit over notes requested
2. Each note on a display, gold when you hit it and red when you miss
3. The rating of every touch, your streak, your points and the last note heard
4. At the end, a rank, the video record and a list of mistakes that rewinds the video to the point you choose

## How it works

The extension reads frames from the video itself and watches the color of each key on the drawn keyboard. Calibration uses the black keys, in groups of two and three, to work out which note is which. Microphone audio goes through a multi note pitch detector and then through a check against the notes the video is asking for. Everything runs in the browser, and no image or audio is ever sent to a server.

## Limits

1. It works with falling note tutorials that color the keys of the keyboard drawn at the bottom
2. The microphone makes more mistakes with large chords, held pedal and noisy rooms
3. A note counts in any octave
4. It does not work on phones

## Development

The extension code lives in the `extension` folder. Run `npm test` for the tests of keyboard reading, note detection and scoring. The `public` folder keeps the first version, built as a website.

Fonts in `extension/fonts` keep their own licenses, included next to the files.

## License

MIT. See [LICENSE](LICENSE).

<div align="center">

Built by [Samuel Pedroso](https://github.com/Samuelpedroso-dev) · [LinkedIn](https://linkedin.com/in/samuelpedroso)

</div>
