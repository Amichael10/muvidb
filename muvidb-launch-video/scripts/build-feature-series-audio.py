"""
Synthesizes broadcast voiceovers (via local Kokoro-82M ONNX) + warm original
cinematic audio beds + subtle UI cues + synced caption manifests for the 4
MuviDB Feature Series videos (each 66s / 1980 frames @ 30fps).

Writes:
  public/assets/features/audio/feature{1..4}-mix.wav
  src/feature-series/audioTimings.json
  out/feature{1..4}.srt
"""
from __future__ import annotations

import argparse
import json
import math
import os
import wave
import numpy as np

from elevenlabs_generate import load_elevenlabs_key

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
OUT_AUDIO = os.path.join(ROOT, "public", "assets", "features", "audio")
OUT_JSON = os.path.join(ROOT, "src", "feature-series", "audioTimings.json")
OUT_SRT = os.path.join(ROOT, "out")
KOKORO_DIR = os.path.join(os.environ["USERPROFILE"], ".cache", "kokoro")

SR = 44100
FPS = 30
DURATION_S = 66.0
DURATION_FRAMES = int(DURATION_S * FPS)  # 1980 frames >= 60s
TOTAL_SAMPLES = int(SR * DURATION_S)


def resample_to_sr(samples: np.ndarray, src_sr: int, dst_sr: int = SR) -> np.ndarray:
    if src_sr == dst_sr:
        return samples.astype(np.float64)
    ratio = dst_sr / src_sr
    n_out = max(1, int(round(len(samples) * ratio)))
    xp = np.linspace(0.0, 1.0, len(samples), endpoint=False)
    x = np.linspace(0.0, 1.0, n_out, endpoint=False)
    return np.interp(x, xp, samples.astype(np.float64))


def write_wav_stereo(path: str, stereo: np.ndarray, sr: int = SR) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def t_arr(n: int) -> np.ndarray:
    return np.arange(n, dtype=np.float64) / SR


def soft_clip(x: np.ndarray) -> np.ndarray:
    return np.tanh(x * 1.1) / math.tanh(1.1)


def ui_tap(bright: float = 1.0, level: float = 0.25) -> np.ndarray:
    n = int(SR * 0.08)
    tx = t_arr(n)
    env = np.clip(tx / 0.002, 0.0, 1.0) * np.exp(-tx / 0.022 * 3.0)
    body = (0.65 * np.sin(2 * math.pi * 880 * bright * tx) + 0.35 * np.sin(2 * math.pi * 1760 * bright * tx)) * env
    return soft_clip(body) * level


def ui_chime(level: float = 0.26) -> np.ndarray:
    out = np.zeros(int(SR * 0.55))
    for i, f in enumerate((587.33, 880.0, 1174.66)):  # D5 A5 D6
        n = int(SR * 0.32)
        tx = t_arr(n)
        env = np.clip(tx / 0.005, 0.0, 1.0) * np.exp(-tx / 0.11 * 2.5)
        seg = (0.72 * np.sin(2 * math.pi * f * tx) + 0.28 * np.sin(2 * math.pi * f * 2 * tx)) * env
        start = int(i * SR * 0.075)
        out[start : start + n] += seg * level
    return out


def ui_whoosh(level: float = 0.16) -> np.ndarray:
    n = int(SR * 0.36)
    tx = t_arr(n)
    rng = np.random.default_rng(19)
    noise = rng.standard_normal(n)
    for k in range(1, n):
        noise[k] = noise[k - 1] * 0.85 + noise[k] * 0.15
    env = np.sin(math.pi * (tx / 0.36)) ** 1.8
    return noise * env * level


