"""
Mixes the user's Nigerian voiceover (`public/assets/origami/friday-nigeria-vo.mp3`)
with a tactile acoustic/kalimba + warm Rhodes underscore and handcrafted paper-fold SFX
for the 60s (1800 frames @ 30fps) Origami Paper-Folded Diorama Reel.

Writes:
  public/assets/origami/origami-friday-mix.wav
  src/origami-friday/origamiTimings.json
  out/muvidb-origami-friday.srt
"""
from __future__ import annotations

import json
import math
import os
import subprocess
import wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
ORIGAMI_DIR = os.path.join(ROOT, "public", "assets", "origami")
VO_MP3 = os.path.join(ORIGAMI_DIR, "friday-nigeria-vo.mp3")
OUT_WAV = os.path.join(ORIGAMI_DIR, "origami-friday-mix.wav")
OUT_JSON = os.path.join(ROOT, "src", "origami-friday", "origamiTimings.json")
OUT_SRT = os.path.join(ROOT, "out", "muvidb-origami-friday.srt")

SR = 44100
FPS = 30
DURATION_S = 60.0
DURATION_FRAMES = int(DURATION_S * FPS)  # 1800 frames = 60s exact
TOTAL_SAMPLES = int(SR * DURATION_S)
VO_OFFSET_S = 2.80  # 2.8s paper-unfold intro before voiceover starts


def find_ffmpeg() -> str:
    nm = os.path.join(ROOT, "node_modules")
    for dp, _, files in os.walk(nm):
        if "ffmpeg.exe" in files:
            return os.path.join(dp, "ffmpeg.exe")
    return "ffmpeg"


def load_vo_mono(mp3_path: str) -> np.ndarray:
    tmp_wav = os.path.join(ORIGAMI_DIR, "_vo_tmp.wav")
    ffmpeg = find_ffmpeg()
    subprocess.run(
        [ffmpeg, "-y", "-i", mp3_path, "-ar", str(SR), "-ac", "1", tmp_wav],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(tmp_wav, "rb") as w:
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float64) / 32768.0
    try:
        os.remove(tmp_wav)
    except OSError:
        pass
    # Normalize speech peak cleanly to ~0.90
    peak = max(1e-6, float(np.max(np.abs(pcm))))
    return pcm * (0.88 / peak)


def t_arr(n: int) -> np.ndarray:
    return np.arange(n, dtype=np.float64) / SR


def soft_clip(x: np.ndarray) -> np.ndarray:
    return np.tanh(x * 1.05) / math.tanh(1.05)


def sfx_paper_fold(seed: int = 1, level: float = 0.24) -> np.ndarray:
    """Crisp tactile cardstock crease + gentle rustle."""
    n = int(SR * 0.34)
    tx = t_arr(n)
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(n)
    # Bandpass/high-shelf paper fiber shimmer
    hp = np.diff(white, prepend=0.0)
    bp = np.zeros(n)
    for i in range(1, n):
        bp[i] = bp[i - 1] * 0.62 + hp[i] * 0.38
    env = np.sin(math.pi * (tx / 0.34)) ** 1.4
    snap_t = int(SR * 0.14)
    snap_env = np.zeros(n)
    st = t_arr(max(1, n - snap_t))
    snap_env[snap_t:] = np.exp(-st / 0.022)
    pop = np.sin(2 * math.pi * 240 * tx) * np.exp(-np.maximum(0.0, tx - 0.14) / 0.015) * (tx >= 0.14) * 0.35
    return soft_clip((bp * env * 0.8 + bp * snap_env * 1.1 + pop) * level)


def sfx_paper_flip_stack(level: float = 0.18) -> np.ndarray:
    """Quick 3-card origami flutter."""
    out = np.zeros(int(SR * 0.65))
    for k, off in enumerate((0.0, 0.13, 0.26)):
        f = sfx_paper_fold(seed=20 + k, level=level)
        i = int(off * SR)
        m = min(len(out) - i, len(f))
        out[i : i + m] += f[:m]
    return out


def sfx_stamp_chime(level: float = 0.22) -> np.ndarray:
    """Warm wooden marimba/chime stamp for closing CTA."""
    out = np.zeros(int(SR * 0.7))
    for idx, freq in enumerate((523.25, 659.25, 783.99, 1046.5)):
        n = int(SR * 0.38)
        tx = t_arr(n)
        env = np.clip(tx / 0.004, 0.0, 1.0) * np.exp(-tx / 0.12 * 2.4)
        tone = (0.75 * np.sin(2 * math.pi * freq * tx) + 0.25 * np.sin(2 * math.pi * freq * 2 * tx)) * env
        s_i = int(idx * 0.08 * SR)
        out[s_i : s_i + n] += tone * level
    return out


