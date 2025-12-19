document.addEventListener('DOMContentLoaded', () => {
    const els = {
        yearSelect: document.getElementById('yearSelect'),
        articleSelect: document.getElementById('articleSelect'),
        content: document.getElementById('article-content'),
        sidebar: document.getElementById('sidebar-vocab-list'),
        vocabCount: document.getElementById('vocabCount'),
        themeBtns: document.querySelectorAll('.theme-btn'),
        vocabBookBtn: document.getElementById('vocabBookBtn'),
        toggleTransBtn: document.getElementById('toggleTransBtn'),
        modal: document.getElementById('vocabModal'),
        closeModal: document.querySelector('.close-modal'),
        vocabList: document.getElementById('vocabList'),
        vocabAutoPlay: document.getElementById('vocabAutoPlay'),
        fontIncrease: document.getElementById('fontIncrease'),
        fontDecrease: document.getElementById('fontDecrease'),
        fontSizeDisplay: document.getElementById('fontSizeDisplay'),
        volumeSlider: document.getElementById('volumeSlider'),
        volumeIcon: document.getElementById('volumeIcon')
    };

    let globalVolume = 0.8;

    const fontSizes = ['small', 'medium', 'large', 'xlarge'];
    const fontSizeLabels = ['小', '中', '大', '特大'];

    let savedVocab = JSON.parse(localStorage.getItem('cet6_vocab')) || {};
    let history = JSON.parse(localStorage.getItem('cet6_history')) || {};
    let currentManifest = [];
    let isTransVisible = true;
    let currentAudio = null; 
    let currentSpeakingWord = null;
    let speakingTimer = null;

    function init() {
        const theme = localStorage.getItem('theme') || 'light';
        document.documentElement.setAttribute('data-theme', theme);
        const autoPlaySetting = localStorage.getItem('vocab_autoplay');
        if (autoPlaySetting !== null) {
            els.vocabAutoPlay.checked = autoPlaySetting === 'true';
        }
        // 初始化字号
        const savedFontSize = localStorage.getItem('font_size') || 'medium';
        setFontSize(savedFontSize);
        // 初始化音量
        const savedVolume = localStorage.getItem('volume');
        if (savedVolume !== null) {
            globalVolume = parseFloat(savedVolume);
            els.volumeSlider.value = globalVolume * 100;
            updateVolumeIcon();
        }
        setupEvents();
        loadManifest();
        updateVocabCount();
    }

    function setFontSize(size) {
        const idx = fontSizes.indexOf(size);
        if (idx === -1) return;
        document.documentElement.setAttribute('data-font-size', size);
        els.fontSizeDisplay.textContent = fontSizeLabels[idx];
        localStorage.setItem('font_size', size);
    }

    function changeFontSize(delta) {
        const current = document.documentElement.getAttribute('data-font-size') || 'medium';
        const idx = fontSizes.indexOf(current);
        const newIdx = Math.max(0, Math.min(fontSizes.length - 1, idx + delta));
        setFontSize(fontSizes[newIdx]);
    }

    function setVolume(value) {
        globalVolume = value;
        if (currentAudio) currentAudio.volume = globalVolume;
        localStorage.setItem('volume', globalVolume);
        updateVolumeIcon();
    }

    function updateVolumeIcon() {
        if (globalVolume === 0) {
            els.volumeIcon.textContent = '🔇';
        } else if (globalVolume < 0.5) {
            els.volumeIcon.textContent = '🔉';
        } else {
            els.volumeIcon.textContent = '🔊';
        }
    }

    function setupEvents() {
        els.themeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const t = btn.dataset.theme;
                document.documentElement.setAttribute('data-theme', t);
                localStorage.setItem('theme', t);
            });
        });

        els.vocabAutoPlay.addEventListener('change', (e) => localStorage.setItem('vocab_autoplay', e.target.checked));

        // 字号控制
        els.fontIncrease.addEventListener('click', () => changeFontSize(1));
        els.fontDecrease.addEventListener('click', () => changeFontSize(-1));

        // 音量控制
        els.volumeSlider.addEventListener('input', (e) => setVolume(e.target.value / 100));
        els.volumeIcon.addEventListener('click', () => {
            if (globalVolume > 0) {
                els.volumeSlider.dataset.prevVolume = globalVolume;
                setVolume(0);
                els.volumeSlider.value = 0;
            } else {
                const prev = parseFloat(els.volumeSlider.dataset.prevVolume) || 0.8;
                setVolume(prev);
                els.volumeSlider.value = prev * 100;
            }
        });

        // 通用播放函数
        window.playAudio = (src) => {
            stopAllAudio();
            currentAudio = new Audio(src);
            currentAudio.volume = globalVolume;
            currentAudio.play().catch(e => console.error(e));
        };

        function stopAllAudio() {
            if (currentAudio) {
                currentAudio.pause();
                currentAudio = null;
            }
            window.speechSynthesis.cancel();
        }

        // --- 合并的 mouseover 事件处理 (使用 passive 提高滚动性能) ---
        document.body.addEventListener('mouseover', (e) => {
            // 段落播放按钮悬停
            const btn = e.target.closest('.chunk-play-btn');
            if (btn) {
                const parent = btn.closest('.chunk');
                const pToggle = parent.querySelector('.play-toggle');
                if (pToggle && pToggle.innerHTML === '▶') pToggle.click();
                return;
            }

            // 核心词汇悬停 - 显示 tooltip 和播放发音
            const vocabWord = e.target.closest('.vocab-word');
            if (vocabWord) {
                const data = JSON.parse(decodeURIComponent(vocabWord.dataset.tooltip));
                const isPlaying = currentAudio && !currentAudio.paused && !currentAudio.ended;
                // 同一单词正在播放时，只刷新防抖计时器
                if (currentSpeakingWord === data.word && isPlaying) {
                    setSpeakingState(data.word);
                } else if (currentSpeakingWord !== data.word) {
                    stopAllAudio();
                    setSpeakingState(data.word);
                    if (data.audio) {
                        currentAudio = new Audio(data.audio);
                        currentAudio.volume = globalVolume;
                        currentAudio.play();
                    } else {
                        const utterance = new SpeechSynthesisUtterance(data.word);
                        utterance.voice = getEnglishVoice();
                        window.speechSynthesis.speak(utterance);
                    }
                }
                showTooltip(vocabWord);
                return;
            }

            // 侧边栏词汇卡片悬停 - 自动播放
            if (!els.vocabAutoPlay.checked) return;
            const card = e.target.closest('.v-card');
            if (card && !card.classList.contains('tooltip-card')) {
                const src = card.dataset.audio;
                const wordEl = card.querySelector('.word');
                if (wordEl) {
                    const word = wordEl.textContent;
                    if (src && currentSpeakingWord !== word) {
                        playAudio(src);
                        setSpeakingState(word);
                    }
                }
            }
        }, { passive: true });

        document.body.addEventListener('click', (e) => {
            const btn = e.target.closest('.chunk-play-btn');
            if (btn) {
                const parent = btn.closest('.chunk');
                const pToggle = parent.querySelector('.play-toggle');
                if (pToggle && pToggle.innerHTML === '⏸') pToggle.click();
            }
        });

        document.body.addEventListener('click', (e) => {
            const card = e.target.closest('.v-card');
            if (card && !card.classList.contains('tooltip-card') && !e.target.closest('.add-btn')) {
                const src = card.dataset.audio;
                if (src) playAudio(src);
            }
        });

        // 译文切换
        els.toggleTransBtn.addEventListener('click', () => {
            isTransVisible = !isTransVisible;
            els.content.classList.toggle('hide-trans', !isTransVisible);
            els.toggleTransBtn.innerHTML = isTransVisible ? '👁️ 译' : '🙈 译';
        });

        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key.toLowerCase() === 'q') { e.preventDefault(); els.toggleTransBtn.click(); }
        });

        els.yearSelect.addEventListener('change', (e) => populateArticles(e.target.value, true));
        els.articleSelect.addEventListener('change', (e) => { if(e.target.value) loadArticle(e.target.value); });
        els.vocabBookBtn.addEventListener('click', () => { renderVocabList(); els.modal.classList.remove('hidden'); });
        els.closeModal.addEventListener('click', () => els.modal.classList.add('hidden'));

        document.body.addEventListener('click', (e) => {
            const btn = e.target.closest('.add-btn');
            if (btn) {
                const data = JSON.parse(decodeURIComponent(btn.dataset.word));
                toggleWord(data);
                btn.textContent = savedVocab[data.word.toLowerCase()] ? '❤️' : '🤍';
            }
        });
    }

    function setSpeakingState(word) {
        currentSpeakingWord = word;
        if (speakingTimer) clearTimeout(speakingTimer);
        speakingTimer = setTimeout(() => { currentSpeakingWord = null; }, 1000);
    }

    function getEnglishVoice() {
        const voices = window.speechSynthesis.getVoices();
        return voices.find(v => v.name.includes('Zira')) || voices.find(v => v.lang.startsWith('en'));
    }

    function showTooltip(target) {
        const data = JSON.parse(decodeURIComponent(target.dataset.tooltip));
        const tooltip = document.getElementById('vocab-tooltip');
        tooltip.innerHTML = `<div><span class="word">${data.word}</span></div><div class="pos">${data.pos}</div><div style="font-size:0.8rem; opacity:0.6;">${data.phonetic}</div><div class="def">${data.definition}</div>`;
        tooltip.style.display = 'block';
        const rect = target.getBoundingClientRect();
        tooltip.style.left = `${rect.left}px`;
        tooltip.style.top = `${rect.bottom + 8}px`;
        const tRect = tooltip.getBoundingClientRect();
        if (tRect.right > window.innerWidth) tooltip.style.left = `${window.innerWidth - tRect.width - 20}px`;
        if (tRect.bottom > window.innerHeight) tooltip.style.top = `${rect.top - tRect.height - 8}px`;
    }

    document.body.addEventListener('mouseout', (e) => {
        if (e.target.closest('.vocab-word')) document.getElementById('vocab-tooltip').style.display = 'none';
    });

    // 根据命名约定自动生成音频路径
    function resolveAudioPaths(data) {
        const id = data.id;
        // 文章级音频
        if (!data.audio) {
            data.audio = `data/audio/articles/${id}_full.mp3`;
        }
        // 段落和词汇音频
        data.chunks.forEach((chunk, i) => {
            if (!chunk.audio) {
                chunk.audio = `data/audio/articles/${id}_chunk_${i}.mp3`;
            }
            (chunk.vocab || []).forEach(v => {
                if (!v.audio) {
                    const safeWord = v.word.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
                    v.audio = `data/audio/vocab/${safeWord}.mp3`;
                }
            });
        });
        return data;
    }

    async function loadManifest() {
        const res = await fetch('data/manifest.json');
        currentManifest = await res.json();
        const years = [...new Set(currentManifest.map(a => a.year))].sort().reverse();
        els.yearSelect.innerHTML = years.map(y => `<option value="${y}">${y}年</option>`).join('');
        if(years.length) { els.yearSelect.value = years[0]; populateArticles(years[0], true); }
    }

    function populateArticles(selectedYear, autoLoadFirst = false) {
        const filtered = currentManifest.filter(a => a.year === selectedYear);
        els.articleSelect.innerHTML = filtered.map(a => `<option value="${a.filename}">${history[a.id] ? '✓ ' : ''}${a.title}</option>`).join('');
        if(autoLoadFirst && filtered.length) loadArticle(filtered[0].filename);
    }

    async function loadArticle(file) {
        const res = await fetch(`data/${file}`);
        let data = await res.json();
        // 运行时自动补全音频路径
        data = resolveAudioPaths(data);
        if (!history[data.id]) { history[data.id] = true; localStorage.setItem('cet6_history', JSON.stringify(history)); populateArticles(els.yearSelect.value); }
        render(data);
    }

    // 创建自适应主题的播放器
    function createPlayerUI(src) {
        const wrapper = document.createElement('div');
        wrapper.className = 'custom-player';
        wrapper.innerHTML = `<button class="player-btn play-toggle">▶</button><input type="range" class="player-slider" value="0" step="0.1"><span class="player-time">00:00</span>`;
        
        const audio = new Audio(src);
        const btn = wrapper.querySelector('.play-toggle');
        const slider = wrapper.querySelector('.player-slider');
        const timeDisp = wrapper.querySelector('.player-time');

        btn.onclick = (e) => {
            e.stopPropagation();
            if (audio.paused) {
                if (currentAudio && currentAudio !== audio) currentAudio.pause();
                audio.play(); currentAudio = audio;
            } else { audio.pause(); }
        };

        audio.onplay = () => { btn.innerHTML = '⏸'; wrapper.classList.add('playing'); };
        audio.onpause = () => { btn.innerHTML = '▶'; wrapper.classList.remove('playing'); };
        audio.onended = () => { btn.innerHTML = '▶'; slider.value = 0; wrapper.classList.remove('playing'); };
        audio.ontimeupdate = () => {
            const pct = (audio.currentTime / audio.duration) * 100;
            slider.value = pct || 0;
            const m = Math.floor(audio.currentTime / 60), s = Math.floor(audio.currentTime % 60);
            timeDisp.innerText = `${m}:${s.toString().padStart(2,'0')}`;
        };
        slider.oninput = () => audio.currentTime = (slider.value / 100) * audio.duration;
        
        return wrapper;
    }

    function render(data) {
        els.content.innerHTML = `<h1 class="article-title">${data.title}</h1><div class="article-subtitle">${data.title_zh || ''}</div><div class="article-meta"><span>📅 ${data.year} 年</span><span>🏷️ ${data.category}</span></div>`;
        if (data.audio) {
            const p = createPlayerUI(data.audio);
            p.classList.add('article-level-player');
            els.content.appendChild(p);
        }
        els.sidebar.innerHTML = '';
        data.chunks.forEach((chunk, index) => {
            const div = document.createElement('div');
            div.className = 'chunk';
            
            let htmlText = chunk.text;
            const sortedVocab = [...(chunk.vocab || [])].sort((a,b) => b.word.length - a.word.length);
            
            // 使用占位符防止 HTML 嵌套污染
            const placeholders = [];
            sortedVocab.forEach((v, i) => {
                const regex = new RegExp(`\\b(${v.word})\\b`, 'gi');
                const p = `__V${i}__`;
                if (regex.test(htmlText)) {
                    htmlText = htmlText.replace(regex, p);
                    placeholders.push({ id: p, data: v });
                }
                els.sidebar.appendChild(createVocabCard(v));
            });

            // 还原占位符为带数据的 span
            placeholders.forEach(p => {
                const span = `<span class="vocab-word" data-tooltip="${encodeURIComponent(JSON.stringify(p.data))}">${p.id.replace(/__V(\d+)__/g, (m, idx) => sortedVocab[idx].word)}</span>`;
                htmlText = htmlText.replace(p.id, span);
            });

            div.innerHTML = `
                <button class="chunk-play-btn">🎧</button>
                <div class="en-text">${htmlText}</div>
                <div class="zh-text">${chunk.translation || ''}</div>
            `;
            if (chunk.audio) div.appendChild(createPlayerUI(chunk.audio));
            els.content.appendChild(div);
        });
    }

    function createVocabCard(v) {
        const isSaved = !!savedVocab[v.word.toLowerCase()];
        const card = document.createElement('div');
        card.className = 'v-card';
        if (v.audio) card.dataset.audio = v.audio;
        card.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:flex-start;"><div><span class="word">${v.word}</span> ${v.audio ? '<span class="v-icon">🔊</span>' : ''}</div><button class="add-btn" data-word="${encodeURIComponent(JSON.stringify(v))}">${isSaved ? '❤️' : '🤍'}</button></div><div class="pos">${v.pos}</div><div style="font-size:0.8rem; opacity:0.5;">${v.phonetic}</div><div class="def">${v.definition}</div>`;
        return card;
    }

    function toggleWord(v) {
        const key = v.word.toLowerCase();
        if(savedVocab[key]) delete savedVocab[key]; else savedVocab[key] = v;
        localStorage.setItem('cet6_vocab', JSON.stringify(savedVocab));
        updateVocabCount();
    }

    function updateVocabCount() { els.vocabCount.textContent = Object.keys(savedVocab).length; }

    function renderVocabList() {
        const values = Object.values(savedVocab);
        els.vocabList.innerHTML = values.length ? '' : '生词本空空如也';
        values.forEach(v => els.vocabList.appendChild(createVocabCard(v)));
    }

    init();
});
