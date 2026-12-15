#!/usr/bin/env python3
"""Generate deterministic, small, functional test media for the plugin probes.

Usage: python3 scripts/generate-test-media.py
Requires: ffmpeg/ffprobe on PATH and numpy.
"""
from __future__ import annotations

import math
import os
import shutil
import struct
import subprocess
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = Path.home() / "Downloads" / "chatcut-plugin-test-media"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
SR = 44100


def run(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr[-2000:]}")


def write_wav(path: Path, samples: np.ndarray, sr: int = SR) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.asarray(samples, dtype=np.float32)
    if data.ndim == 1:
        data = data[:, None]
    data = np.clip(data, -1.0, 1.0)
    pcm = (data * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(data.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def silence(seconds: float, sr: int = SR, ch: int = 1) -> np.ndarray:
    n = max(1, int(round(seconds * sr)))
    return np.zeros(n, dtype=np.float32) if ch == 1 else np.zeros((n, ch), dtype=np.float32)


def envelope(n: int, attack: float = 0.005, decay: float = 0.2) -> np.ndarray:
    t = np.arange(n) / SR
    a = np.minimum(1.0, t / max(attack, 1e-4))
    d = np.exp(-t / max(decay, 1e-4))
    return (a * d).astype(np.float32)


def place(dst: np.ndarray, src: np.ndarray, start_sec: float, gain: float = 1.0) -> None:
    start = int(round(start_sec * SR))
    end = min(dst.shape[0], start + src.shape[0])
    if end <= start:
        return
    src_c = src[: end - start]
    if src_c.ndim == 1 and dst.ndim == 2:
        src_c = np.repeat(src_c[:, None], dst.shape[1], axis=1)
    if src_c.ndim == 2 and dst.ndim == 1:
        src_c = src_c.mean(axis=1)
    dst[start:end] += src_c * gain


def kick(dur: float = 0.18) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    freq = 55 + 90 * np.exp(-t / 0.045)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return (np.sin(phase) * envelope(n, 0.002, 0.08)).astype(np.float32)


def snare(dur: float = 0.12, seed: int = 1) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    noise = rng.standard_normal(n).astype(np.float32)
    tone = np.sin(2 * np.pi * 190 * np.arange(n) / SR).astype(np.float32)
    return ((noise * 0.75 + tone * 0.35) * envelope(n, 0.001, 0.05)).astype(np.float32)


def hihat(dur: float = 0.04, seed: int = 2) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    noise = rng.standard_normal(n).astype(np.float32)
    # crude high pass via differencing
    hp = np.diff(noise, prepend=0).astype(np.float32)
    return (hp * envelope(n, 0.001, 0.012) * 0.5).astype(np.float32)


def make_beat_track(bpm: float, seconds: float, seed: int = 7) -> np.ndarray:
    n = int(seconds * SR)
    out = np.zeros((n, 2), dtype=np.float32)
    beat = 60.0 / bpm
    k = kick()
    s = snare()
    h = hihat()
    count = int(seconds / beat) + 1
    chord_freqs = [110.0, 164.81, 220.0, 261.63]
    for i in range(count):
        t = i * beat
        if t >= seconds:
            break
        place(out, k, t, 0.72)
        if i % 4 in (1, 3):
            place(out, s, t, 0.35)
        # eighth-note hi-hats
        place(out, h, t, 0.14)
        place(out, h, t + beat / 2, 0.1)
        # sustained bass/chord pad to make the track musically recognizable
        if i % 4 == 0:
            chord_len = min(beat * 4, seconds - t)
            cn = int(chord_len * SR)
            tt = np.arange(cn) / SR
            pad = sum(np.sin(2 * np.pi * f * tt) for f in chord_freqs) / len(chord_freqs)
            pad = (pad * np.minimum(1, tt / 0.08) * np.minimum(1, (chord_len - tt) / 0.2) * 0.12).astype(np.float32)
            place(out, pad, t, 1.0)
    peak = np.max(np.abs(out)) or 1.0
    return out / peak * 0.88


def make_event_audio(seconds: float = 15.0, seed: int = 11) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    out = np.zeros(n, dtype=np.float32)
    t = 0.25
    idx = 0
    while t < seconds - 0.5:
        dur = float(rng.choice([0.18, 0.28, 0.42]))
        seg_n = int(dur * SR)
        tt = np.arange(seg_n) / SR
        freq = float(rng.choice([180, 260, 330, 440, 620, 780]))
        if idx % 3 == 0:
            seg = rng.standard_normal(seg_n).astype(np.float32) * 0.55
        else:
            seg = np.sin(2 * np.pi * freq * tt).astype(np.float32) * 0.5
            seg *= (1 + 0.4 * np.sin(2 * np.pi * 9 * tt)).astype(np.float32)
        seg *= envelope(seg_n, 0.01, dur * 0.6)
        place(out, seg.astype(np.float32), t, 0.85)
        # short gap after each burst, rhythmically irregular for correlation
        t += dur + float(rng.choice([0.16, 0.24, 0.36, 0.5]))
        idx += 1
    peak = np.max(np.abs(out)) or 1.0
    return out / peak * 0.75


def make_program_audio(seconds: float = 14.0) -> np.ndarray:
    sr = 48000
    n = int(seconds * sr)
    out = np.zeros((n, 2), dtype=np.float32)
    t = np.arange(n) / sr
    # moving melody + soft percussion + dynamic sections
    notes = [220, 277.18, 329.63, 440, 329.63, 277.18, 220, 329.63]
    for i in range(int(seconds / 0.5)):
        start = i * 0.5
        dur = 0.48
        m = min(int(dur * sr), n - int(start * sr))
        if m <= 0:
            break
        tt = np.arange(m) / sr
        f = notes[i % len(notes)]
        wave_ = (np.sin(2 * np.pi * f * tt) + 0.45 * np.sin(2 * np.pi * f * 2 * tt)) * 0.2
        dyn = 0.35 if 4 <= start < 6 else 1.0
        wave_ = wave_ * dyn * np.minimum(1, tt / 0.02) * np.minimum(1, (dur - tt) / 0.05)
        seg = np.stack([wave_, wave_ * 0.92], axis=1).astype(np.float32)
        s = int(start * sr)
        out[s:s + m] += seg[: max(0, min(m, n - s))]
    # gentle tonal bed
    bed = (np.sin(2 * np.pi * 110 * t) * 0.035).astype(np.float32)
    out[:, 0] += bed
    out[:, 1] += bed
    peak = np.max(np.abs(out)) or 1.0
    return out / peak * 0.8


def ffmpeg_video(
    out_path: Path,
    source: str,
    duration: float,
    width: int = 640,
    height: int = 360,
    fps: int = 24,
    vf: str | None = None,
    audio_path: Path | None = None,
    crf: int = 30,
    video_only: bool = False,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", source]
    if audio_path and not video_only:
        cmd += ["-i", str(audio_path)]
    if vf:
        cmd += ["-vf", vf]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    if audio_path and not video_only:
        cmd += ["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "96k", "-shortest"]
    else:
        cmd += ["-an"]
    cmd += ["-t", f"{duration:.3f}", str(out_path)]
    run(cmd)


def make_all() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    # 1. selects: 8 short clips, distinct colors/patterns
    d = OUT / "01-selects"
    for i in range(1, 9):
        hue = (i * 47) % 360
        label = f"CLIP {i:02d}"
        vf = (
            f"hue=h={hue}:s=1.2,"
            f"drawtext=fontfile={FONT}:text='{label}':x=24:y=24:fontsize=42:fontcolor=white:borderw=2:bordercolor=black,"
            f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':x=w-tw-20:y=h-th-20:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.5"
        )
        ffmpeg_video(d / f"select-{i:02d}.mp4", f"testsrc2=size=640x360:rate=24:duration=8", 8, vf=vf, crf=31)

    # 2. multicam-director: 3 camera angles (same visual clock, different labels), plus program audio
    d = OUT / "02-multicam-director"
    for name, hue in [("cam-a", 0), ("cam-b", 120), ("cam-c", 240)]:
        label = name.upper()
        vf = (
            f"hue=h={hue}:s=1.5,"
            f"drawtext=fontfile={FONT}:text='{label}':x=24:y=24:fontsize=52:fontcolor=white:borderw=2:bordercolor=black,"
            f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':x=w-tw-24:y=24:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.55"
        )
        ffmpeg_video(d / f"{name}.mp4", "testsrc2=size=640x360:rate=30:duration=24", 24, fps=30, vf=vf, crf=31)
    prog = make_beat_track(96, 24, seed=5)
    write_wav(d / "program-audio.wav", prog, SR)

    # 3. live-logger: 60s clip with events at known times
    d = OUT / "03-live-logger"
    events = [(5, 6.5, "EVENT A"), (12, 13.5, "EVENT B"), (23, 24.5, "EVENT C"), (34, 35.5, "EVENT D"), (47, 48.5, "EVENT E"), (55, 56.5, "EVENT F")]
    audio = np.zeros(int(60 * SR), dtype=np.float32)
    rng = np.random.default_rng(3)
    audio += rng.standard_normal(audio.shape[0]).astype(np.float32) * 0.012
    for idx, (start, end, label) in enumerate(events):
        n = int((end - start) * SR)
        tt = np.arange(n) / SR
        tone = (np.sin(2 * np.pi * (440 + idx * 90) * tt) * envelope(n, 0.01, 0.8) * 0.55).astype(np.float32)
        audio[int(start * SR): int(start * SR) + n] += tone
    write_wav(d / "event-audio.wav", audio, SR)
    filters = [
        f"drawtext=fontfile={FONT}:text='LIVE EVENT DEMO':x=24:y=24:fontsize=30:fontcolor=white:borderw=2:bordercolor=black",
        f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':x=w-tw-24:y=h-th-24:fontsize=34:fontcolor=white:box=1:boxcolor=black@0.55",
    ]
    for start, end, label in events:
        filters.append(f"drawbox=x=0:y=0:w=iw:h=ih:color=white@0.85:t=fill:enable='between(t,{start},{start+0.6})'")
        filters.append(f"drawtext=fontfile={FONT}:text='{label}':x=(w-tw)/2:y=(h-th)/2:fontsize=64:fontcolor=red:borderw=3:bordercolor=white:enable='between(t,{start},{end})'")
    ffmpeg_video(d / "live-event-60s.mp4", "testsrc2=size=640x360:rate=24:duration=60", 60, vf=",".join(filters), audio_path=d / "event-audio.wav", crf=31)
    (d / "event-audio.wav").unlink(missing_ok=True)

    # 4. composition-guides: 16:9 canvas with center subject, edge title, bottom caption
    d = OUT / "04-composition-guides"
    filters = [
        "drawbox=x=0:y=0:w=iw:h=ih:color=0x1b2430:t=fill",
        "drawbox=x=iw*0.30:y=ih*0.28:w=iw*0.40:h=ih*0.44:color=0x2563eb:t=fill",
        "drawtext=fontfile={}:text='CENTER SUBJECT':x=(w-tw)/2:y=(h-th)/2:fontsize=42:fontcolor=white".format(FONT),
        "drawtext=fontfile={}:text='TITLE NEAR EDGE':x=20:y=18:fontsize=34:fontcolor=white".format(FONT),
        "drawtext=fontfile={}:text='SUBTITLE NEAR BOTTOM':x=(w-tw)/2:y=h-th-20:fontsize=30:fontcolor=yellow".format(FONT),
        "drawtext=fontfile={}:text='9x16 center crop keeps the blue subject only':x=(w-tw)/2:y=h-54:fontsize=20:fontcolor=white".format(FONT),
        "drawbox=x=iw*0.4375:y=0:w=2:h=ih:color=0x22c55e:t=fill",
        "drawbox=x=iw*0.5625:y=0:w=2:h=ih:color=0x22c55e:t=fill",
    ]
    ffmpeg_video(d / "safe-area-16x9.mp4", "color=c=0x1b2430:s=1280x720:r=24:d=15", 15, width=1280, height=720, vf=",".join(filters), crf=28)

    # 5. beat-sync: 100 BPM (20s) and 128 BPM (12s)
    d = OUT / "05-beat-sync"
    write_wav(d / "beat-100bpm-20s.wav", make_beat_track(100, 20, seed=1), SR)
    write_wav(d / "beat-128bpm-12s.wav", make_beat_track(128, 12, seed=2), SR)

    # 6. waveform-sync: reference mic with 3.0s lead, cam-a 0s, cam-b 1.2s, recorder-c 1.8s
    d = OUT / "06-waveform-sync"
    base = make_event_audio(15, seed=11)
    write_wav(d / "ref-mic-lead3.0s.wav", np.concatenate([silence(3.0, SR, 1), base]), SR)
    write_wav(d / "recorder-c-lead1.8s.wav", np.concatenate([silence(1.8, SR, 1), base]), SR)
    cam_a_audio = d / "_cam_a.wav"
    write_wav(cam_a_audio, base, SR)
    ffmpeg_video(d / "camera-a-lead0s.mp4", "color=c=0x7c3aed:s=640x360:r=24:d=15", 15, vf=f"drawtext=fontfile={FONT}:text='CAMERA A (audio lead 0s)':x=24:y=24:fontsize=28:fontcolor=white", audio_path=cam_a_audio, crf=31)
    cam_b_audio = d / "_cam_b.wav"
    write_wav(cam_b_audio, np.concatenate([silence(1.2, SR, 1), base]), SR)
    ffmpeg_video(d / "camera-b-lead1.2s.mp4", "color=c=0xdc2626:s=640x360:r=24:d=16.2", 16.2, vf=f"drawtext=fontfile={FONT}:text='CAMERA B (audio lead 1.2s)':x=24:y=24:fontsize=28:fontcolor=white", audio_path=cam_b_audio, crf=31)
    cam_a_audio.unlink(missing_ok=True)
    cam_b_audio.unlink(missing_ok=True)

    # 7. loudness-kit: 14s program normalized to ~ -26 / -16 / -9 LUFS
    d = OUT / "07-qc-dispatch-loudness"
    sr48 = 48000
    prog = make_program_audio(14)
    base_wav = d / "_base.wav"
    write_wav(base_wav, prog, sr48)
    specs = [("loudness-26LUFS-quiet.wav", -26, -2), ("loudness-16LUFS-target.wav", -16, -1), ("loudness-9LUFS-loud.wav", -9, -0.5)]
    for fname, target, tp in specs:
        run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(base_wav), "-af", f"loudnorm=I={target}:TP={tp}:LRA=9", "-ar", "48000", "-ac", "2", str(d / fname)])
    base_wav.unlink(missing_ok=True)
    # hard-clipped loud track for true-peak violation testing
    t = np.arange(int(6 * 48000)) / 48000
    clipped = np.clip(2.4 * np.sin(2 * np.pi * 220 * t), -1.0, 1.0).astype(np.float32)
    write_wav(d / "loudness-clipped-peak.wav", np.stack([clipped, clipped], axis=1), 48000)

    # 8. project-doctor: used/unused/external sample clips
    d = OUT / "08-project-doctor"
    def small_clip(path: Path, hue: int, text: str, dur: float = 6.0) -> None:
        vf = f"hue=h={hue}:s=1.2,drawtext=fontfile={FONT}:text='{text}':x=20:y=20:fontsize=32:fontcolor=white:borderw=2:bordercolor=black"
        ffmpeg_video(path, f"testsrc2=size=640x360:rate=24:duration={dur}", dur, vf=vf, crf=33)
    small_clip(d / "used-assets" / "clip-used-01.mp4", 20, "USED 01")
    small_clip(d / "used-assets" / "clip-used-02.mp4", 140, "USED 02")
    small_clip(d / "unused-assets" / "clip-unused-extra.mp4", 260, "UNUSED EXTRA")
    small_clip(d / "external-disk" / "clip-external.mp4", 60, "EXTERNAL DISK")

    # 9. qc-dispatch (incl. merged loudness): black/silence defects, 20s
    d = OUT / "09-qc-dispatch"
    qc_audio = np.zeros(int(20 * SR), dtype=np.float32)
    rng = np.random.default_rng(9)
    for start, end in [(0, 4), (7, 13), (16, 20)]:
        n = int((end - start) * SR)
        tt = np.arange(n) / SR
        tone = (0.32 * np.sin(2 * np.pi * 330 * tt) + 0.12 * rng.standard_normal(n)) * np.clip(np.minimum(1, tt / 0.05), 0, 1)
        qc_audio[int(start * SR): int(start * SR) + n] = tone.astype(np.float32)
    qc_audio_wav = d / "_qc.wav"
    write_wav(qc_audio_wav, qc_audio, SR)
    vf = (
        f"drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,4,7)',"
        f"drawtext=fontfile={FONT}:text='QC DEMO':x=24:y=24:fontsize=32:fontcolor=white:borderw=2:bordercolor=black,"
        f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':x=w-tw-24:y=h-th-24:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.5"
    )
    ffmpeg_video(d / "qc-black-silence-demo.mp4", "testsrc2=size=640x360:rate=24:duration=20", 20, vf=vf, audio_path=qc_audio_wav, crf=31)
    qc_audio_wav.unlink(missing_ok=True)

    # 10. frame-review: 20s clip with readable counter
    d = OUT / "10-frame-review"
    vf = (
        f"drawtext=fontfile={FONT}:text='FRAME REVIEW DEMO':x=24:y=24:fontsize=30:fontcolor=white:borderw=2:bordercolor=black,"
        f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':x=w-tw-24:y=h-th-24:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.5"
    )
    ffmpeg_video(d / "review-demo-20s.mp4", "testsrc2=size=640x360:rate=24:duration=20", 20, vf=vf, crf=31)

    print(f"Generated test media under {OUT}")


if __name__ == "__main__":
    make_all()
