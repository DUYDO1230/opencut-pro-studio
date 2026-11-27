#!/usr/bin/env python3
"""OpenCut Pro Studio - Local faster-whisper transcription bridge."""

import argparse
import json
import os
import subprocess
import sys
import numpy as np

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

from faster_whisper import WhisperModel


def decode_audio_ffmpeg(input_path: str, sample_rate: int = 16000) -> np.ndarray:
    """Decode any video/audio file to mono 16kHz float32 PCM via FFmpeg."""
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        input_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "f32le",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=False)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="ignore").strip()
        raise RuntimeError(f"FFmpeg audio decode failed: {err}")
    if not proc.stdout:
        return np.zeros((0,), dtype=np.float32)
    return np.frombuffer(proc.stdout, dtype=np.float32)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Transcribe audio/video with word timestamps")
    parser.add_argument("--input", required=True, help="Path to local video/audio file")
    parser.add_argument("--language", default="", help="Optional ISO language hint (vi, en)")
    parser.add_argument(
        "--model",
        default=os.environ.get("WHISPER_MODEL_SIZE", "base"),
        help="Whisper model size (tiny, base, small)",
    )
    args = parser.parse_args()

    audio = decode_audio_ffmpeg(args.input, sample_rate=16000)
    duration_sec = round(len(audio) / 16000.0, 3)

    if len(audio) < 800:
        print(
            json.dumps(
                {
                    "language": args.language.strip() or "unknown",
                    "duration": duration_sec,
                    "text": "",
                    "words": [],
                },
                ensure_ascii=False,
            )
        )
        return 0

    lang = args.language.strip() or None
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio,
        language=lang,
        word_timestamps=True,
        vad_filter=True,
    )

    words = []
    texts = []
    for seg in segments:
        seg_text = (seg.text or "").strip()
        if seg_text:
            texts.append(seg_text)
        if getattr(seg, "words", None):
            for w in seg.words:
                word_text = (w.word or "").strip()
                if word_text:
                    words.append(
                        {
                            "word": word_text,
                            "start": round(float(w.start), 3),
                            "end": round(float(w.end), 3),
                        }
                    )
        elif seg_text:
            words.append(
                {
                    "word": seg_text,
                    "start": round(float(seg.start), 3),
                    "end": round(float(seg.end), 3),
                }
            )

    payload = {
        "language": getattr(info, "language", lang or "unknown"),
        "duration": round(float(getattr(info, "duration", 0.0) or duration_sec), 3),
        "text": " ".join(texts).strip(),
        "words": words,
    }
    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
