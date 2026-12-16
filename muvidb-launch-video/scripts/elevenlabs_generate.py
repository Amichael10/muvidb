"""
Standalone ElevenLabs CLI helper for MuviDB (TTS, Sound Effects, and Voice listing).
Loads ELEVENLABS_API_KEY from environment or repo root .env / .env.local.
"""
from __future__ import annotations

import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))


def load_elevenlabs_key() -> str | None:
    if os.environ.get("ELEVENLABS_API_KEY"):
        return os.environ["ELEVENLABS_API_KEY"].strip()
    for fname in (".env.local", ".env"):
        path = os.path.join(REPO_ROOT, fname)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8", errors="ignore") as fh:
            for raw in fh:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                if k.strip() == "ELEVENLABS_API_KEY" and v.strip():
                    val = v.strip().strip('"').strip("'")
                    os.environ["ELEVENLABS_API_KEY"] = val
                    return val
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="MuviDB ElevenLabs CLI helper")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("voices", help="List available ElevenLabs voices")

    tts_p = sub.add_parser("tts", help="Generate speech audio via ElevenLabs")
    tts_p.add_argument("text", help="Text to narrate")
    tts_p.add_argument("--voice", default="U7wWSnxIJwCjioxt86mk", help="Voice ID or name (default: Olaniyi Victor / Femi Nigerian)")
    tts_p.add_argument("--model", default="eleven_v4", help="ElevenLabs TTS model ID (default: eleven_v4)")
    tts_p.add_argument("--out", required=True, help="Output audio file path (.mp3 or .wav)")

    sfx_p = sub.add_parser("sfx", help="Generate sound effect via ElevenLabs")
    sfx_p.add_argument("prompt", help="Sound effect description")
    sfx_p.add_argument("--duration", type=float, default=3.0, help="Duration in seconds (0.5-22)")
    sfx_p.add_argument("--out", required=True, help="Output audio file path (.mp3)")

    args = parser.parse_args()
    key = load_elevenlabs_key()
    if not key:
        print(
            "ERROR: ELEVENLABS_API_KEY is not set. Add ELEVENLABS_API_KEY=sk_... to .env.local or your environment.",
            file=sys.stderr,
        )
        sys.exit(1)

    from elevenlabs.client import ElevenLabs

    client = ElevenLabs(api_key=key)

    if args.cmd == "voices":
        resp = client.voices.get_all()
        for v in resp.voices:
            print(f"{v.voice_id} | {v.name} ({v.category or 'custom'})")
        return

    if args.cmd == "tts":
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        voice_id = args.voice
        if len(voice_id) < 16 or " " in voice_id:
            all_v = client.voices.get_all().voices
            hit = next((v for v in all_v if v.name.lower() == voice_id.lower()), None)
            if not hit:
                hit = next((v for v in all_v if voice_id.lower() in v.name.lower()), None)
            if hit:
                voice_id = hit.voice_id
        audio = client.text_to_speech.convert(
            voice_id=voice_id,
            text=args.text,
            model_id=args.model,
            output_format="mp3_44100_128",
        )
        with open(args.out, "wb") as out_fh:
            for chunk in audio:
                if chunk:
                    out_fh.write(chunk)
        print(f"Saved TTS to {args.out}")
        return

    if args.cmd == "sfx":
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        audio = client.text_to_sound_effects.convert(
            text=args.prompt,
            duration_seconds=args.duration,
        )
        with open(args.out, "wb") as out_fh:
            for chunk in audio:
                if chunk:
                    out_fh.write(chunk)
        print(f"Saved SFX to {args.out}")


if __name__ == "__main__":
    main()