def make_music_bed(seed: int, chord_root_hz: float = 146.83) -> np.ndarray:
    """
    Warm, subtle Nigerian lo-fi / cinematic Rhodes-style ambient bed (~96 BPM)
    with soft sub-bass pulse and clean stereo shimmer. Never fights narration.
    """
    rng = np.random.default_rng(seed)
    tx = t_arr(TOTAL_SAMPLES)
    bed_l = np.zeros(TOTAL_SAMPLES, dtype=np.float64)
    bed_r = np.zeros(TOTAL_SAMPLES, dtype=np.float64)

    # 4-chord warm progression repeating every 10s (2.5s per chord)
    chords = [
        [1.0, 1.2, 1.5, 1.8],         # m7
        [0.891, 1.122, 1.335, 1.682], # bVII maj7
        [0.794, 1.0, 1.189, 1.498],   # bVI maj7
        [0.749, 0.944, 1.122, 1.414], # V7sus
    ]

    chord_len = 2.5
    total_chords = int(math.ceil(DURATION_S / chord_len))
    for idx in range(total_chords):
        start_s = idx * chord_len
        start_i = int(start_s * SR)
        n = min(int(chord_len * SR), TOTAL_SAMPLES - start_i)
        if n <= 0:
            break
        tc = t_arr(n)
        env = np.clip(tc / 0.18, 0.0, 1.0) * np.clip((n / SR - tc) / 0.35, 0.0, 1.0)
        ratios = chords[idx % len(chords)]
        seg_l = np.zeros(n)
        seg_r = np.zeros(n)
        for j, r in enumerate(ratios):
            f = chord_root_hz * r * (2.0 if j > 1 else 1.0)
            detune = 1.0 + (rng.uniform(-0.0018, 0.0018))
            wave_l = 0.65 * np.sin(2 * math.pi * f * tc) + 0.2 * np.sin(2 * math.pi * f * 2 * tc)
            wave_r = 0.65 * np.sin(2 * math.pi * f * detune * tc + 0.4) + 0.2 * np.sin(2 * math.pi * f * 2 * tc)
            seg_l += wave_l * (0.28 if j == 0 else 0.16)
            seg_r += wave_r * (0.28 if j == 0 else 0.16)
        bed_l[start_i : start_i + n] += seg_l * env
        bed_r[start_i : start_i + n] += seg_r * env

    # Gentle warm Afrobeat-style syncopated pulse every ~0.625s (96 BPM)
    beat = 0.625
    t_pos = 0.0
    beat_idx = 0
    while t_pos < DURATION_S - 0.3:
        pos_i = int(t_pos * SR)
        if beat_idx % 4 in (0, 2):
            # Soft deep kick
            kn = min(int(SR * 0.22), TOTAL_SAMPLES - pos_i)
            tk = t_arr(kn)
            freq_drop = 52.0 + 95.0 * np.exp(-tk / 0.028)
            kick = np.sin(2 * math.pi * np.cumsum(freq_drop) / SR) * np.exp(-tk / 0.075) * 0.28
            bed_l[pos_i : pos_i + kn] += kick
            bed_r[pos_i : pos_i + kn] += kick
        else:
            # Soft shaker tick
            sn = min(int(SR * 0.045), TOTAL_SAMPLES - pos_i)
            ts = t_arr(sn)
            sh = rng.standard_normal(sn) * np.exp(-ts / 0.012) * 0.045
            pan = 0.65 if beat_idx % 2 else 0.35
            bed_l[pos_i : pos_i + sn] += sh * pan
            bed_r[pos_i : pos_i + sn] += sh * (1.0 - pan)
        t_pos += beat
        beat_idx += 1

    # Global intro/outro fade
    fade_in = np.clip(tx / 0.8, 0.0, 1.0)
    fade_out = np.clip((DURATION_S - tx) / 1.4, 0.0, 1.0)
    env_all = fade_in * fade_out
    return np.stack([bed_l * env_all * 0.32, bed_r * env_all * 0.32], axis=1)


