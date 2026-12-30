"""
Mixes the dice sounds into assets/audio/dice/<material>-<part>.wav.

Each material is one roll in two parts, because an online die can stay in the air
until the server answers: `rattle` as it leaves the hand, and a landing on the
frame it hits the table. The landing comes twice, so that rolls in a row are not
copies of each other. A landing is the hit, the small hop and one last tick, on
the clock of src/render/dieRoll.ts.

The recordings are gitignored: assets/source/DICE-SOUNDS.md says where each comes
from. Numbers are Freesound ids. Needs ffmpeg, numpy and scipy.

Run: python3 scripts/mix-dice-sounds.py
"""

import subprocess
import wave
from pathlib import Path

import numpy as np
from scipy.signal import bilinear_zpk, butter, resample_poly, sosfilt, zpk2sos

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets/source/raw-dice"
OUT = ROOT / "assets/audio/dice"
RATE = 44100

# Milliseconds after the hit.
HOP = 160
LAST_TICK = 232
# When each knock of the rattle falls, in ms, and how loud it is.
RATTLE = [(0, 0.42), (66, 0.34), (122, 0.40), (180, 0.26), (238, 0.20)]
# The length of every file. The knocks have died away by then.
RATTLE_MS = 318
LAND_MS = 322
# How loud a whole roll is, A-weighted, over its loudest 50 ms: what the one dice
# sound before these measured, so that no die is louder than the game was.
LEVEL = 0.09670

# (recording, start ms, length ms) of single knocks. `pitch` above 1 is higher, and
# `thud` puts a little table under a light material.
MATERIALS = {
    "wood": dict(tick=[(319228, 92, 120), (319226, 170, 120)], hit=(319228, 92, 170), hop=(319226, 170, 180), pitch=0.82),
    "metal": dict(tick=[(259553, 192, 120), (259553, 448, 70)], hit=(96135, 41, 215), hop=(96135, 41, 160), pitch=0.9, thud=0.35),
    "glass": dict(tick=[(837694, 108, 45), (837692, 51, 48)], hit=(837690, 108, 125), hop=(837690, 234, 68), pitch=1.0, thud=0.18),
    "stone": dict(tick=[(431019, 41, 90), (504389, 17, 60)], hit=(504389, 17, 160), hop=(431019, 41, 200), pitch=0.92),
    "plastic": dict(tick=[(661935, 224, 85), (661935, 314, 72)], hit=(661935, 37, 100), hop=(661935, 472, 44), pitch=1.0),
}
THUD = (319228, 92, 120)

recordings: dict[int, np.ndarray] = {}


def recording(number: int) -> np.ndarray:
    if number not in recordings:
        path = RAW / f"{number}.mp3"
        if not path.exists():
            raise SystemExit(f"missing {path}: see assets/source/DICE-SOUNDS.md")
        cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
        recordings[number] = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).astype(float)
    return recordings[number]


def samples(ms: float) -> int:
    return int(ms * RATE / 1000)


def loudest(x: np.ndarray, ms: float) -> float:
    n = samples(ms)
    return float(np.sqrt(np.convolve(x**2, np.ones(n) / n, "same").max()))


def knock(cut: tuple[int, float, float], pitch: float) -> np.ndarray:
    """One knock out of a recording, with every knock's loudest 8 ms equal."""
    number, start, length = cut
    first = max(0, int((start - 1.5) * RATE / 1000))
    x = recording(number)[first : first + int((length + 1.5) * RATE / 1000)].copy()
    x -= x.mean()
    n = int(RATE * 0.0008)
    x[:n] *= np.linspace(0, 1, n)
    m = max(1, int(len(x) * 0.35))
    x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    x = resample_poly(x, round(1000 / pitch), 1000)
    return x / loudest(x, 8)


def put(y: np.ndarray, x: np.ndarray, ms: float, gain: float) -> None:
    a = samples(ms)
    b = min(len(y), a + len(x))
    y[a:b] += x[: b - a] * gain


def loudness(x: np.ndarray) -> float:
    """A-weighted, over the loudest 50 ms."""
    poles = -2 * np.pi * np.array([20.598997, 20.598997, 107.65265, 737.86223, 12194.217, 12194.217])
    z, p, k = bilinear_zpk([0, 0, 0, 0], poles, 1, RATE)
    at_1k = np.exp(2j * np.pi * 1000 / RATE)
    gain = abs(k * np.prod(at_1k - z) / np.prod(at_1k - p))
    return loudest(sosfilt(zpk2sos(z, p, k), x) / gain, 50)


def clean(y: np.ndarray) -> np.ndarray:
    return sosfilt(butter(2, 90, "high", fs=RATE, output="sos"), y)


def limit(y: np.ndarray) -> np.ndarray:
    if np.abs(y).max() <= 0.89:
        return y
    return np.where(np.abs(y) > 0.6, np.sign(y) * (0.6 + 0.29 * np.tanh((np.abs(y) - 0.6) / 0.29)), y)


def rattle(m: dict, y: np.ndarray) -> np.ndarray:
    rng = np.random.default_rng(7)
    for i, (at, gain) in enumerate(RATTLE):
        put(y, knock(m["tick"][i % len(m["tick"])], m["pitch"] * (1 + rng.uniform(-0.05, 0.05))), at, gain)
    return y


def landing(m: dict, y: np.ndarray, at: float = 0, second: bool = False) -> np.ndarray:
    """`second` is the other way down: a touch lower, and a quicker, firmer hop."""
    pitch = m["pitch"] * (0.94 if second else 1)
    hop, last = (HOP - 14, LAST_TICK - 30) if second else (HOP, LAST_TICK)
    put(y, knock(m["hit"], pitch), at, 1.0)
    put(y, knock(m["hop"], pitch * 1.04), at + hop, 0.5 if second else 0.42)
    put(y, knock(m["tick"][1 if second else 0], pitch * 1.08), at + last, 0.17)
    if m.get("thud"):
        low = sosfilt(butter(2, 900, "low", fs=RATE, output="sos"), knock(THUD, 0.7))
        put(y, low, at, m["thud"])
        put(y, low, at + hop, m["thud"] * 0.4)
    return y


def save(name: str, y: np.ndarray, ms: float) -> None:
    y = y[: samples(ms)].copy()
    n = samples(25)
    y[-n:] *= np.linspace(1, 0, n)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    print(f"{name:<14} {len(y) / RATE * 1000:.0f} ms  peak {np.abs(y).max():.2f}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, m in MATERIALS.items():
        blank = lambda ms: np.zeros(samples(ms))
        # Set by the whole roll, so that its two parts keep their balance.
        gain = LEVEL / loudness(clean(landing(m, rattle(m, blank(1050)), at=400)))
        save(f"{name}-rattle", limit(clean(rattle(m, blank(600))) * gain), RATTLE_MS)
        save(f"{name}-land1", limit(clean(landing(m, blank(600))) * gain), LAND_MS)
        save(f"{name}-land2", limit(clean(landing(m, blank(600), second=True)) * gain), LAND_MS)


main()
