"""Batch-generate prerecorded dialogue audio with Kokoro TTS (hexgrad/Kokoro-82M).
Outputs compact mono MP3 clips in public/assets/audio/dialogue/ and updates ASSET_MANIFEST.json.
"""
from pathlib import Path
import json, subprocess, tempfile, warnings
import numpy as np
import soundfile as sf
from kokoro import KPipeline

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "audio" / "dialogue"
OUT_DIR.mkdir(parents=True, exist_ok=True)
MANIFEST = ROOT / "ASSET_MANIFEST.json"

# Character -> (lang_code, voice, speed)
VOICES = {
    "hero": ("a", "am_michael", 1.04),
    "rahul": ("a", "am_adam", 1.06),
    "mom": ("a", "af_heart", 0.98),
    "dad": ("b", "bm_george", 0.96),
    "tea": ("b", "bm_daniel", 1.0),
    "pharmacy": ("a", "am_onyx", 1.0),
    "kiosk": ("a", "af_sarah", 1.02),
    "bus": ("a", "am_fenrir", 0.98),
    "pedestrian": ("b", "bf_emma", 1.0),
}

LINES = [
    # Cinematic opening sequence (0-23s)
    ("hero_intro_1", "hero", "Wait... where am I? I don't recognize this place."),
    ("hero_intro_2", "hero", "Great. It's already this late. How am I supposed to get home?"),
    ("hero_intro_3", "hero", "Seriously? Ten percent? And I've only got fifty rupees."),
    ("hero_intro_4", "hero", "Okay. I need to find my way home before this thing dies. Think. There has to be a way."),

    # Gameplay event reactions
    ("hero_loc_tea", "hero", "Anand Tea House. Maybe the shopkeeper knows the way back."),
    ("hero_loc_pharmacy", "hero", "Shanti Medicals. That blue pharmacy sign. I can use this as a landmark."),
    ("hero_low_battery", "hero", "Five percent battery left. I really need to conserve power."),
    ("hero_open_map", "hero", "Checking the map quickly. Let's see where I am."),
    ("hero_directions", "hero", "Got it. Follow the landmarks and street signs."),
    ("hero_kiosk", "hero", "Jyoti Mobile charging point. Twenty rupees could buy me a boost."),
    ("hero_barrier", "hero", "The main road is completely closed for metro work. I need another route."),
    ("hero_missed_bus", "hero", "Not enough cash for the bus ticket. I'll have to make it on foot."),
    ("hero_battery_dead", "hero", "The phone just shut down. Alright, stay calm. Follow the street signs and ask around."),
    ("hero_home", "hero", "The blue gate and warm porch light. Finally, I made it home."),
    ("hero_alley", "hero", "This narrow alley cuts north behind the market. Worth a try."),

    # Phone conversation: Rahul (standard)
    ("call_rahul_1_hero", "hero", "Hey, Rahul. I'm kind of lost. Can you help me?"),
    ("call_rahul_2_rahul", "rahul", "What? Where are you right now?"),
    ("call_rahul_3_hero", "hero", "I don't know. There's a tea stall and a big intersection nearby."),
    ("call_rahul_4_rahul", "rahul", "Okay, look for a blue pharmacy sign. Take the road next to it. There should be a bus stop."),
    ("call_rahul_5_hero", "hero", "Got it. My battery is almost dead. I'll call you if I need help."),
    ("call_rahul_6_rahul", "rahul", "Save your battery, man. Take care."),

    # Phone conversation: Rahul (after barrier seen)
    ("call_rahul_alt_hero", "hero", "Rahul, the main road north is completely barricaded. What's the detour?"),
    ("call_rahul_alt_rahul", "rahul", "Metro work again. Head east at Market Crossing to Jyoti Mobile, then go straight north up Lantern Lane to Blue Gate. Or cut through the alley beside the blue pharmacy."),

    # Phone conversation: Mom
    ("call_mom_1_hero", "hero", "Hi Ma, I'm still out in Shanti Nagar. My phone is down to its last few percent."),
    ("call_mom_2_mom", "mom", "Beta, it's past ten thirty! Are you near the main Market Crossing?"),
    ("call_mom_3_hero", "hero", "Yeah, near Market Avenue. Trying to figure out the fastest way back."),
    ("call_mom_4_mom", "mom", "Don't waste your battery on the screen. Ask Anand at the tea stall, or catch Route 24 bus from West Market. The porch light at Blue Gate is on."),
    ("call_mom_5_hero", "hero", "Okay Ma, don't worry. I'll be home soon."),

    # Phone conversation: Dad
    ("call_dad_1_hero", "hero", "Hey Dad, the main M G Road north is blocked off for repairs."),
    ("call_dad_2_dad", "dad", "That excavation has been there all week. Turn east at Market Crossing toward Jyoti Mobile, then turn left up Lantern Lane straight to our blue gate."),
    ("call_dad_3_hero", "hero", "East Bazaar, then north on Lantern Lane. Got it, thanks Dad."),
    ("call_dad_4_dad", "dad", "Watch the traffic at the crossing and follow the lit signboards. See you soon."),

    # Key NPC interactions
    ("npc_tea_1", "tea", "Looking for Blue Gate? Walk north to Market Crossing, turn right down East Bazaar past Jyoti Mobile, then go straight north up Lantern Lane."),
    ("npc_tea_barrier", "tea", "Barricade blocked you? From Market Crossing go east to Lantern Lane, or head west past Shanti Medicals and slip north through Pharmacy Alley."),
    ("npc_pharmacy_1", "pharmacy", "That narrow alley right next to my blue signboard goes north past the roadwork. Follow the hanging bulbs to North Ring Road, then head east to Lantern Lane."),
    ("npc_kiosk_1", "kiosk", "Twenty rupees gets you fifteen percent charge in ten minutes. Or just walk straight north up Lantern Lane to Blue Gate."),
    ("npc_bus_1", "bus", "Route 24 goes straight to Lantern Lane North stop for thirty rupees. From there Blue Gate is just up the road."),
    ("npc_pedestrian_1", "pedestrian", "Wait for the green walk signal at Market Crossing. Blue Gate Residences is north up Lantern Lane on the east side."),
]

