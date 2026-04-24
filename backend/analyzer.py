"""
analyzer.py — Core audio analysis engine for KeyDetect.
Detects: Key, BPM, Duration, Loudness, Spectral features, Time Signature estimate.
"""

import librosa
import numpy as np
import soundfile as sf
import audioread
from typing import TypedDict


# ---------------------------------------------------------------------------
# Camelot Wheel mapping  (key → Camelot notation)
# ---------------------------------------------------------------------------
CAMELOT_MAP: dict[str, str] = {
    # Major keys  (outer wheel)
    "C major":  "8B", "G major":  "9B", "D major": "10B", "A major": "11B",
    "E major":  "12B", "B major": "1B", "F# major": "2B", "Db major": "3B",
    "Ab major": "4B", "Eb major": "5B", "Bb major": "6B", "F major":  "7B",
    # Minor keys  (inner wheel)
    "A minor":  "8A", "E minor":  "9A", "B minor": "10A", "F# minor": "11A",
    "C# minor": "12A", "G# minor": "1A", "D# minor": "2A", "Bb minor": "3A",
    "F minor":  "4A", "C minor":  "5A", "G minor":  "6A", "D minor":  "7A",
}

# Librosa's chroma keys → friendly names
PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Krumhansl–Schmuckler key profiles
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09,
                           2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53,
                           2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

# ---------------------------------------------------------------------------
# Chord templates (24 major + 24 minor triads, L2-normalised)
# ---------------------------------------------------------------------------
def _build_chord_templates() -> dict[str, np.ndarray]:
    templates: dict[str, np.ndarray] = {}
    for i, pitch in enumerate(PITCH_CLASSES):
        # Major triad: root, major 3rd (+4), perfect 5th (+7)
        maj = np.zeros(12)
        maj[i % 12] = 1.0
        maj[(i + 4) % 12] = 1.0
        maj[(i + 7) % 12] = 1.0
        templates[f"{pitch}maj"] = maj / np.linalg.norm(maj)
        # Minor triad: root, minor 3rd (+3), perfect 5th (+7)
        min_ = np.zeros(12)
        min_[i % 12] = 1.0
        min_[(i + 3) % 12] = 1.0
        min_[(i + 7) % 12] = 1.0
        templates[f"{pitch}min"] = min_ / np.linalg.norm(min_)
    return templates

CHORD_TEMPLATES = _build_chord_templates()


class ChordSegment(TypedDict):
    chord: str        # e.g. "Amaj", "Emin"
    start: float      # seconds
    end: float        # seconds
    confidence: float # 0–1


class AnalysisResult(TypedDict):
    key: str
    scale: str
    camelot: str
    key_confidence: float
    bpm: float
    bpm_confidence: float
    duration_sec: float
    duration_formatted: str
    time_signature: str
    loudness_rms: float
    loudness_dbfs: float
    spectral_centroid_hz: float
    spectral_rolloff_hz: float
    zero_crossing_rate: float
    sample_rate: int
    channels: int
    chroma_vector: list[float]
    chord_progression: list[ChordSegment]


