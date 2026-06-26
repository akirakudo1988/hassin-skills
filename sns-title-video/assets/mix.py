#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Mix narration (Gemini TTS) over Lyria 3 BGM with sidechain ducking, then output
mix_voice_bgm.wav. Auto-aligns Lyria's drop to the reveal scene and time-fits
each narration line (atempo, no pitch change).

Inputs (in cwd):  meta.json, voice/manifest.json, voice/<id>.wav, lyria_raw.*
Optional bgm.json: {"offset": <sec>} to override auto BGM window.
Run: python3 mix.py
"""
import numpy as np, json, os, subprocess, glob, sys
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, resample_poly

SR = 44100
meta = json.load(open('meta.json'))
DUR = float(meta['dur']); N = int(SR * DUR)
scenes = meta.get('scenes', [])
reveal = next((s['in'] for s in scenes if s['type'] == 'reveal'), 4.2)

def sh(c): subprocess.run(c, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def lp(x, fc, o=2): return sosfilt(butter(o, fc/(SR/2), btype='low', output='sos'), x)
def hp(x, fc, o=2): return sosfilt(butter(o, max(fc,10)/(SR/2), btype='high', output='sos'), x)
def load44(path, stereo=True):
    sr, x = wavfile.read(path); x = x.astype(np.float64)
    if x.ndim == 1: x = x[:, None]
    if np.max(np.abs(x)) > 1.5: x = x/32768.0
    if sr != SR: x = resample_poly(x, SR, sr, axis=0)
    if stereo and x.shape[1] == 1: x = np.repeat(x, 2, axis=1)
    if not stereo: x = x.mean(1)
    return x

# ---- BGM: choose window so Lyria's biggest energy jump (drop) lands on reveal ----
raw = (glob.glob('lyria_raw.*') or [None])[0]
if not raw: print("no lyria_raw.* — run gen-bgm-lyria.mjs"); sys.exit(1)
bgmcfg = json.load(open('bgm.json')) if os.path.exists('bgm.json') else {}
offset = bgmcfg.get('offset', None)
if offset is None:
    sh(['ffmpeg','-y','-i',raw,'-ar',str(SR),'-ac','1','_lyria_mono.wav'])
    _, m = wavfile.read('_lyria_mono.wav'); m = m.astype(float)/32768
    tracklen = len(m)/SR
    maxstart = max(0.0, tracklen - DUR - 0.5)          # window must fit inside the track
    w = SR; rms = np.array([np.sqrt(np.mean(m[i:i+w]**2)) for i in range(0, len(m)-w, w)])
    rms = rms/(rms.max() or 1)
    # biggest jump into a high-energy second = the drop, but only among windows that fit
    drop = round(reveal)
    if len(rms) > 3:
        jumps = [((rms[i]-rms[i-1]) + (rms[i] if rms[i] > 0.5 else 0)
                  if (i - reveal) <= maxstart else -9) for i in range(1, len(rms))]
        drop = int(np.argmax(jumps)) + 1
    offset = min(max(0.0, drop - reveal), maxstart)     # clamp so BGM never runs out
    print(f"auto BGM offset={offset:.1f}s (drop≈{drop}s -> reveal {reveal:.1f}s, tracklen={tracklen:.0f}s)")
sh(['ffmpeg','-y','-stream_loop','-1','-i',raw,'-ss',str(offset),'-t',str(DUR+1),'-ar',str(SR),'-ac','2','_bgm44.wav'])  # loop so short tracks still cover full duration
bgm = load44('_bgm44.wav', True)
if len(bgm) < N: bgm = np.vstack([bgm, np.zeros((N-len(bgm),2))])
else: bgm = bgm[:N]
fi, fo = int(0.05*SR), int(1.3*SR)
bgm[:fi] *= np.linspace(0,1,fi)[:,None]; bgm[-fo:] *= np.linspace(1,0,fo)[:,None]

# ---- VOICE: time-fit each line and place at its scene head ----
man = json.load(open('voice/manifest.json'))
voice = np.zeros((N,2)); present = np.zeros(N)
for L in man:
    fit = L.get('fit', L['dur']); tempo = min(max(L['dur']/fit, 1.0), 1.5)
    fitw = f"voice/{L['id']}_fit.wav"
    flt = ['-filter:a', f'atempo={tempo:.4f}'] if tempo > 1.001 else []
    sh(['ffmpeg','-y','-i',f"voice/{L['id']}.wav",*flt,'-ar',str(SR),'-ac','1',fitw])
    v = hp(load44(fitw, False), 90); v = v/(np.max(np.abs(v)) or 1)*0.9
    s = int(L['start']*SR); e = min(s+len(v), N)
    voice[s:e,0] += v[:e-s]; voice[s:e,1] += v[:e-s]
    present[s:e] = np.maximum(present[s:e], np.abs(v[:e-s]))

# ---- DUCK envelope (fast attack, ~280ms release) ----
env = lp(present, 12.0); env = np.clip(env/(np.percentile(env,98) or 1), 0, 1)
a = np.exp(-1.0/(0.28*SR))
for i in range(1, N):
    if env[i] < env[i-1]*a: env[i] = env[i-1]*a
duck = 1.0 - 0.80*env                  # BGM dips ~ -14 dB under voice

def pn(x, db): return x*(10**(db/20))/(np.max(np.abs(x)) or 1)
has_voice = any(True for _ in man)
bgm = pn(bgm, -6.0) * (duck[:,None] if has_voice else 1.0)
mix = bgm*0.9 + (pn(voice, -1.5) if has_voice else 0.0)
mix = np.tanh(mix*1.05)/np.tanh(1.05)
mix = mix*(10**(-1.5/20))/(np.max(np.abs(mix)) or 1)
wavfile.write('mix_voice_bgm.wav', SR, np.clip(mix,-1,1).astype(np.float32).__mul__(32767).astype(np.int16))
for f in ['_lyria_mono.wav','_bgm44.wav']:
    if os.path.exists(f): os.remove(f)
print(f"✅ mix_voice_bgm.wav  dur={DUR:.1f}s  peak={np.max(np.abs(mix)):.3f}  lines={len(man)}")
