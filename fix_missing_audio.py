"""
检查并修复缺失/损坏的音频文件
- 扫描所有文章JSON，提取所需音频列表
- 检查缺失文件（不存在或0字节）
- 自动生成缺失的音频
"""
import json, os, asyncio, edge_tts

# --- 配置 ---
VOICE = "en-US-JennyNeural"
CONCURRENCY_LIMIT = 10
BASE_DIR = "EnglishReader/data"
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")
AUDIO_DIR = os.path.join(BASE_DIR, "audio")

def get_safe_word(word):
    """将单词转换为安全的文件名"""
    return "".join(filter(str.isalnum, word)).lower()

def check_audio_file(path):
    """检查音频文件是否有效（存在且非空）"""
    return os.path.exists(path) and os.path.getsize(path) > 0

def scan_missing_audio():
    """扫描所有文章，返回缺失的音频列表"""
    missing = {"articles": [], "vocab": []}
    vocab_checked = set()

    for filename in os.listdir(ARTICLES_DIR):
        if not filename.endswith('.json'):
            continue

        path = os.path.join(ARTICLES_DIR, filename)
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)

        article_id = data['id']

        # 检查全文音频
        full_path = os.path.join(AUDIO_DIR, "articles", f"{article_id}_full.mp3")
        if not check_audio_file(full_path):
            full_text = f"{data['title']}.\n\n" + " ".join([c['text'] for c in data['chunks']])
            missing["articles"].append({
                "path": full_path,
                "text": full_text,
                "type": "full",
                "id": article_id
            })

        # 检查分段音频
        for i, chunk in enumerate(data['chunks']):
            chunk_path = os.path.join(AUDIO_DIR, "articles", f"{article_id}_chunk_{i}.mp3")
            if not check_audio_file(chunk_path):
                missing["articles"].append({
                    "path": chunk_path,
                    "text": chunk['text'],
                    "type": "chunk",
                    "id": f"{article_id}_chunk_{i}"
                })

            # 检查词汇音频
            for v in chunk.get('vocab', []):
                word = v['word']
                safe_word = get_safe_word(word)
                if safe_word in vocab_checked:
                    continue
                vocab_checked.add(safe_word)

                vocab_path = os.path.join(AUDIO_DIR, "vocab", f"{safe_word}.mp3")
                if not check_audio_file(vocab_path):
                    missing["vocab"].append({
                        "path": vocab_path,
                        "text": word,
                        "word": safe_word
                    })

    return missing

async def gen_audio(text, path, semaphore):
    """生成单个音频文件"""
    async with semaphore:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        # 删除可能存在的0字节文件
        if os.path.exists(path) and os.path.getsize(path) == 0:
            os.remove(path)
        try:
            await edge_tts.Communicate(text, VOICE).save(path)
            print(f"  ✓ {os.path.basename(path)}")
            return True
        except Exception as e:
            print(f"  ✗ {os.path.basename(path)}: {e}")
            return False

async def fix_missing(missing):
    """修复所有缺失的音频"""
    total = len(missing["articles"]) + len(missing["vocab"])
    if total == 0:
        print("所有音频文件完整，无需修复！")
        return

    print(f"\n发现 {total} 个缺失/损坏的音频文件:")
    print(f"  - 文章音频: {len(missing['articles'])} 个")
    print(f"  - 词汇音频: {len(missing['vocab'])} 个")
    print("\n开始生成...\n")

    semaphore = asyncio.Semaphore(CONCURRENCY_LIMIT)
    tasks = []

    # 文章音频
    if missing["articles"]:
        print("[文章音频]")
        for item in missing["articles"]:
            tasks.append(gen_audio(item["text"], item["path"], semaphore))

    # 词汇音频
    if missing["vocab"]:
        print("[词汇音频]")
        for item in missing["vocab"]:
            tasks.append(gen_audio(item["text"], item["path"], semaphore))

    results = await asyncio.gather(*tasks)
    success = sum(results)
    print(f"\n完成！成功: {success}/{total}")

def main():
    print("=" * 50)
    print("音频文件检查与修复工具")
    print("=" * 50)

    print("\n[1/2] 扫描缺失音频...")
    missing = scan_missing_audio()

    print("[2/2] 修复缺失音频...")
    asyncio.run(fix_missing(missing))

if __name__ == "__main__":
    main()
