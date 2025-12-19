# CET-6 极简全能 AI 提示词 (分段语音版)

请将以下内容发给 AI：

---
**Task:** 逐年生成 **每年 6 篇** 符合 CET-6 难度的阅读文章数据，覆盖 2000-2025 年份。

**Requirements:**
1. **结构固定**：每篇文章必须包含 **严格 3 段** (3 chunks)。
2. **段落长度**：每段 2-4 句，整篇约 100-120 词。
3. **内容完整**：包含 `id`, `year`, `category`, `title`, `title_zh`, `source`。
4. **译文与生词**：每段提供完整译文及 3-5 个核心词汇（带音标、词性、中英释义）。
5. **JSON Format:** 仅输出 JSON。`audio` 字段可留空，运行时自动识别。

```json
{
  "id": "YYYY_cat_NN",
  "year": "YYYY",
  "category": "Technology",
  "title": "Title",
  "title_zh": "中文标题",
  "source": "Source",
  "chunks": [
    {
      "text": "Paragraph 1...",
      "translation": "译文 1...",
      "vocab": [...]
    },
    { "text": "Paragraph 2...", "translation": "译文 2...", "vocab": [...] },
    { "text": "Paragraph 3...", "translation": "译文 3...", "vocab": [...] }
  ]
}
```
---

## 命名规范 (运行时自动识别)

应用会根据以下命名约定**自动推断音频路径**，无需在 JSON 中手动填写：

| 类型 | 命名格式 | 示例 |
|------|----------|------|
| 文章 ID | `{year}_{category}_{number}` | `2024_tec_06` |
| 文章文件 | `{id}.json` | `2024_tec_06.json` |
| 全文音频 | `{id}_full.mp3` | `2024_tec_06_full.mp3` |
| 段落音频 | `{id}_chunk_{n}.mp3` | `2024_tec_06_chunk_0.mp3` |
| 词汇音频 | `{word}.mp3` (小写字母数字) | `malicious.mp3` |

**Category 缩写：**
- `eco` - Economy (经济)
- `tec` - Technology (科技)
- `edu` - Education (教育)
- `env` - Environment (环境)
- `cul` - Culture (文化)

---

## 文章更新流程

### 步骤 1: 生成文章 JSON 文件
使用上述提示词生成指定年份的文章，保存到 `EnglishReader/data/articles/`。

### 步骤 2: 自动生成 manifest.json
运行脚本自动扫描 articles 目录并生成索引：

```bash
python generate_manifest.py
```

脚本会自动：
- 扫描所有 `.json` 文章文件
- 提取 `id`, `year`, `category`, `title`, `title_zh`
- 按年份降序排列
- 输出到 `manifest.json`

### 步骤 3: 批量生成音频 (高性能并发分段版)
运行此脚本。它会为每篇文章生成：
1. **全文朗读** (`{id}_full.mp3`)
2. **分段朗读** (`{id}_chunk_{n}.mp3`)
3. **生词朗读** (`{word}.mp3`)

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

### 步骤 4: 检查并修复缺失音频
如果音频生成过程中出现失败（0字节文件或缺失），运行修复脚本：

```bash
python fix_missing_audio.py
```

脚本会自动：
- 扫描所有文章 JSON，提取所需音频列表
- 检测缺失文件（不存在）和损坏文件（0字节）
- 仅重新生成有问题的音频文件

**脚本代码 (`fix_missing_audio.py`)：**
```python
"""
检查并修复缺失/损坏的音频文件
"""
import json, os, asyncio, edge_tts

VOICE = "en-US-JennyNeural"
CONCURRENCY_LIMIT = 10
BASE_DIR = "EnglishReader/data"
ARTICLES_DIR = os.path.join(BASE_DIR, "articles")
AUDIO_DIR = os.path.join(BASE_DIR, "audio")

def get_safe_word(word):
    return "".join(filter(str.isalnum, word)).lower()

def check_audio_file(path):
    return os.path.exists(path) and os.path.getsize(path) > 0

def scan_missing_audio():
    missing = {"articles": [], "vocab": []}
    vocab_checked = set()

    for filename in os.listdir(ARTICLES_DIR):
        if not filename.endswith('.json'): continue
        with open(os.path.join(ARTICLES_DIR, filename), 'r', encoding='utf-8') as f:
            data = json.load(f)

        article_id = data['id']

        # 全文音频
        full_path = os.path.join(AUDIO_DIR, "articles", f"{article_id}_full.mp3")
        if not check_audio_file(full_path):
            full_text = f"{data['title']}.\n\n" + " ".join([c['text'] for c in data['chunks']])
            missing["articles"].append({"path": full_path, "text": full_text})

        # 分段音频 + 词汇音频
        for i, chunk in enumerate(data['chunks']):
            chunk_path = os.path.join(AUDIO_DIR, "articles", f"{article_id}_chunk_{i}.mp3")
            if not check_audio_file(chunk_path):
                missing["articles"].append({"path": chunk_path, "text": chunk['text']})

            for v in chunk.get('vocab', []):
                safe_word = get_safe_word(v['word'])
                if safe_word in vocab_checked: continue
                vocab_checked.add(safe_word)
                vocab_path = os.path.join(AUDIO_DIR, "vocab", f"{safe_word}.mp3")
                if not check_audio_file(vocab_path):
                    missing["vocab"].append({"path": vocab_path, "text": v['word']})

    return missing

async def gen_audio(text, path, semaphore):
    async with semaphore:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if os.path.exists(path) and os.path.getsize(path) == 0:
            os.remove(path)
        try:
            await edge_tts.Communicate(text, VOICE).save(path)
            print(f"  ✓ {os.path.basename(path)}")
        except Exception as e:
            print(f"  ✗ {os.path.basename(path)}: {e}")

async def fix_missing(missing):
    total = len(missing["articles"]) + len(missing["vocab"])
    if total == 0:
        print("所有音频文件完整！")
        return
    print(f"发现 {total} 个缺失音频，开始修复...")
    semaphore = asyncio.Semaphore(CONCURRENCY_LIMIT)
    tasks = [gen_audio(item["text"], item["path"], semaphore)
             for item in missing["articles"] + missing["vocab"]]
    await asyncio.gather(*tasks)
    print("修复完成！")

if __name__ == "__main__":
    missing = scan_missing_audio()
    asyncio.run(fix_missing(missing))
```
