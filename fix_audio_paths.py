import json
import os

BASE_DIR = "EnglishReader/data"
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")

def fix_article(filename):
    path = os.path.join(ARTICLES_DIR, filename)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)
    except:
        print(f"Cannot load {path}")
        return

    article_id = data['id']

    # 1. Full article audio
    data['audio'] = f"data/audio/articles/{article_id}_full.mp3"

    # 2. Per-chunk audio and vocab audio
    for i, chunk in enumerate(data['chunks']):
        chunk['audio'] = f"data/audio/articles/{article_id}_chunk_{i}.mp3"

        for v in chunk.get('vocab', []):
            safe_w = "".join([c for c in v['word'] if c.isalnum()]).lower()
            v['audio'] = f"data/audio/vocab/{safe_w}.mp3"

    # Save updated JSON
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"Fixed: {filename}")

def main():
    files = [f for f in os.listdir(ARTICLES_DIR) if f.startswith(('2022', '2023', '2024', '2025'))]
    for f in files:
        fix_article(f)
    print(f"\nFixed {len(files)} articles!")

if __name__ == "__main__":
    main()
