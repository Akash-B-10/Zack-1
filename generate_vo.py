"""Generate a crisp studio-style neural voiceover (voiceover.mp3) from script.json.

Usage:
  python generate_vo.py script.json voiceover.mp3 [--voice en-US-AndrewNeural] [--rate +2%]

If voiceover.mp3 already exists and --force is not passed, it keeps the existing file
so you can drop in your own custom recording anytime.
"""
import asyncio
import json
import os
import subprocess
import sys

def get_arg(flag, default):
    if flag in sys.argv:
        i = sys.argv.index(flag)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default

script_path = sys.argv[1] if len(sys.argv) > 1 else "script.json"
out_path = sys.argv[2] if len(sys.argv) > 2 else "voiceover.mp3"
voice = get_arg("--voice", "en-US-AndrewNeural")
rate = get_arg("--rate", "+2%")
force = "--force" in sys.argv

if os.path.exists(out_path) and os.path.getsize(out_path) > 10000 and not force:
    print(f"Using existing {out_path} ({os.path.getsize(out_path)} bytes).")
    sys.exit(0)

entries = json.load(open(script_path, encoding="utf-8"))
lines = [text.strip() for _, text in entries if text.strip()]
full_text = " ".join(lines)

async def synth_edge_tts():
    import edge_tts
    os.makedirs("_vo_tmp", exist_ok=True)
    parts = []
    # Synthesize line by line with clean 0.28s pauses for crisp Shorts pacing & accurate alignment
    for idx, line in enumerate(lines):
        mp3_i = os.path.join("_vo_tmp", f"line_{idx:02d}.mp3")
        wav_i = os.path.join("_vo_tmp", f"line_{idx:02d}.wav")
        comm = edge_tts.Communicate(line, voice=voice, rate=rate)
        await comm.save(mp3_i)
        # Trim trailing silence gently and add a consistent 0.24s breath pause
        subprocess.run([
            "ffmpeg", "-y", "-loglevel", "error", "-i", mp3_i,
            "-af", "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,apad=pad_dur=0.24",
            "-ar", "44100", "-ac", "1", wav_i
        ], check=True)
        parts.append(wav_i)
    list_file = os.path.join("_vo_tmp", "list.txt")
    with open(list_file, "w", encoding="utf-8") as lf:
        for p in parts:
            lf.write(f"file '{os.path.abspath(p)}'\n")
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
        "-i", list_file, "-c:a", "libmp3lame", "-b:a", "192k", out_path
    ], check=True)

def synth_gtts_fallback():
    from gtts import gTTS
    tts = gTTS(text=full_text, lang="en", slow=False)
    tts.save(out_path)

try:
    asyncio.run(synth_edge_tts())
    print(f"Generated neural voiceover with edge-tts ({voice}) -> {out_path}")
except Exception as e:
    print(f"edge-tts failed ({e}), falling back to gTTS...")
    synth_gtts_fallback()
    print(f"Generated fallback voiceover with gTTS -> {out_path}")

dur = subprocess.run(
    ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out_path],
    capture_output=True, text=True
).stdout.strip()
print(f"Voiceover duration: {dur}s")
