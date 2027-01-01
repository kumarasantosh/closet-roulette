"""Procedurally synthesise the app's placeholder UI sounds (spec §6).

Short, dry, quiet mono WAVs. Swap for licensed / ElevenLabs files later by
dropping files with the same names into assets/sfx/.
Usage: python3 scripts/make_sfx.py assets/sfx
"""
import math, random, struct, sys, wave, os

SR = 22050
random.seed(7)

def env(i, n, attack=0.004, decay=6.0):
    t = i / SR
    a = min(1.0, t / attack) if attack > 0 else 1.0
    return a * math.exp(-decay * t / (n / SR))

def write(path, samples, peak=0.6):
    m = max(1e-9, max(abs(s) for s in samples))
    k = peak / m
    with wave.open(path, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s * k)) * 32767)) for s in samples))

def noise(): return random.uniform(-1, 1)

def lp(samples, a):
    out, y = [], 0.0
    for s in samples:
        y += a * (s - y); out.append(y)
    return out

def tone(freq, dur, decay=8, attack=0.002, harm=(1.0,), sweep=0.0):
    n = int(SR * dur); out = []; ph = 0.0
    for i in range(n):
        f = freq * (1 + sweep * i / n)
        ph += 2 * math.pi * f / SR
        s = sum(h * math.sin(ph * (k + 1)) for k, h in enumerate(harm))
        out.append(s * env(i, n, attack, decay))
    return out

def click(dur=0.03, color=0.5, freq=2200):
    n = int(SR * dur)
    return [ (noise() * 0.6 + math.sin(2*math.pi*freq*i/SR)) * env(i, n, 0.0005, 12) for i in range(n)]

def mix(*parts):
    n = max(len(p) for p in parts); out = [0.0]*n
    for p in parts:
        for i, s in enumerate(p): out[i] += s
    return out

def pad(s, dur): return s + [0.0] * max(0, int(SR*dur) - len(s))

out = sys.argv[1]
S = {}
S["tap"] = click(0.025, freq=3000)
S["button"] = mix(lp(click(0.06, freq=900), 0.5), tone(220, 0.08, decay=10))
S["pop"] = tone(520, 0.14, decay=7, sweep=0.9, harm=(1, .3))
S["swish"] = [noise() * math.sin(math.pi * i / int(SR*0.32)) ** 2 for i in range(int(SR*0.32))]
S["swish"] = lp(S["swish"], 0.18)
S["tick"] = click(0.012, freq=4200)
S["lever"] = mix(lp([noise()*env(i, int(SR*.18), .001, 9) for i in range(int(SR*.18))], .25), tone(90, .18, decay=9, harm=(1,.5,.2)))
S["land"] = mix(click(0.05, freq=1600), tone(180, 0.12, decay=10, harm=(1, .4)))
S["success"] = pad(tone(784, 0.18, decay=5, harm=(1,.25,.1)), 0.12) + tone(1175, 0.35, decay=5, harm=(1,.25,.1))
S["stamp"] = mix(lp([noise()*env(i, int(SR*.3), .001, 10) for i in range(int(SR*.3))], .12), tone(70, .3, decay=8, harm=(1,.6,.3)))
S["confetti"] = lp([noise()*(random.random()<0.08)*env(i, int(SR*.5), .001, 4) for i in range(int(SR*.5))], .7)
S["negative"] = tone(330, 0.12, decay=6, harm=(1,.3)) + tone(247, 0.2, decay=6, harm=(1,.3))
S["hanger"] = mix([noise()*0.25*math.sin(math.pi*i/int(SR*.45)) for i in range(int(SR*.45))], tone(2400, .45, decay=4, harm=(1, 0, .4))[:int(SR*.45)])
S["shutter"] = click(0.03, freq=1800) + [0.0]*int(SR*.06) + click(0.04, freq=1200)
S["flip"] = lp([noise()*math.sin(math.pi*i/int(SR*.2)) for i in range(int(SR*.2))], .35)
S["peel"] = lp([noise()*(0.4+0.6*random.random())*min(1,i/(SR*.05))*env(i,int(SR*.4),.001,2) for i in range(int(SR*.4))], .45)
S["switch"] = click(0.02, freq=2600) + [0.0]*int(SR*.03) + click(0.015, freq=3400)

for name, s in S.items():
    write(os.path.join(out, name + ".wav"), s, peak=0.5 if name not in ("tick","tap") else 0.35)
print("wrote", len(S), "sounds")
