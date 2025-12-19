import json
import os
import asyncio
import edge_tts

# --- Configuration ---
VOICE = "en-US-JennyNeural"
CONCURRENCY_LIMIT = 20
BASE_DIR = "EnglishReader/data"
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")
AUDIO_DIR = os.path.join(BASE_DIR, "audio")

def get_safe_path(subdir, name):
    d = os.path.join(AUDIO_DIR, subdir)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, name)

async def gen(text, path):
    # Overwrite to ensure consistency
    try:
        communicate = edge_tts.Communicate(text, VOICE)
        await communicate.save(path)
    except Exception as e:
        print(f"Error speaking '{text[:20]}...': {e}")

async def process_article(filename, semaphore):
    async with semaphore:
        path = os.path.join(ARTICLES_DIR, filename)
        try:
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
        except:
            return

        print(f"[{filename}] Generating segmented audio...")
        tasks = []
        
        # 1. Full Article Audio
        full_text = f"{data['title']}.\n\n" + " ".join([c['text'] for c in data['chunks']])
        full_audio_name = f"{data['id']}_full.mp3"
        tasks.append(gen(full_text, get_safe_path("articles", full_audio_name)))
        data['audio'] = f"data/audio/articles/{full_audio_name}"

        # 2. Per-chunk Audio
        for i, chunk in enumerate(data['chunks']):
            chunk_audio_name = f"{data['id']}_chunk_{i}.mp3"
            tasks.append(gen(chunk['text'], get_safe_path("articles", chunk_audio_name)))
            chunk['audio'] = f"data/audio/articles/{chunk_audio_name}"
            
            # 3. Vocab Audio
            for v in chunk.get('vocab', []):
                safe_w = "".join([c for c in v['word'] if c.isalnum()]).lower()
                vocab_name = f"{safe_w}.mp3"
                tasks.append(gen(v['word'], get_safe_path("vocab", vocab_name)))
                v['audio'] = f"data/audio/vocab/{vocab_name}"

        await asyncio.gather(*tasks)
        
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

async def main():
    # Only process new 2011-2013 articles for now
    files = [f for f in os.listdir(ARTICLES_DIR) if f.startswith(('2011', '2012', '2013'))]
    semaphore = asyncio.Semaphore(CONCURRENCY_LIMIT)
    await asyncio.gather(*[process_article(f, semaphore) for f in files])
    print("All tasks finished successfully!")

if __name__ == "__main__":
    asyncio.run(main())