VIDEOS = [
    {
        "id": "feature1",
        "title": "Cinema Showtimes & Box Office",
        "voice": "af_heart",
        "lang": "en-us",
        "speed": 1.03,
        "chord_hz": 146.83,
        "seed": 101,
        "cues": [
            (0.6, "Planning a cinema night shouldn't mean checking ten websites. On MuviDB, every screen and showtime lives in one place."),
            (9.5, "Browse live schedules across Nigeria — Filmhouse, Silverbird, Viva, Genesis, EbonyLife, and Ozone — by city or format."),
            (21.0, "Check today's exact screening times, spot IMAX or VIP halls fast, and tap right into ticket booking before seats fill up."),
            (34.5, "For industry pros and fans, track Nigeria's weekly Box Office leaderboard, live cinema admissions, and hall occupancy."),
            (46.0, "Even live stage plays at Terra Kulture, MUSON Centre, and BAP Productions are listed with dates and venues."),
            (55.0, "Every screen. Every weekend gross. Visit muvidb.com slash showtimes today."),
        ],
        "sfx": [
            (8.0, "whoosh"), (14.2, "tap"), (20.2, "whoosh"), (27.0, "tap"),
            (33.8, "whoosh"), (40.5, "chime"), (45.5, "whoosh"), (54.2, "chime"),
        ],
    },
    {
        "id": "feature2",
        "title": "Where to Watch & WhatsApp Alerts",
        "voice": "am_michael",
        "lang": "en-us",
        "speed": 1.03,
        "chord_hz": 164.81,
        "seed": 202,
        "cues": [
            (0.6, "Seen a movie clip online and had no idea where to watch the full film? Meet MuviDB's discovery engine."),
            (9.5, "Search any Nollywood or African title once to see where it streams — Netflix, Prime Video, YouTube, Kava, Circuits, and more."),
            (22.0, "Love an actor or director? Tap Follow on their MuviDB profile and save your WhatsApp number once."),
            (31.5, "The moment their new movie drops in cinemas or on streaming, MuviDB alerts you straight on WhatsApp with the watch link."),
            (43.5, "Not sure what's worth watching? Check real Audience Pulse scores and verified African critic reviews before hitting play."),
            (55.5, "Find every film. Follow your stars. Start exploring at muvidb.com."),
        ],
        "sfx": [
            (8.0, "whoosh"), (15.0, "tap"), (21.5, "whoosh"), (27.5, "chime"),
            (35.0, "chime"), (43.0, "whoosh"), (54.8, "chime"),
        ],
    },
    {
        "id": "feature3",
        "title": "Pro Profiles & Career Passport",
        "voice": "bf_emma",
        "lang": "en-gb",
        "speed": 1.03,
        "chord_hz": 130.81,
        "seed": 303,
        "cues": [
            (0.6, "You put in the work on every film set. Now make sure producers and casting directors can verify every single credit."),
            (9.8, "Claim your verified MuviDB profile to unite your cinema releases, streaming originals, YouTube films, and stage plays."),
            (22.5, "No messy duplicates. Organize your billing, showcase headshots and reels, and stand out inside the Verified Talents directory."),
            (35.5, "Ready for film festivals and meetings? Share your scannable QR Career Passport straight from your dashboard."),
            (46.5, "Running a production house? Claim your Company Page to manage studio filmographies, trailers, and upcoming slates."),
            (56.0, "Your craft deserves an archive that works for you. Claim your profile at muvidb.com slash claim."),
        ],
        "sfx": [
            (8.5, "whoosh"), (15.5, "chime"), (22.0, "whoosh"), (29.0, "tap"),
            (35.0, "chime"), (46.0, "whoosh"), (55.2, "chime"),
        ],
    },
    {
        "id": "feature4",
        "title": "Casting Marketplace, Critics & API",
        "voice": "bm_george",
        "lang": "en-gb",
        "speed": 1.03,
        "chord_hz": 155.56,
        "seed": 404,
        "cues": [
            (0.6, "Great productions need more than talent. MuviDB powers Nigeria's entire film ecosystem from pre-production to critique."),
            (10.0, "Producers post moderated casting calls and crew gigs, while verified talent apply cleanly with one-click portfolios."),
            (22.0, "Need cinema cameras, lights, or sound kits on set? Browse verified equipment rentals by city and daily Naira rate."),
            (34.0, "Publishing new projects or stage plays? Submit upcoming titles and verified credits directly through MuviDB Submit."),
            (44.5, "Accredited film and theatre critics get dedicated portfolios, while developers tap live Nollywood data via our API and MCP server."),
            (56.0, "Cast faster, rent smart, and build on muvidb.com slash marketplace."),
        ],
        "sfx": [
            (8.5, "whoosh"), (15.5, "tap"), (21.5, "whoosh"), (28.0, "tap"),
            (33.5, "whoosh"), (44.0, "whoosh"), (55.2, "chime"),
        ],
    },
]


