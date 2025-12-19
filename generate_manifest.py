"""
自动扫描 articles 目录，生成 manifest.json
运行: python generate_manifest.py
"""
import json
import os

ARTICLES_DIR = "EnglishReader/data/articles"
MANIFEST_PATH = "EnglishReader/data/manifest.json"

def generate_manifest():
    articles = []

    for filename in os.listdir(ARTICLES_DIR):
        if not filename.endswith('.json'):
            continue

        filepath = os.path.join(ARTICLES_DIR, filename)
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)

        articles.append({
            "id": data.get("id", filename.replace('.json', '')),
            "year": data.get("year", ""),
            "category": data.get("category", ""),
            "title": data.get("title", ""),
            "title_zh": data.get("title_zh", ""),
            "filename": f"articles/{filename}"
        })

    # 按年份降序、ID升序排列
    articles.sort(key=lambda x: (-int(x['year']), x['id']))

    with open(MANIFEST_PATH, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)

    print(f"Generated manifest.json with {len(articles)} articles")

if __name__ == "__main__":
    generate_manifest()
