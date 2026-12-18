"""Align a voice-over to script.json WITHOUT pocketsphinx (only ffmpeg + numpy).

usage: python align_fallback.py <audio> script.json [--tail 0.5]
writes: vo.wav, mix.wav, words.json, data.js (WORDS, CHUNKS, ENV, AUDIO_DUR, LINES)

How it works: finds the voiced stretches and the pauses between them, then matches the
punctuation breaks of the script (. , ... -) to those pauses with a small dynamic program
(pause length + how long the words in between should take), and spreads the words inside
each stretch by syllable count.
"""
import json, math, re, subprocess, sys, wave
import numpy as np

audio, script = sys.argv[1], sys.argv[2]
tail = float(sys.argv[sys.argv.index('--tail') + 1]) if '--tail' in sys.argv else 0.5
run = lambda *a: subprocess.run(a, check=True)
run('ffmpeg', '-y', '-loglevel', 'error', '-i', audio, '-ac', '1', '-ar', '44100', 'vo.wav')
wv = wave.open('vo.wav'); sr = wv.getframerate()
a = np.frombuffer(wv.readframes(wv.getnframes()), dtype=np.int16).astype(float) / 32768
dur = len(a) / sr
total = round(dur + tail, 2)
run('ffmpeg', '-y', '-loglevel', 'error', '-i', 'vo.wav', '-af',
    f'aformat=channel_layouts=stereo,apad=whole_dur={total},loudnorm=I=-15:TP=-1.5:LRA=11',
    '-ar', '44100', '-t', str(total), 'mix.wav')

# ---------- tokens ----------
toks, line_of = [], []
entries = json.load(open(script, encoding='utf-8'))
for li, (sp, phrase) in enumerate(entries):
    phrase = phrase.replace('—', '— ').replace('-', ' ')
    for w in phrase.split():
        toks.append((w.strip('"“”'), sp)); line_of.append(li)
n = len(toks)

def syll(w):
    w = re.sub(r"[^a-z]", '', w.lower())
    if not w: return 0
    g = len(re.findall(r'[aeiouy]+', w))
    if w.endswith('e') and not w.endswith(('le', 'ee')) and g > 1: g -= 1
    return max(1, g)
weight = [0.6 + syll(w) for w, _ in toks]
def brk(w):
    if re.search(r'[.?!…]["”]?$', w): return 2
    if re.search(r'[,;:—]["”]?$', w): return 1
    return 0
brks = [brk(w) for w, _ in toks]
brks[-1] = 0                                   # end of film is not a pause between words
bidx = [i for i in range(n) if brks[i]]        # tokens followed by a pause
P = len(bidx)

# ---------- voiced segments ----------
hop = int(sr * 0.01)
fr = len(a) // hop
rms = np.sqrt((a[:fr * hop].reshape(fr, hop) ** 2).mean(axis=1))
ref = np.percentile(rms[rms > 0.005], 95)
voiced = rms > 0.05 * ref
GMIN = 9                                       # pauses shorter than 90 ms are part of the words
segs, i = [], 0
while i < fr:
    if voiced[i]:
        j = i
        while j < fr and voiced[j]: j += 1
        segs.append([i, j]); i = j
    else: i += 1
merged = [segs[0]]
for s in segs[1:]:
    if s[0] - merged[-1][1] < GMIN: merged[-1][1] = s[1]
    else: merged.append(s)
segs = [(s[0] / 100, s[1] / 100) for s in merged if (s[1] - s[0]) >= 4]
K = len(segs)
sdur = [b - a_ for a_, b in segs]
gaps = [(segs[k][1], segs[k + 1][0], segs[k + 1][0] - segs[k][1]) for k in range(K - 1)]
G = len(gaps)
print(f'{K} voiced stretches, {G} pauses, {P} punctuation breaks in the script')
r = sum(sdur) / sum(weight)                    # seconds per weight unit

def vd(g0, g1):                                # voiced time after gap g0 up to and including stretch g1 (g=-1: from start)
    return sum(sdur[g0 + 1:g1 + 1])
def wsum(b0, b1):                              # weight of tokens after break index b0 up to break index b1 (b=-1 start, P end)
    t0 = 0 if b0 < 0 else bidx[b0] + 1
    t1 = n if b1 >= P else bidx[b1] + 1
    return sum(weight[t0:t1])
LAM, KH, KS, ABS_H, ABS_S, SKIP = 4.0, 3.0, 1.5, 6.0, 0.6, 1.2
def seg_cost(b0, g0, b1, g1):
    v, w = vd(g0, g1), wsum(b0, b1)
    return LAM * (math.log((v + 0.05) / (w * r + 0.05))) ** 2
