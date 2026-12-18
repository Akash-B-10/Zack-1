# How a Broken Bone Heals — 3D Medical Short (1080x1920, 30 fps)

A 45–60 second 3D medical animation Short built in Three.js + Playwright + FFmpeg, styled after bright-studio medical explainers:
- **Visual Style:** Clean sky-blue radial studio backdrop, realistic skin texture with fine pores & hair, smooth anatomical cutaway revealing the tibia bone, macro biological close-ups, and smooth zoom-out reveal.
- **8 Synchronized Shots:** Bone fracture snap → ruptured vessels & bleeding → hematoma blood clot & fibrin web → immune cleanup & capillary sprouts → soft cartilage callus → osteoblast calcium mineralization (hard callus) → bone remodeling → fully healed leg reveal.
- **Automatic Voiceover:** Includes `generate_vo.py` using Microsoft Neural TTS (`edge-tts`) so GitHub Actions automatically generates `voiceover.mp3` from `script.json`. Want to use your own recording? Simply add your own `voiceover.mp3` to the root folder before running.

## Run in GitHub Actions
1. Create a new GitHub repository and upload all files from this zip (keep `.github/workflows/render.yml` at that exact path).
2. Go to **Actions → Render Short → Run workflow**.
   - Choose **`board`** first (~5 min) to preview one frame per shot (`storyboard` artifact).
   - Choose **`full`** (roughly 1–2 hours on the free runner) to render `final.mp4` (`final-short` artifact). Finished parts are automatically cached if a run times out.

## Run Locally (Windows / Mac / Linux)
Install Node.js LTS, FFmpeg, and Python 3.10+, then run:
```bash
pip install numpy edge-tts gTTS
npm install
npx playwright install chromium
python generate_vo.py script.json voiceover.mp3
python align_fallback.py voiceover.mp3 script.json
node film-render.js board
node film-render.js all
```