def fmt_srt_ms(ms: int) -> str:
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms_part = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms_part:03d}"


# Nigerian voices saved on user's ElevenLabs account (requires paid tier for API library access)
ELEVENLABS_VOICE_MAP = {
    "feature1": "U7wWSnxIJwCjioxt86mk",  # Olaniyi Victor (Nigerian - Calm narrative)
    "feature2": "zzv1vRXMJbN36YsI0e3f",  # Jabari (Nigerian - Grounded storyteller)
    "feature3": "U7wWSnxIJwCjioxt86mk",  # Olaniyi Victor (Nigerian - Pro legacy)
    "feature4": "zzv1vRXMJbN36YsI0e3f",  # Jabari (Nigerian - Industry & Builders)
}


def synth_line_elevenlabs(client, text: str, voice_id: str, model_id: str = "eleven_v4") -> tuple[np.ndarray, int]:
    pcm_bytes = b"".join(
        chunk
        for chunk in client.text_to_speech.convert(
            voice_id=voice_id,
            text=text,
            model_id=model_id,
            output_format="pcm_22050",
        )
        if chunk
    )
    samples = np.frombuffer(pcm_bytes, dtype="<i2").astype(np.float64) / 32768.0
    return samples, 22050


def main() -> None:
    parser = argparse.ArgumentParser(description="Build MuviDB Feature Series voiceover + soundtrack mixes")
    parser.add_argument(
        "--engine",
        choices=("auto", "elevenlabs", "kokoro"),
        default="auto",
        help="TTS engine: auto uses ElevenLabs when ELEVENLABS_API_KEY is set, otherwise Kokoro-ONNX",
    )
    args = parser.parse_args()

    os.makedirs(OUT_AUDIO, exist_ok=True)
    os.makedirs(OUT_SRT, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)

    el_key = load_elevenlabs_key()
    use_elevenlabs = args.engine == "elevenlabs" or (args.engine == "auto" and bool(el_key))
    el_client = None
    kokoro = None

    if use_elevenlabs:
        if not el_key:
            raise RuntimeError("ELEVENLABS_API_KEY is required when --engine elevenlabs is set")
        from elevenlabs.client import ElevenLabs

        print("Using ElevenLabs TTS engine (eleven_v4 @ 22.05kHz PCM)...")
        el_client = ElevenLabs(api_key=el_key)
    else:
        from kokoro_onnx import Kokoro

        model_path = os.path.join(KOKORO_DIR, "kokoro-v1.0.onnx")
        voices_path = os.path.join(KOKORO_DIR, "voices-v1.0.bin")
        print("Loading Kokoro-ONNX...")
        kokoro = Kokoro(model_path, voices_path)

    all_timings = {}

    for vid in VIDEOS:
        vid_id = vid["id"]
        print(f"\n=== Generating {vid_id}: {vid['title']} (voice={vid['voice']}) ===")
        bed = make_music_bed(vid["seed"], vid["chord_hz"])
        vo_mono = np.zeros(TOTAL_SAMPLES, dtype=np.float64)
        duck_mask = np.ones(TOTAL_SAMPLES, dtype=np.float64)
        sfx_mono = np.zeros(TOTAL_SAMPLES, dtype=np.float64)

        cue_records = []
        srt_lines = []
        prev_end_s = 0.0

        for idx, (start_s, text) in enumerate(vid["cues"], start=1):
            if el_client is not None:
                el_voice = ELEVENLABS_VOICE_MAP.get(vid_id, "JBFqnCBsd6RMkjVDRZzb")
                samples, src_sr = synth_line_elevenlabs(el_client, text, el_voice)
            else:
                samples, src_sr = kokoro.create(
                    text, voice=vid["voice"], speed=vid["speed"], lang=vid["lang"]
                )
            line_audio = resample_to_sr(samples, src_sr, SR)
            # Trim leading/trailing near-silence gently
            dur_s = len(line_audio) / SR
            actual_start_s = max(start_s, prev_end_s + 0.35)
            start_i = int(actual_start_s * SR)
            end_i = min(TOTAL_SAMPLES, start_i + len(line_audio))
            actual_dur_s = (end_i - start_i) / SR
            prev_end_s = actual_start_s + actual_dur_s

            vo_mono[start_i:end_i] += line_audio[: end_i - start_i] * 0.94

            # Smooth ducking window around spoken cue
            atk = int(0.15 * SR)
            rel = int(0.35 * SR)
            d_start = max(0, start_i - atk)
            d_end = min(TOTAL_SAMPLES, end_i + rel)
            duck_mask[d_start:d_end] = np.minimum(duck_mask[d_start:d_end], 0.34)
            if d_start + atk <= end_i:
                duck_mask[d_start : d_start + atk] = np.minimum(
                    duck_mask[d_start : d_start + atk],
                    np.linspace(1.0, 0.34, atk),
                )
            if d_end - rel >= start_i:
                rlen = min(rel, d_end - end_i)
                if rlen > 0:
                    duck_mask[end_i : end_i + rlen] = np.minimum(
                        duck_mask[end_i : end_i + rlen],
                        np.linspace(0.34, 1.0, rlen),
                    )

            start_frame = int(round(actual_start_s * FPS))
            end_frame = int(round((actual_start_s + actual_dur_s) * FPS))
            print(f"  cue {idx}: {actual_start_s:5.2f}s -> {actual_start_s+actual_dur_s:5.2f}s ({end_frame}f) | {text[:50]}...")

            cue_records.append({
                "text": text,
                "startFrame": start_frame,
                "endFrame": end_frame,
                "startMs": int(round(actual_start_s * 1000)),
                "endMs": int(round((actual_start_s + actual_dur_s) * 1000)),
            })
            srt_lines.append(
                f"{idx}\n{fmt_srt_ms(int(actual_start_s * 1000))} --> {fmt_srt_ms(int((actual_start_s + actual_dur_s) * 1000))}\n{text}\n"
            )

        for sfx_s, kind in vid["sfx"]:
            pos_i = int(sfx_s * SR)
            seg = ui_whoosh() if kind == "whoosh" else ui_chime() if kind == "chime" else ui_tap()
            end_s_i = min(TOTAL_SAMPLES, pos_i + len(seg))
            sfx_mono[pos_i:end_s_i] += seg[: end_s_i - pos_i]

        mix_l = soft_clip(bed[:, 0] * duck_mask + vo_mono + sfx_mono * duck_mask)
        mix_r = soft_clip(bed[:, 1] * duck_mask + vo_mono + sfx_mono * duck_mask)
        stereo = np.stack([mix_l, mix_r], axis=1)

        wav_path = os.path.join(OUT_AUDIO, f"{vid_id}-mix.wav")
        write_wav_stereo(wav_path, stereo, SR)
        srt_path = os.path.join(OUT_SRT, f"muvidb-{vid_id}.srt")
        with open(srt_path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(srt_lines))

        all_timings[vid_id] = {
            "durationSeconds": DURATION_S,
            "durationInFrames": DURATION_FRAMES,
            "fps": FPS,
            "voice": vid["voice"],
            "cues": cue_records,
        }

    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(all_timings, fh, indent=2)
    print(f"\nAll 4 audio mixes + timings saved to {OUT_AUDIO} and {OUT_JSON}")


if __name__ == "__main__":
    main()