def skip_cost(g0, g1):                         # unassigned pauses strictly between g0 and g1
    return SKIP * sum(min(gaps[g][2], 0.7) for g in range(g0 + 1, g1))
def absent(b0, b1):                            # breaks strictly between b0 and b1 left without a pause
    return sum(ABS_H if brks[bidx[b]] == 2 else ABS_S for b in range(b0 + 1, b1))

INF = 1e18
f = {(-1, -1): 0.0}; back = {}
for j in range(P):
    kind = KH if brks[bidx[j]] == 2 else KS
    for m in range(G):
        best, arg = INF, None
        for (jb, gm), c in list(f.items()):
            if jb >= j or gm >= m: continue
            v = c + seg_cost(jb, gm, j, m) + skip_cost(gm, m) + absent(jb, j) - kind * min(gaps[m][2], 0.7)
            if v < best: best, arg = v, (jb, gm)
        if arg is not None: f[(j, m)] = best; back[(j, m)] = arg
final, farg = INF, None
for (jb, gm), c in f.items():
    v = c + seg_cost(jb, gm, P, K - 1) + skip_cost(gm, G) + absent(jb, P)
    if v < final: final, farg = v, (jb, gm)
anchors, cur = [], farg
while cur != (-1, -1):
    anchors.append(cur); cur = back[cur]
anchors = anchors[::-1]                         # [(break_index, gap_index), ...]
print('matched breaks:', len(anchors), 'of', P)

# ---------- words inside each span ----------
def spans():
    prev_b, prev_g = -1, -1
    for b, g in anchors + [(P, K - 1)]:
        yield prev_b, prev_g, b, g
        prev_b, prev_g = b, g
W = [None] * n
for b0, g0, b1, g1 in spans():
    t0 = 0 if b0 < 0 else bidx[b0] + 1
    t1 = n if b1 >= P else bidx[b1] + 1
    ss = list(range(g0 + 1, g1 + 1))            # stretches that belong to this span
    if not ss or t0 >= t1: continue
    wts = weight[t0:t1]; tot = sum(wts); span_v = sum(sdur[k] for k in ss)
    def real(c, side):                          # speech-time c (0..span_v) -> real time
        acc = 0.0
        for k in ss:
            if c <= acc + sdur[k] + 1e-9:
                if side == 'end' or c > acc + 1e-9: return segs[k][0] + (c - acc)
                return segs[k][0] + (c - acc)
            acc += sdur[k]
        return segs[ss[-1]][1]
    c = 0.0
    for t, w in zip(range(t0, t1), wts):
        c0, c1 = c, c + w / tot * span_v; c = c1
        W[t] = [round(real(c0, 'start'), 2), round(real(c1, 'end'), 2), toks[t][0], toks[t][1]]
# fill anything left over (should not happen)
for t in range(n):
    if W[t] is None:
        W[t] = [round(W[t - 1][1], 2), round(W[t - 1][1] + 0.2, 2), toks[t][0], toks[t][1]]
for t in range(n):
    if W[t][1] <= W[t][0]: W[t][1] = round(W[t][0] + 0.08, 2)

json.dump(W, open('words.json', 'w'))
LINES = []
for li in range(len(entries)):
    ws = [W[t] for t in range(n) if line_of[t] == li]
    LINES.append([ws[0][0], ws[-1][1]])

# ---------- caption chunks (up to 3 words, break on punctuation or speaker change) ----------
ch, cur = [], []
for i, w in enumerate(W):
    cur.append(i); nx = W[i + 1] if i + 1 < len(W) else None
    if len(cur) == 3 or re.search(r'[.,?!…—]$', w[2]) or not nx or nx[3] != w[3]:
        ch.append([W[cur[0]][0], W[cur[-1]][1], cur]); cur = []

# ---------- loudness envelope (lip sync / effects) ----------
env = []
for fi in range(int(total * 30) + 2):
    s = a[int(fi / 30 * sr):int((fi + 1) / 30 * sr)]
    env.append(float(np.sqrt((s ** 2).mean())) if len(s) else 0.0)
env = np.array(env); env = np.clip(env / max(1e-6, np.percentile(env[env > 0.01], 95)), 0, 1)
open('data.js', 'w').write(
    f'export const WORDS={json.dumps(W)};\nexport const CHUNKS={json.dumps(ch)};\n'
    f'export const ENV={json.dumps([round(x, 2) for x in env])};\nexport const AUDIO_DUR={dur:.2f};\n'
    f'export const LINES={json.dumps(LINES)};\n')
print(f'{len(W)} words, {len(ch)} caption chunks, audio {dur:.2f}s, video {total}s -> data.js, mix.wav')
for li, (s, e) in enumerate(LINES):
    print(f'{li:2d} {s:6.2f}-{e:6.2f}  {entries[li][1][:60]}')
