"""VoiceStudio Lightweight Neural TTS Bridge for OpenCut Pro Studio.

Delegates to a running VoiceStudio backend when VOICE_STUDIO_URL is set and
reachable, otherwise synthesizes speech cleanly via edge-tts inside
c:\\capcut\\voice_studio\\.venv.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import urllib.request
from pathlib import Path

SUPPORTED_VOICES = {
    "vi-female": "vi-VN-HoaiMyNeural",
    "vi-male": "vi-VN-NamMinhNeural",
    "en-male": "en-US-AndrewNeural",
    "en-female": "en-US-AvaNeural",
}


def resolve_voice(voice_id: str) -> str:
    return SUPPORTED_VOICES.get(voice_id, voice_id or SUPPORTED_VOICES["vi-female"])


def try_remote_voice_studio(text: str, voice: str, rate: str, output_path: Path) -> bool:
    base_url = os.environ.get("VOICE_STUDIO_URL", "").strip().rstrip("/")
    if not base_url:
        return False
    payload = json.dumps({"text": text, "voice": voice, "rate": rate}).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/tts",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            if resp.status == 200:
                output_path.write_bytes(resp.read())
                return True
    except Exception:
        return False
    return False


async def synthesize_edge_tts(text: str, voice: str, rate: str, output_path: Path) -> None:
    import edge_tts

    last_error: Exception | None = None
    for attempt in range(2):
        try:
            communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
            await communicate.save(str(output_path))
            if output_path.exists() and output_path.stat().st_size > 0:
                return
        except Exception as err:
            last_error = err
            await asyncio.sleep(0.4 * (attempt + 1))

    if last_error is not None:
        raise last_error


def try_windows_sapi_fallback(text: str, output_path: Path) -> bool:
    import subprocess
    import tempfile

    wav_path = Path(tempfile.gettempdir()) / f"opencut_sapi_{os.getpid()}.wav"
    try:
        ps_script = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            f"$s.SetOutputToWaveFile('{str(wav_path).replace(chr(39), chr(39)*2)}'); "
            f"$s.Speak('{text.replace(chr(39), chr(39)*2)}'); "
            "$s.Dispose()"
        )
        subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            check=True,
            timeout=20,
            capture_output=True,
        )
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(wav_path), "-c:a", "libmp3lame", "-q:a", "4", str(output_path)],
            check=True,
            timeout=20,
            capture_output=True,
        )
        return output_path.exists() and output_path.stat().st_size > 0
    except Exception:
        return False
    finally:
        if wav_path.exists():
            wav_path.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="OpenCut VoiceStudio TTS Bridge")
    parser.add_argument("--text", required=True, help="Input script text to synthesize")
    parser.add_argument("--voice", default="vi-female", help="Voice alias or Neural voice ID")
    parser.add_argument("--rate", default="+0%", help="Speaking rate offset, e.g. +10% or -5%")
    parser.add_argument("--output", required=True, help="Output MP3 file path")
    args = parser.parse_args()

    text = args.text.strip()
    if not text:
        print(json.dumps({"error": "Empty text"}), file=sys.stderr)
        return 1

    output_path = Path(args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    voice_name = resolve_voice(args.voice)

    used_backend = "voice_studio_http"
    if not try_remote_voice_studio(text, voice_name, args.rate, output_path):
        used_backend = "voice_studio_edge_tts"
        try:
            asyncio.run(synthesize_edge_tts(text, voice_name, args.rate, output_path))
        except Exception:
            if not try_windows_sapi_fallback(text, output_path):
                raise
            used_backend = "voice_studio_sapi_fallback"

    size_bytes = output_path.stat().st_size if output_path.exists() else 0
    if size_bytes <= 0:
        print(json.dumps({"error": "TTS output file empty"}), file=sys.stderr)
        return 1

    print(
        json.dumps(
            {
                "success": True,
                "backend": used_backend,
                "voice": voice_name,
                "outputPath": str(output_path),
                "sizeBytes": size_bytes,
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
