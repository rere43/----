import os
import asyncio
import edge_tts
import json

VOICE = "en-US-JennyNeural"
BASE_DIR = "EnglishReader/data"
AUDIO_DIR = os.path.join(BASE_DIR, "audio")
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")

# Failed files (0 bytes)
FAILED_ARTICLES = [
    "2022_tec_02_chunk_2.mp3",
    "2022_tec_02_full.mp3",
    "2022_tec_06_chunk_2.mp3",
    "2023_cul_05_chunk_0.mp3",
    "2023_eco_01_chunk_1.mp3",
    "2023_edu_03_chunk_0.mp3",
    "2023_env_04_chunk_0.mp3",
    "2023_env_04_chunk_2.mp3",
    "2023_env_04_full.mp3",
    "2024_cul_05_chunk_2.mp3",
    "2024_cul_05_full.mp3",
    "2024_eco_01_chunk_0.mp3",
    "2024_edu_03_full.mp3",
    "2024_env_04_chunk_2.mp3",
    "2024_tec_02_chunk_1.mp3",
    "2024_tec_06_chunk_2.mp3",
    "2025_eco_01_chunk_0.mp3",
]

FAILED_VOCAB = [
    "accelerated", "acceleration", "ambitious", "burnout", "caregiving",
    "compensating", "concentrated", "deployment", "distinctive", "divisive",
    "dominance", "drought", "enacted", "engagement", "exploitable",
    "fluctuations", "implications", "integrity", "misinformation", "moderation",
    "mortgage", "narratives", "novelty", "originality", "phishing",
    "prolonged", "prosecution", "prosperity", "radical", "reassessment",
    "redistribution", "replicate", "resilient", "restrictive", "reversal",
    "scrambled", "stringent", "tangible", "theatrical", "tightening",
    "unprecedented"
]

async def gen(text, path):
    try:
        print(f"Generating: {path}")
        communicate = edge_tts.Communicate(text, VOICE)
        await communicate.save(path)
        print(f"  Done: {path}")
    except Exception as e:
        print(f"  Error: {e}")

async def main():
    tasks = []

    # 1. Regenerate vocab audio
    for word in FAILED_VOCAB:
        path = os.path.join(AUDIO_DIR, "vocab", f"{word}.mp3")
        tasks.append(gen(word, path))

    # 2. Regenerate article audio
    for filename in FAILED_ARTICLES:
        # Parse filename: 2022_tec_02_chunk_2.mp3 or 2022_tec_02_full.mp3
        parts = filename.replace(".mp3", "").split("_")
        article_id = "_".join(parts[:3])  # e.g., 2022_tec_02

        # Load article JSON
        json_path = os.path.join(ARTICLES_DIR, f"{article_id}.json")
        try:
            with open(json_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
        except:
            print(f"Cannot load {json_path}")
            continue

        audio_path = os.path.join(AUDIO_DIR, "articles", filename)

        if "full" in filename:
            # Full article
            full_text = f"{data['title']}.\n\n" + " ".join([c['text'] for c in data['chunks']])
            tasks.append(gen(full_text, audio_path))
        elif "chunk" in filename:
            # Chunk audio
            chunk_idx = int(parts[-1])  # Last part is chunk number
            if chunk_idx < len(data['chunks']):
                tasks.append(gen(data['chunks'][chunk_idx]['text'], audio_path))

    # Run with limited concurrency
    semaphore = asyncio.Semaphore(5)

    async def limited_task(coro):
        async with semaphore:
            await coro

    await asyncio.gather(*[limited_task(t) for t in tasks])
    print("\nAll retry tasks completed!")

if __name__ == "__main__":
    asyncio.run(main())