def _format_duration(seconds: float) -> str:
    minutes = int(seconds // 60)
    secs = int(seconds % 60)
    return f"{minutes}:{secs:02d}"


def _load_audio(file_path: str) -> tuple[np.ndarray, int]:
    """
    Load audio with soundfile first, then fall back to audioread for
    formats not supported by libsndfile (e.g. some m4a/wma streams).
    Returns librosa-compatible shapes:
      - mono: (n,)
      - multi-channel: (channels, n)
    """
    # Fast path: PySoundFile
    try:
        data, sr = sf.read(file_path, dtype="float32", always_2d=True)
        y = data.T  # (channels, n)
        if y.shape[0] == 1:
            return y[0], int(sr)
        return y, int(sr)
    except Exception:
        pass

    # Fallback path: audioread without touching librosa's deprecated loader
    try:
        with audioread.audio_open(file_path) as input_file:
            sr = int(input_file.samplerate)
            channels = int(input_file.channels)
            buf: list[np.ndarray] = []

            for frame in input_file:
                frame_f = librosa.util.buf_to_float(frame, dtype=np.float32)
                buf.append(frame_f)

        if not buf:
            raise ValueError("Audio file contained no decodable frames.")

        y = np.concatenate(buf)

        if channels > 1:
            usable = (len(y) // channels) * channels
            y = y[:usable].reshape((-1, channels)).T
            return y, sr

        return y, sr

    except Exception as exc:
        decoder_error = str(exc).strip() or exc.__class__.__name__
        raise ValueError(
            "Could not decode audio file. "
            "Install FFmpeg and ensure it is available on PATH for m4a/webm/opus sources. "
            f"Decoder error: {decoder_error}"
        ) from exc


def _detect_key(y: np.ndarray, sr: int) -> tuple[str, str, float]:
    """
    Krumhansl–Schmuckler algorithm on mean chroma vector.
    Returns (key_name, scale, confidence_0_to_1).
    """
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=36)
    chroma_mean = np.mean(chroma, axis=1)  # shape (12,)

    best_key, best_scale, best_corr = "C", "major", -np.inf

    for i, pitch in enumerate(PITCH_CLASSES):
        rolled_major = np.roll(MAJOR_PROFILE, i)
        rolled_minor = np.roll(MINOR_PROFILE, i)

        corr_maj = np.corrcoef(chroma_mean, rolled_major)[0, 1]
        corr_min = np.corrcoef(chroma_mean, rolled_minor)[0, 1]

        if corr_maj > best_corr:
            best_corr, best_key, best_scale = corr_maj, pitch, "major"
        if corr_min > best_corr:
            best_corr, best_key, best_scale = corr_min, pitch, "minor"

    # Normalise correlation (-1..1) → confidence (0..1)
    confidence = round(float((best_corr + 1) / 2), 3)
    return best_key, best_scale, confidence


def _detect_chords(y_mono: np.ndarray, sr: int, duration: float) -> list[ChordSegment]:
    """
    Template-matching chord detection on time-varying CQT chroma.
    Returns a list of chord segments with start/end times.
    """
    try:
        # Resample to 22050 Hz for speed (chord resolution doesn't need high SR)
        target_sr = 22050
        y_c = librosa.resample(y_mono, orig_sr=sr, target_sr=target_sr) if sr != target_sr else y_mono
        hop = 4096  # ~0.186 s per frame at 22050 Hz

        chroma = librosa.feature.chroma_cqt(y=y_c, sr=target_sr, hop_length=hop, bins_per_octave=36)
        # chroma shape: (12, T)
        times = librosa.frames_to_time(np.arange(chroma.shape[1]), sr=target_sr, hop_length=hop)

        chord_names = list(CHORD_TEMPLATES.keys())
        templates_mat = np.stack(list(CHORD_TEMPLATES.values()), axis=1)  # (12, 48)

        # Normalise each chroma frame and compute dot-product against all templates
        norms = np.linalg.norm(chroma, axis=0, keepdims=True) + 1e-8
        chroma_norm = chroma / norms  # (12, T)
        scores = templates_mat.T @ chroma_norm  # (48, T)

        best_idx = np.argmax(scores, axis=0)    # (T,)
        best_conf = scores[best_idx, np.arange(scores.shape[1])]  # (T,)

        # Build raw frame labels
        frame_chords = [chord_names[i] for i in best_idx]

        # Segment consecutive identical chords
        segments: list[ChordSegment] = []
        seg_start = float(times[0])
        seg_chord = frame_chords[0]
        seg_confs: list[float] = [float(best_conf[0])]

        for t_idx in range(1, len(frame_chords)):
            if frame_chords[t_idx] == seg_chord:
                seg_confs.append(float(best_conf[t_idx]))
            else:
                segments.append(ChordSegment(
                    chord=seg_chord,
                    start=round(seg_start, 3),
                    end=round(float(times[t_idx]), 3),
                    confidence=round(float(np.mean(seg_confs)), 3),
                ))
                seg_start = float(times[t_idx])
                seg_chord = frame_chords[t_idx]
                seg_confs = [float(best_conf[t_idx])]

        # Flush last segment
        segments.append(ChordSegment(
            chord=seg_chord,
            start=round(seg_start, 3),
            end=round(duration, 3),
            confidence=round(float(np.mean(seg_confs)), 3),
        ))

        # Merge very short segments (< 0.4 s) into the previous one
        MIN_SEG = 0.4
        merged: list[ChordSegment] = []
        for seg in segments:
            if merged and (seg["end"] - seg["start"]) < MIN_SEG:
                merged[-1] = ChordSegment(
                    chord=merged[-1]["chord"],
                    start=merged[-1]["start"],
                    end=seg["end"],
                    confidence=merged[-1]["confidence"],
                )
            else:
                merged.append(seg)

        # Cap at 80 segments for UI sanity
        return merged[:80]

    except Exception:
        return []


def _estimate_time_signature(y: np.ndarray, sr: int) -> str:
    """
    Rough estimate: count beats in a bar using the onset envelope.
    Returns a string like '4/4', '3/4', or '6/8'.
    """
    try:
        onset_env = librosa.onset.onset_strength(y=y, sr=sr)
        tempo, beats = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
        if len(beats) < 4:
            return "4/4"  # fallback

        # Check beat intervals
        intervals = np.diff(beats)
        median_interval = np.median(intervals)

        # Group beats: if a strong beat repeats every 3 → 3/4, every 4 → 4/4
        # Simple heuristic via spectral flux grouping
        groups3 = sum(1 for x in intervals if abs(x - 3 * median_interval / 3) < 0.2 * median_interval)
        groups4 = sum(1 for x in intervals if abs(x - 4 * median_interval / 4) < 0.2 * median_interval)

        if groups3 > groups4:
            return "3/4"
        return "4/4"
    except Exception:
        return "4/4"


def analyze_audio(file_path: str) -> AnalysisResult:
    """
    Full audio analysis pipeline.
    Raises ValueError on invalid/corrupt audio.
    """
    y, sr = _load_audio(file_path)

    # Channel info before converting to mono
    if y.ndim == 2:
        channels = y.shape[0]
        y_mono = librosa.to_mono(y)
    else:
        channels = 1
        y_mono = y

    duration = librosa.get_duration(y=y_mono, sr=sr)

    # ── Key Detection ────────────────────────────────────────────────────────
    key_root, scale, key_confidence = _detect_key(y_mono, sr)
    key_label = f"{key_root} {scale}"
    camelot = CAMELOT_MAP.get(key_label, "N/A")
    # Normalise enharmonic aliases for lookup (e.g. D# == Eb)
    if camelot == "N/A":
        enharmonic = {
            "C# major": "Db major", "D# major": "Eb major",
            "A# major": "Bb major", "G# major": "Ab major",
            "A# minor": "Bb minor", "D# minor": "Eb minor",
        }
        camelot = CAMELOT_MAP.get(enharmonic.get(key_label, ""), "N/A")

    # ── BPM ─────────────────────────────────────────────────────────────────
    onset_env = librosa.onset.onset_strength(y=y_mono, sr=sr)
    tempo_arr, _ = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
    bpm = float(np.atleast_1d(tempo_arr)[0])
    # Confidence: tighter autocorrelation peak → higher confidence
    try:
        ac = librosa.autocorrelate(onset_env)
        peak = float(ac[1] / ac[0]) if ac[0] != 0 else 0.5
        bpm_confidence = round(min(max(peak, 0.0), 1.0), 3)
    except Exception:
        bpm_confidence = 0.5

    # ── Loudness ─────────────────────────────────────────────────────────────
    rms_arr = librosa.feature.rms(y=y_mono)
    rms = float(np.mean(rms_arr))
    dbfs = float(20 * np.log10(rms + 1e-9))

    # ── Spectral Features ────────────────────────────────────────────────────
    spec_centroid = librosa.feature.spectral_centroid(y=y_mono, sr=sr)
    spec_rolloff = librosa.feature.spectral_rolloff(y=y_mono, sr=sr, roll_percent=0.85)
    zcr = librosa.feature.zero_crossing_rate(y_mono)

    # ── Chroma vector (for UI radar/bar chart) ───────────────────────────────
    chroma = librosa.feature.chroma_cqt(y=y_mono, sr=sr, bins_per_octave=36)
    chroma_mean = np.mean(chroma, axis=1).tolist()
    # ── Chord Progression ──────────────────────────────────────────────────
    chord_progression = _detect_chords(y_mono, sr, duration)
    # ── Time Signature ───────────────────────────────────────────────────────
    time_sig = _estimate_time_signature(y_mono, sr)

    return AnalysisResult(
        key=key_root,
        scale=scale,
        camelot=camelot,
        key_confidence=key_confidence,
        bpm=round(bpm, 2),
        bpm_confidence=bpm_confidence,
        duration_sec=round(duration, 3),
        duration_formatted=_format_duration(duration),
        time_signature=time_sig,
        loudness_rms=round(rms, 6),
        loudness_dbfs=round(dbfs, 2),
        spectral_centroid_hz=round(float(np.mean(spec_centroid)), 2),
        spectral_rolloff_hz=round(float(np.mean(spec_rolloff)), 2),
        zero_crossing_rate=round(float(np.mean(zcr)), 6),
        sample_rate=int(sr),
        channels=channels,
        chroma_vector=[round(v, 4) for v in chroma_mean],
        chord_progression=chord_progression,
    )
