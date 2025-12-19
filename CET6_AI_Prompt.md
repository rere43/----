# CET-6 极简全能 AI 提示词 (分段语音版)

请将以下内容发给 AI：

---
**Task:** 逐年生成 **每年 6 篇** 符合 CET-6 难度的阅读文章数据，覆盖 2000-2025 年份。

**Requirements:**
1. **结构固定**：每篇文章必须包含 **严格 3 段** (3 chunks)。
2. **段落长度**：每段 2-4 句，整篇约 100-120 词。
3. **内容完整**：包含 `id`, `year`, `category`, `title`, `title_zh`, `source`。
4. **译文与生词**：每段提供完整译文及 3-5 个核心词汇（带音标、词性、中英释义）。
5. **JSON Format:** 仅输出 JSON。注意 `chunks` 中预留 `audio` 字段。

```json
{
  "id": "YYYY_cat_NN",
  "year": "YYYY",
  "category": "Technology", 
  "title": "Title",
  "title_zh": "中文标题",
  "source": "Source",
  "audio": "", // 预留整篇朗读
  "chunks": [
    {
      "text": "Paragraph 1...",
      "translation": "译文 1...",
      "audio": "", // 预留分段朗读
      "vocab": [...] 
    },
    { "text": "Paragraph 2...", "translation": "译文 2...", "audio": "", "vocab": [...] },
    { "text": "Paragraph 3...", "translation": "译文 3...", "audio": "", "vocab": [...] }
  ]
}
```
---

## 文章更新流程

### 步骤 1: 生成文章 JSON 文件
使用上述提示词生成指定年份的文章，保存到 `EnglishReader/data/articles/`。

### 步骤 2: 更新 manifest.json
将新文章条目添加到 `manifest.json`，保持年份降序。

### 步骤 3: 批量生成音频 (高性能并发分段版)
运行此脚本。它会为每篇文章生成：
1. **全文朗读** (`id_full.mp3`)
2. **分段朗读** (`id_chunk_0.mp3` 等)
3. **生词朗读** (`word.mp3`)

**脚本代码 (`generate_audio.py`)：**
```python
import json, os, asyncio, edge_tts

# --- 配置 ---
VOICE = "en-US-JennyNeural"
CONCURRENCY_LIMIT = 20
BASE_DIR = "EnglishReader/data"
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")
AUDIO_DIR = os.path.join(BASE_DIR, "audio")

def get_safe_path(subdir, name):
    d = os.path.join(AUDIO_DIR, subdir)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, name)

generated_vocab_cache = set()
cache_lock = asyncio.Lock()

async def gen(text, path):
    if os.path.exists(path): return
    try: await edge_tts.Communicate(text, VOICE).save(path)
    except Exception as e: print(f"Error: {e}")

async def process_article(filename, semaphore):
    async with semaphore:
        path = os.path.join(ARTICLES_DIR, filename)
        with open(path, 'r', encoding='utf-8') as f: data = json.load(f)
        
        print(f"[{filename}] Processing...")
        tasks = []
        
        # 1. 全文音频
        full_txt = f"{data['title']}.\n\n" + " ".join([c['text'] for c in data['chunks']])
        full_path = get_safe_path("articles", f"{data['id']}_full.mp3")
        tasks.append(gen(full_txt, full_path))
        data['audio'] = f"data/audio/articles/{data['id']}_full.mp3"

        # 2. 分段音频
        for i, chunk in enumerate(data['chunks']):
            chunk_path = get_safe_path("articles", f"{data['id']}_chunk_{i}.mp3")
            tasks.append(gen(chunk['text'], chunk_path))
            chunk['audio'] = f"data/audio/articles/{data['id']}_chunk_{i}.mp3"
            
            # 3. 生词音频
            for v in chunk.get('vocab', []):
                safe_w = "".join(filter(str.isalnum, v['word'])).lower()
                v_path = get_safe_path("vocab", f"{safe_w}.mp3")
                async with cache_lock:
                    if safe_w not in generated_vocab_cache:
                        tasks.append(gen(v['word'], v_path))
                        generated_vocab_cache.add(safe_w)
                v['audio'] = f"data/audio/vocab/{safe_w}.mp3"

        await asyncio.gather(*tasks)
        with open(path, 'w', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False, indent=2)

async def main():
    files = [f for f in os.listdir(ARTICLES_DIR) if f.endswith('.json')]
    semaphore = asyncio.Semaphore(CONCURRENCY_LIMIT)
    await asyncio.gather(*[process_article(f, semaphore) for f in files])
    print("Done!")

if __name__ == "__main__": asyncio.run(main())
```