def main():
    pipelines = {
        "a": KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M"),
        "b": KPipeline(lang_code="b", repo_id="hexgrad/Kokoro-82M"),
    }
    durations = {}
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for clip_id, speaker, text in LINES:
            lang, voice, speed = VOICES[speaker]
            pipe = pipelines[lang]
            chunks = []
            for _, _, audio in pipe(text, voice=voice, speed=speed):
                chunks.append(audio)
            samples = np.concatenate(chunks) if len(chunks) > 1 else chunks[0]
            wav_path = tmp_dir / f"{clip_id}.wav"
            mp3_path = OUT_DIR / f"{clip_id}.mp3"
            sf.write(str(wav_path), samples, 24000)
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav_path), "-ac", "1", "-ar", "24000", "-b:a", "48k", str(mp3_path)],
                check=True,
            )
            durations[clip_id] = round(len(samples) / 24000.0, 2)
            print(f"generated {clip_id}.mp3 ({durations[clip_id]}s)", flush=True)

    (OUT_DIR / "durations.json").write_text(json.dumps(durations, indent=2) + "\n", "utf8")

    # Update ASSET_MANIFEST.json
    rows = {r["localPath"]: r for r in json.loads(MANIFEST.read_text("utf8"))}
    for p in sorted(OUT_DIR.glob("*")):
        key = p.relative_to(ROOT).as_posix()
        rows[key] = {
            "name": p.stem,
            "author": "Kokoro-82M (Apache-2.0) / THE LAST 10% script",
            "sourceUrl": "https://huggingface.co/hexgrad/Kokoro-82M",
            "license": "Apache-2.0",
            "localPath": key,
            "fileSize": p.stat().st_size,
        }
    MANIFEST.write_text(json.dumps(sorted(rows.values(), key=lambda r: r["localPath"]), ensure_ascii=False, indent=2) + "\n", "utf8")
    print(f"Done: {len(durations)} clips generated.")

if __name__ == "__main__":
    main()