def make_tactile_score() -> np.ndarray:
    """Warm, acoustic Nigerian sunset groove: gentle Rhodes chords + soft kalimba plucks."""
    rng = np.random.default_rng(77)
    tx = t_arr(TOTAL_SAMPLES)
    left = np.zeros(TOTAL_SAMPLES, dtype=np.float64)
    right = np.zeros(TOTAL_SAMPLES, dtype=np.float64)

    root = 146.83  # D3
    prog = [
        [1.0, 1.189, 1.498, 1.782],  # Dm7
        [0.891, 1.122, 1.335, 1.682],  # Cmaj7/Bb feel
        [0.794, 1.0, 1.189, 1.498],  # Bbmaj7
        [0.749, 0.944, 1.122, 1.414],  # Asus4
    ]
    bar = 2.4
    for idx in range(int(math.ceil(DURATION_S / bar))):
        s_i = int(idx * bar * SR)
        n = min(int(bar * SR), TOTAL_SAMPLES - s_i)
        if n <= 0:
            break
        tc = t_arr(n)
        env = np.clip(tc / 0.16, 0.0, 1.0) * np.clip((n / SR - tc) / 0.32, 0.0, 1.0)
        sl = np.zeros(n)
        sr_ch = np.zeros(n)
        for j, r in enumerate(prog[idx % len(prog)]):
            f = root * r * (2.0 if j > 1 else 1.0)
            det = 1.0 + rng.uniform(-0.0014, 0.0014)
            w1 = 0.72 * np.sin(2 * math.pi * f * tc) + 0.16 * np.sin(2 * math.pi * f * 2 * tc)
            w2 = 0.72 * np.sin(2 * math.pi * f * det * tc + 0.35) + 0.16 * np.sin(2 * math.pi * f * 2 * tc)
            sl += w1 * (0.26 if j == 0 else 0.15)
            sr_ch += w2 * (0.26 if j == 0 else 0.15)
        left[s_i : s_i + n] += sl * env
        right[s_i : s_i + n] += sr_ch * env

    # Delicate acoustic wood-block / kalimba bounce (~100 BPM = 0.60s beat)
    step = 0.30
    kalimba_notes = [587.33, 659.25, 783.99, 880.0, 659.25, 587.33, 523.25, 659.25]
    t_pos = 0.0
    step_i = 0
    while t_pos < DURATION_S - 0.3:
        pos_i = int(t_pos * SR)
        if step_i % 4 == 0:
            kn = min(int(SR * 0.2), TOTAL_SAMPLES - pos_i)
            tk = t_arr(kn)
            fdrop = 54.0 + 82.0 * np.exp(-tk / 0.024)
            kick = np.sin(2 * math.pi * np.cumsum(fdrop) / SR) * np.exp(-tk / 0.07) * 0.24
            left[pos_i : pos_i + kn] += kick
            right[pos_i : pos_i + kn] += kick
        elif step_i % 2 == 1:
            pn = min(int(SR * 0.26), TOTAL_SAMPLES - pos_i)
            tp = t_arr(pn)
            kf = kalimba_notes[(step_i // 2) % len(kalimba_notes)]
            pluck = (0.8 * np.sin(2 * math.pi * kf * tp) + 0.2 * np.sin(2 * math.pi * kf * 3 * tp) * np.exp(-tp / 0.02)) * np.exp(-tp / 0.09) * 0.075
            pan = 0.62 if (step_i // 2) % 2 else 0.38
            left[pos_i : pos_i + pn] += pluck * pan
            right[pos_i : pos_i + pn] += pluck * (1.0 - pan)
        t_pos += step
        step_i += 1

    env_all = np.clip(tx / 0.7, 0.0, 1.0) * np.clip((DURATION_S - tx) / 1.6, 0.0, 1.0)
    return np.stack([left * env_all * 0.34, right * env_all * 0.34], axis=1)


# Exact sub-cues timed against the verified RMS phrase boundaries (+ VO_OFFSET_S)
RAW_CUES = [
    (0.00, 4.00, "It’s Friday, 5:30 PM. You finally made it out of work —"),
    (4.00, 8.95, "and all you want tonight is a great movie, fresh popcorn, and zero stress."),
    (9.05, 15.25, "Normally? You’re opening six cinema tabs, guessing what’s showing in Lekki, Surulere, or Abuja tonight,"),
    (15.25, 18.25, "arguing in the group chat while the best seats disappear."),
    (18.35, 24.85, "Now picture opening one screen instead. By 5:32, every cinema chain near you is right in front of you."),
    (25.00, 32.95, "Exact screening times, which hall is IMAX or VIP, and which Nollywood film is packing the Nigerian Box Office."),
    (33.05, 38.40, "Even if tonight calls for live theatre at Terra Kulture or MUSON Centre instead,"),
    (38.40, 41.65, "your whole night is settled before traffic even clears."),
    (41.75, 48.10, "No guessing. No missed trailers. Just pull up to your seat. Find tonight’s screen on muvidb.com."),
]


def fmt_srt(ms: int) -> str:
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms_p = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms_p:03d}"


def main() -> None:
    os.makedirs(ORIGAMI_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_SRT), exist_ok=True)

    vo = load_vo_mono(VO_MP3)
    bed = make_tactile_score()
    vo_track = np.zeros(TOTAL_SAMPLES, dtype=np.float64)
    vo_start_i = int(VO_OFFSET_S * SR)
    vo_end_i = min(TOTAL_SAMPLES, vo_start_i + len(vo))
    vo_track[vo_start_i:vo_end_i] = vo[: vo_end_i - vo_start_i]

    # Smooth sidechain ducking envelope around active voiceover
    duck = np.ones(TOTAL_SAMPLES, dtype=np.float64)
    atk = int(0.18 * SR)
    rel = int(0.45 * SR)
    d_s = max(0, vo_start_i - atk)
    d_e = min(TOTAL_SAMPLES, vo_end_i + rel)
    duck[d_s:d_e] = 0.28
    if d_s + atk <= vo_end_i:
        duck[d_s : d_s + atk] = np.linspace(1.0, 0.28, atk)
    if vo_end_i < d_e:
        duck[vo_end_i:d_e] = np.linspace(0.28, 1.0, d_e - vo_end_i)

    # Place crisp paper-fold transitions at scene cuts
    sfx = np.zeros(TOTAL_SAMPLES, dtype=np.float64)
    for t_s, kind in (
        (0.25, "fold"),
        (2.65, "fold"),
        (11.65, "stack"),
        (20.95, "fold"),
        (27.65, "fold"),
        (35.65, "fold"),
        (44.45, "fold"),
        (51.10, "chime"),
    ):
        i = int(t_s * SR)
        seg = (
            sfx_paper_flip_stack()
            if kind == "stack"
            else sfx_stamp_chime()
            if kind == "chime"
            else sfx_paper_fold(seed=int(t_s * 10))
        )
        m = min(TOTAL_SAMPLES - i, len(seg))
        if m > 0:
            sfx[i : i + m] += seg[:m]

    mix_l = soft_clip(bed[:, 0] * duck + vo_track * 0.96 + sfx * 0.85)
    mix_r = soft_clip(bed[:, 1] * duck + vo_track * 0.96 + sfx * 0.85)
    stereo = np.stack([mix_l, mix_r], axis=1)

    pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(OUT_WAV, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())

    cues = []
    srt_lines = []
    for idx, (s_rel, e_rel, text) in enumerate(RAW_CUES, start=1):
        s_abs = VO_OFFSET_S + s_rel
        e_abs = VO_OFFSET_S + e_rel
        cues.append({
            "text": text,
            "startFrame": int(round(s_abs * FPS)),
            "endFrame": int(round(e_abs * FPS)),
            "startMs": int(round(s_abs * 1000)),
            "endMs": int(round(e_abs * 1000)),
        })
        srt_lines.append(f"{idx}\n{fmt_srt(int(s_abs * 1000))} --> {fmt_srt(int(e_abs * 1000))}\n{text}\n")

    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(
            {
                "durationSeconds": DURATION_S,
                "durationInFrames": DURATION_FRAMES,
                "fps": FPS,
                "voOffsetSeconds": VO_OFFSET_S,
                "cues": cues,
            },
            fh,
            indent=2,
        )

    with open(OUT_SRT, "w", encoding="utf-8") as fh:
        fh.write("\n".join(srt_lines))

    print(f"Built origami mix: {OUT_WAV} ({DURATION_S}s), cues={len(cues)}")


if __name__ == "__main__":
    main()
