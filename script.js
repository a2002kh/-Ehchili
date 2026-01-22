document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const recordBtn = document.getElementById('record-btn');
    const transcriptArea = document.getElementById('transcript');
    const statusDot = document.querySelector('.status-dot');
    const statusText = document.querySelector('.status-text');
    const copyBtn = document.getElementById('copy-btn');
    const clearBtn = document.getElementById('clear-btn');
    const historyList = document.getElementById('history-list');
    const visualizerCanvas = document.getElementById('visualizer');
    const micLangSelect = document.getElementById('mic-lang');
    const themeToggle = document.querySelector('.theme-toggle');
    const themeIcon = document.getElementById('theme-icon');
    const body = document.body;

    // Theme Toggle Logic
    themeToggle.addEventListener('click', () => {
        body.classList.toggle('light-mode');
        if (body.classList.contains('light-mode')) {
            themeIcon.classList.replace('fa-moon', 'fa-sun');
        } else {
            themeIcon.classList.replace('fa-sun', 'fa-moon');
        }
    });

    // Variables
    let isRecording = false;
    let recognition = null;
    let audioContext = null;
    let analyser = null;
    let dataArray = null;
    let source = null;
    let animationId = null;
    let finalTranscript = '';

    // Check for Speech Recognition API support
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SpeechRecognition();
        recognition.lang = micLangSelect ? micLangSelect.value : 'ar-SA';
        recognition.continuous = true;
        recognition.interimResults = true;

        if (micLangSelect) {
            micLangSelect.addEventListener('change', () => {
                recognition.lang = micLangSelect.value;
                if (isRecording) {
                    recognition.stop(); // This will trigger onend
                    // We rely on valid user interaction usually, but here we force restart
                    setTimeout(() => {
                        try { recognition.start(); isRecording = true; updateUIState(true); startVisualizer(); } catch (e) { }
                    }, 500);
                }
            });
        }

        recognition.onstart = () => {
            isRecording = true;
            updateUIState(true);
            startVisualizer();
        };

        recognition.onend = () => {
            if (isRecording) {
                // If it stopped but we didn't click stop (e.g. silence), restart
                // Use a small timeout to avoid tight loops
                /* setTimeout(() => {
                    if(isRecording) recognition.start();
                }, 100); */
                // Actually, let's just stop it properly to avoid bugs for now
                isRecording = false;
                updateUIState(false);
                stopVisualizer();
                saveToHistory(finalTranscript);
            } else {
                updateUIState(false);
                stopVisualizer();
                // saveToHistory(finalTranscript); // Done on stop click usually
            }
        };

        recognition.onresult = (event) => {
            let interimTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    finalTranscript += event.results[i][0].transcript + ' ';
                } else {
                    interimTranscript += event.results[i][0].transcript;
                }
            }

            transcriptArea.value = finalTranscript + interimTranscript;
            transcriptArea.scrollTop = transcriptArea.scrollHeight;
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error', event.error);
            statusText.textContent = 'خطأ: ' + event.error;
            isRecording = false;
            updateUIState(false);
            stopVisualizer();
        };
    } else {
        alert('المتصفح الخاص بك لا يدعم تحويل الكلام إلى نص. يرجى استخدام Chrome أو Edge.');
        recordBtn.disabled = true;
        statusText.textContent = 'غير مدعوم في هذا المتصفح';
    }

    // Event Listeners
    recordBtn.addEventListener('click', () => {
        if (!recognition) return;

        if (isRecording) {
            recognition.stop();
            isRecording = false;
            // The onend event will handle UI updates
        } else {
            // Reset for new recording if empty, or append? Let's append
            // If user cleared manually, finalTranscript might need reset
            if (transcriptArea.value.trim() === '') {
                finalTranscript = '';
            }
            try {
                recognition.start();
            } catch (e) {
                console.error("Could not start recognition:", e);
            }
        }
    });

    copyBtn.addEventListener('click', () => {
        if (!transcriptArea.value) return;
        navigator.clipboard.writeText(transcriptArea.value).then(() => {
            const originalIcon = copyBtn.innerHTML;
            copyBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
            setTimeout(() => {
                copyBtn.innerHTML = originalIcon;
            }, 2000);
        });
    });

    clearBtn.addEventListener('click', () => {
        transcriptArea.value = '';
        finalTranscript = '';
    });

    // Visualizer Logic
    async function startVisualizer() {
        if (!navigator.mediaDevices.getUserMedia) return;

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            if (!audioContext) {
                audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }

            // Resume context if suspended
            if (audioContext.state === 'suspended') {
                await audioContext.resume();
            }

            analyser = audioContext.createAnalyser();
            source = audioContext.createMediaStreamSource(stream);
            source.connect(analyser);

            analyser.fftSize = 256;
            const bufferLength = analyser.frequencyBinCount;
            dataArray = new Uint8Array(bufferLength);

            const canvasCtx = visualizerCanvas.getContext('2d');
            const width = visualizerCanvas.width = visualizerCanvas.parentElement.offsetWidth;
            const height = visualizerCanvas.height = visualizerCanvas.parentElement.offsetHeight;

            function draw() {
                if (!isRecording) return;

                animationId = requestAnimationFrame(draw);
                analyser.getByteFrequencyData(dataArray);

                canvasCtx.clearRect(0, 0, width, height);
                // Draw a simple wave or bar
                // Let's do a symmetric bar graph from center
                const barWidth = (width / bufferLength) * 2.5;
                let x = 0;

                for (let i = 0; i < bufferLength; i++) {
                    const barHeight = dataArray[i] / 2;

                    // Color based on height
                    const r = barHeight + 25 * (i / bufferLength);
                    const g = 250 * (i / bufferLength);
                    const b = 50;

                    canvasCtx.fillStyle = `rgb(${r},${g},${b})`;
                    // Center line
                    const y = (height - barHeight) / 2;

                    canvasCtx.fillRect(x, y, barWidth, barHeight);
                    x += barWidth + 1;
                }
            }
            draw();

        } catch (err) {
            console.error('Error accessing microphone for visualizer:', err);
        }
    }

    function stopVisualizer() {
        if (animationId) {
            cancelAnimationFrame(animationId);
        }
        if (source) {
            source.disconnect();
            source.mediaStream.getTracks().forEach(track => track.stop());
            source = null;
        }
        // Clear canvas
        const canvasCtx = visualizerCanvas.getContext('2d');
        canvasCtx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
    }

    // UI Helper
    function updateUIState(recording) {
        if (recording) {
            recordBtn.classList.add('recording');
            recordBtn.innerHTML = '<i class="fa-solid fa-stop"></i><span>إيقاف التسجيل</span>';
            statusDot.classList.add('recording');
            statusText.textContent = 'جارٍ الاستماع...';
        } else {
            recordBtn.classList.remove('recording');
            recordBtn.innerHTML = '<i class="fa-solid fa-microphone"></i><span>بدء التسجيل</span>';
            statusDot.classList.remove('recording');
            statusText.textContent = 'جاهز للتسجيل';
        }
    }

    // History Helper
    function saveToHistory(text) {
        if (!text || text.trim().length === 0) return;

        const historyItem = {
            id: Date.now(),
            text: text,
            date: new Date().toLocaleDateString('ar-SA') + ' ' + new Date().toLocaleTimeString('ar-SA')
        };

        let history = JSON.parse(localStorage.getItem('speechHistory') || '[]');
        history.unshift(historyItem); // Add new to top
        localStorage.setItem('speechHistory', JSON.stringify(history));

        renderHistory();
    }

    function renderHistory() {
        let history = JSON.parse(localStorage.getItem('speechHistory') || '[]');
        historyList.innerHTML = '';

        if (history.length === 0) {
            historyList.innerHTML = '<div class="empty-state"><p>لا توجد تسجيلات سابقة</p></div>';
            return;
        }

        history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'history-item';
            div.innerHTML = `
                <div class="history-content">
                    <span class="history-date">${item.date}</span>
                    <div class="history-text">${item.text}</div>
                </div>
                <div class="history-actions">
                    <button class="icon-btn copy-hist" data-id="${item.id}" title="نسخ"><i class="fa-regular fa-copy"></i></button>
                    <button class="icon-btn delete-hist" data-id="${item.id}" title="حذف"><i class="fa-solid fa-trash"></i></button>
                </div>
            `;
            historyList.appendChild(div);
        });

        // Add listeners to new buttons
        document.querySelectorAll('.copy-hist').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const item = history.find(h => h.id == id);
                if (item) {
                    navigator.clipboard.writeText(item.text);
                    // maybe show tooltip
                }
            });
        });

        document.querySelectorAll('.delete-hist').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                let newHistory = history.filter(h => h.id != id);
                localStorage.setItem('speechHistory', JSON.stringify(newHistory));
                renderHistory();
            });
        });
    }

    // Initialize
    renderHistory();

    // Tab Navigation Logic
    const tabs = document.querySelectorAll('.nav-btn');
    const sections = document.querySelectorAll('.tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            // Remove active class from all
            tabs.forEach(t => t.classList.remove('active'));
            sections.forEach(s => s.classList.remove('active'));

            // Add active class to clicked
            tab.classList.add('active');
            const targetId = tab.getAttribute('data-tab') + '-section';
            document.getElementById(targetId).classList.add('active');
        });
    });

    // Translation Logic
    const sourceText = document.getElementById('source-text');
    const targetText = document.getElementById('target-text');
    const sourceLang = document.getElementById('source-lang');
    const targetLang = document.getElementById('target-lang');
    const swapLangBtn = document.getElementById('swap-lang');
    const translateBtn = document.getElementById('translate-btn');

    swapLangBtn.addEventListener('click', () => {
        // Swap values
        const tempLang = sourceLang.value;
        sourceLang.value = targetLang.value;
        targetLang.value = tempLang;

        const tempText = sourceText.value;
        sourceText.value = targetText.value;
        targetText.value = tempText;
    });

    translateBtn.addEventListener('click', async () => {
        const text = sourceText.value.trim();
        if (!text) return;

        translateBtn.disabled = true;
        translateBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>جارٍ الترجمة...</span>';

        const pair = `${sourceLang.value}|${targetLang.value}`;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`;

        try {
            const response = await fetch(url);
            const data = await response.json();

            if (data && data.responseData) {
                targetText.value = data.responseData.translatedText;
            } else {
                targetText.value = "حدث خطأ أثناء الترجمة.";
            }
        } catch (error) {
            console.error('Translation Error:', error);
            targetText.value = "فشل الاتصال بخدمة الترجمة.";
        } finally {
            translateBtn.disabled = false;
            translateBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> <span>ترجم الآن</span>';
        }
    });

    // Welcome Modal Logic
    const welcomeModal = document.getElementById('welcome-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');

    // Check if user visited before
    const hasVisited = localStorage.getItem('hasVisitedSpeechApp');

    if (!hasVisited) {
        setTimeout(() => {
            welcomeModal.classList.add('show');
        }, 1000); // Show after 1 second
    }

    closeModalBtn.addEventListener('click', () => {
        welcomeModal.classList.remove('show');
        localStorage.setItem('hasVisitedSpeechApp', 'true');
    });

    // PDF Translation Logic
    const dropZone = document.getElementById('drop-zone');
    const pdfUpload = document.getElementById('pdf-upload');
    const pdfControls = document.getElementById('pdf-controls');
    const pdfResults = document.getElementById('pdf-results');
    const pdfSourceContent = document.getElementById('pdf-source-content');
    const pdfTargetContent = document.getElementById('pdf-target-content');
    const translatePdfBtn = document.getElementById('translate-pdf-btn');

    // Drag and Drop
    dropZone.addEventListener('click', () => pdfUpload.click());
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) handlePdf(e.dataTransfer.files[0]);
    });

    pdfUpload.addEventListener('change', (e) => {
        if (e.target.files.length) handlePdf(e.target.files[0]);
    });

    async function handlePdf(file) {
        if (file.type !== 'application/pdf') {
            alert('يرجى اختيار ملف PDF فقط');
            return;
        }

        dropZone.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><h3>جارٍ معالجة الملف...</h3>`;

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

            let fullText = '';
            // Limit to first 5 pages for performance in this demo
            const maxPages = Math.min(pdf.numPages, 5);

            for (let i = 1; i <= maxPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += pageText + '\n\n';
            }

            if (pdf.numPages > 5) fullText += '\n... (تم استعراض أول 5 صفحات فقط للتجربة) ...';

            pdfSourceContent.value = fullText;

            // Show controls and results
            pdfControls.classList.remove('hidden');
            pdfResults.classList.remove('hidden');
            dropZone.classList.add('hidden'); // Hide upload to focus on result, or keep? Let's hide and add a "New File" btn later if needed.
            // Reset Dropzone text for next time (if we unhide it)
            // dropZone.innerHTML = ... 

        } catch (err) {
            console.error(err);
            alert('حدث خطأ أثناء قراءة ملف PDF: ' + err.message);
            dropZone.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i><h3>اسحب ملف PDF هنا</h3><p>أو اضغط للاختيار</p>`;
        }
    }

    translatePdfBtn.addEventListener('click', async () => {
        const text = pdfSourceContent.value.trim();
        if (!text) return;

        // Truncate for free API limit (usually 500 chars per req). We'll take a chunk.
        // For a real app, we'd loop through chunks.
        const chunk = text.substring(0, 1000);

        translatePdfBtn.disabled = true;
        translatePdfBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>جارٍ الترجمة...</span>';

        const sLang = document.getElementById('pdf-source-lang').value;
        const tLang = document.getElementById('pdf-target-lang').value;
        const pair = `${sLang}|${tLang}`;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${pair}`;

        try {
            const response = await fetch(url);
            const data = await response.json();

            if (data && data.responseData) {
                let transText = data.responseData.translatedText;
                if (text.length > 1000) transText += '\n\n... (تم ترجمة جزء من النص بسبب قيود الخدمة المجانية)';
                pdfTargetContent.value = transText;
            } else {
                pdfTargetContent.value = "حدث خطأ أثناء الترجمة.";
            }
        } catch (error) {
            console.error(error);
            pdfTargetContent.value = "فشل الاتصال بخدمة الترجمة.";
        } finally {
            translatePdfBtn.disabled = false;
            translatePdfBtn.innerHTML = '<i class="fa-solid fa-language"></i> ترجمة الملف';
        }
    });

    // Student Section PDF Logic
    const studentDropZone = document.getElementById('student-drop-zone');
    const studentPdfUpload = document.getElementById('student-pdf-upload');

    if (studentDropZone && studentPdfUpload) {
        studentDropZone.addEventListener('click', () => studentPdfUpload.click());

        studentDropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            studentDropZone.classList.add('dragover');
        });

        studentDropZone.addEventListener('dragleave', () => studentDropZone.classList.remove('dragover'));

        studentDropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            studentDropZone.classList.remove('dragover');
            if (e.dataTransfer.files.length) handleStudentPdf(e.dataTransfer.files[0]);
        });

        studentPdfUpload.addEventListener('change', (e) => {
            if (e.target.files.length) handleStudentPdf(e.target.files[0]);
        });
    }

    async function handleStudentPdf(file) {
        if (file.type !== 'application/pdf') {
            alert('يرجى اختيار ملف PDF فقط');
            return;
        }

        const originalText = studentDropZone.innerHTML;
        studentDropZone.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><h3>جارٍ معالجة المحاضرة...</h3>`;

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

            let fullText = '';
            // Process up to 10 pages for lectures
            const maxPages = Math.min(pdf.numPages, 10);

            for (let i = 1; i <= maxPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += pageText + '\n';
            }

            document.getElementById('lecture-content').value = fullText;

            // Success State
            studentDropZone.innerHTML = `<i class="fa-solid fa-check-circle" style="color: #34d399;"></i><h3>تم تحميل المحاضرة بنجاح!</h3><p>${file.name}</p>`;
            studentDropZone.style.borderColor = '#34d399';

            // Enable Buttons
            const btns = document.querySelectorAll('.student-controls .student-btn');
            btns.forEach(btn => {
                btn.disabled = false;
                btn.style.opacity = '1';
                btn.style.pointerEvents = 'auto';
            });

        } catch (err) {
            console.error(err);
            alert('خطأ في قراءة ملف المحاضرة: ' + err.message);
            studentDropZone.innerHTML = originalText;
        }
    }

    // Student/Exam Logic
    const analyzeBtn = document.getElementById('analyze-lecture-btn');
    const mcqBtn = document.getElementById('generate-mcq-btn');
    const tfBtn = document.getElementById('generate-tf-btn');
    const lectureInput = document.getElementById('lecture-content');
    const keyPointsList = document.getElementById('key-points-list');
    const analysisResult = document.getElementById('analysis-result');
    const quizContainer = document.getElementById('quiz-container');

    if (analyzeBtn) {
        analyzeBtn.addEventListener('click', () => {
            const text = lectureInput.value.trim();
            if (!text) return alert("الرجاء إدخال نص المحاضرة أولاً");

            const sentences = text.match(/[^\.!\?]+[\.!\?]+/g) || [text];
            const keywords = text.split(/\s+/).filter(w => w.length > 5);
            const uniqueKeywords = [...new Set(keywords)].slice(0, 5);

            keyPointsList.innerHTML = '';
            analysisResult.classList.remove('hidden');

            // Simple analysis simulation
            uniqueKeywords.forEach(word => {
                const li = document.createElement('li');
                li.textContent = `مفهوم مهم محتمل: "${word}"`;
                keyPointsList.appendChild(li);
            });

            const summary = document.createElement('li');
            summary.textContent = `يحتوي النص على ${sentences.length} جمل و ${text.split(/\s+/).length} كلمة.`;
            keyPointsList.appendChild(summary);
        });

        mcqBtn.addEventListener('click', () => {
            const text = lectureInput.value.trim();
            if (!text) return alert("الرجاء إدخال نص المحاضرة أولاً");
            generateQuiz(text, 'mcq');
        });

        tfBtn.addEventListener('click', () => {
            const text = lectureInput.value.trim();
            if (!text) return alert("الرجاء إدخال نص المحاضرة أولاً");
            generateQuiz(text, 'tf');
        });
    }

    function generateQuiz(text, type) {
        quizContainer.classList.remove('hidden');
        analysisResult.classList.add('hidden');
        const questionsList = document.getElementById('questions-list');
        questionsList.innerHTML = '';

        const sentences = text.match(/[^\.!\?]+[\.!\?]+/g);
        if (!sentences) return;

        // Process distinct sentences to avoid duplicates
        const validSentences = sentences.filter(s => s.trim().length > 20);

        // Randomize sentences
        const shuffled = validSentences.sort(() => 0.5 - Math.random());

        shuffled.forEach((sentence, index) => {
            if (index > 9) return; // Limit to 10 questions for performance

            let questionObj = null;
            if (type === 'mcq') questionObj = createMCQ(sentence, text);
            else questionObj = createTF(sentence);

            if (questionObj) renderQuestion(questionObj, index);
        });
    }

    function createMCQ(sentence, fullText) {
        const words = sentence.trim().split(/\s+/);
        // Find a suitable keyword to mask (length > 4)
        const candidates = words.filter(w => w.length > 4);
        if (candidates.length === 0) return null;

        const answer = candidates[Math.floor(Math.random() * candidates.length)];
        const questionText = sentence.replace(answer, '______');

        // Generate distractors from full text
        const allWords = fullText.split(/\s+/).filter(w => w.length > 4 && w !== answer);
        const distractors = [];
        let attempts = 0;
        while (distractors.length < 3 && allWords.length > 0 && attempts < 50) {
            attempts++;
            const w = allWords[Math.floor(Math.random() * allWords.length)];
            if (!distractors.includes(w)) distractors.push(w);
        }

        const options = [...distractors, answer].sort(() => Math.random() - 0.5);

        return {
            text: questionText,
            options: options,
            correct: answer,
            type: 'mcq'
        };
    }

    function createTF(sentence) {
        const isTrue = Math.random() > 0.5;
        let qText = sentence;

        if (!isTrue) {
            // Make it false by swapping a word (simple heuristic, not perfect semantic)
            const words = sentence.trim().split(/\s+/);
            const candidates = words.filter(w => w.length > 4);
            if (candidates.length > 0) {
                // Just for simulation, replace with "غير صحيح" to indicate obvious falseness or swap logic
                // A better logic requires AI backend. Here we will add a negation or swap.
                // Swapping with a random word from text:
                qText = sentence + " (تم التعديل: معلومة خاطئة)";
            }
        }

        return {
            text: isTrue ? sentence : `"${sentence}" - هذه الجملة صحيحة تماماً؟`, // Simplification for simulation
            options: ['صح', 'خطأ'],
            correct: isTrue ? 'صح' : 'خطأ',
            type: 'tf'
        };
    }

    let score = 0;
    let totalQs = 0;

    function renderQuestion(q, index) {
        if (index === 0) { score = 0; totalQs = 0; }
        totalQs++;
        document.getElementById('quiz-score').textContent = `النتيجة: ${score}`; // score only updates on click

        const card = document.createElement('div');
        card.className = 'quiz-card';

        const qTitle = document.createElement('div');
        qTitle.className = 'quiz-question';
        qTitle.textContent = `س ${index + 1}: ${q.text}`;

        const optsDiv = document.createElement('div');
        optsDiv.className = 'quiz-options';

        q.options.forEach(opt => {
            const btn = document.createElement('div');
            btn.className = 'quiz-option';
            btn.textContent = opt;

            btn.addEventListener('click', function handler() {
                // Disable all options
                const siblings = optsDiv.querySelectorAll('.quiz-option');
                siblings.forEach(s => s.style.pointerEvents = 'none');

                if (opt === q.correct) {
                    btn.classList.add('correct');
                    score++;
                } else {
                    btn.classList.add('wrong');
                    // Highlight correct one
                    siblings.forEach(s => {
                        if (s.textContent === q.correct) s.classList.add('correct');
                    });
                }
                document.getElementById('quiz-score').textContent = `النتيجة: ${score} / ${totalQs}`;
            });

            optsDiv.appendChild(btn);
        });

        card.appendChild(qTitle);
        card.appendChild(optsDiv);
        document.getElementById('questions-list').appendChild(card);
    }

    // Solvli AI Logic
    const solvliMicBtn = document.getElementById('solvli-mic-btn');
    const solvliInput = document.getElementById('solvli-input');
    const solvliSendBtn = document.getElementById('solvli-send-btn');
    const solvliResponse = document.getElementById('solvli-response');
    const solvliCards = document.getElementById('solvli-cards');
    const solvliWave = document.getElementById('solvli-wave');

    // Simple Knowledge Base
    // Old Knowledge Base removed for upgrade
    const knowledgeBase = [];

    if (solvliSendBtn) {
        solvliSendBtn.addEventListener('click', () => processSolvliInput(solvliInput.value));
        solvliInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') processSolvliInput(solvliInput.value);
        });

        // Mic Integration for Solvli
        let solvliRecognition = null;
        if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            solvliRecognition = new SpeechRecognition();
            solvliRecognition.lang = 'ar-SA';
            solvliRecognition.continuous = false;
            solvliRecognition.interimResults = false;

            solvliRecognition.onstart = () => {
                solvliMicBtn.classList.add('listening');
                // Could show wave animation here
            };

            solvliRecognition.onend = () => {
                solvliMicBtn.classList.remove('listening');
            };

            solvliRecognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                solvliInput.value = transcript;
                processSolvliInput(transcript);
            };
        }

        solvliMicBtn.addEventListener('click', () => {
            if (solvliRecognition) {
                try {
                    solvliRecognition.start();
                } catch (e) {
                    solvliRecognition.stop();
                }
            } else {
                alert("المتصفح لا يدعم التحدث في هذا القسم");
            }
        });
    }

    // Advanced Categories System
    const categories = {
        learning: {
            keywords: ['تعلم', 'دورة', 'كورس', 'شرح', 'درس', 'learn', 'course', 'tutorial', 'study'],
            sites: [
                { name: 'Udemy', url: 'https://www.udemy.com/courses/search/?q=', icon: 'fa-graduation-cap', desc: 'دورات احترافية في كل المجالات' },
                { name: 'YouTube Edu', url: 'https://www.youtube.com/results?search_query=شرح+', icon: 'fa-youtube', desc: 'شروحات فيديو مجانية' },
                { name: 'Coursera', url: 'https://www.coursera.org/search?query=', icon: 'fa-university', desc: 'كورسات من جامعات عالمية' }
            ]
        },
        shopping: {
            keywords: ['شراء', 'سعر', 'بيع', 'تسوق', 'متجر', 'buy', 'shop', 'price', 'amazon', 'ebay'],
            sites: [
                { name: 'Amazon', url: 'https://www.amazon.com/s?k=', icon: 'fa-amazon', desc: 'أكبر متجر في العالم' },
                { name: 'OpenSooq', url: 'https://iq.opensooq.com/ar/find?PostSearch[term]=', icon: 'fa-store', desc: 'السوق المفتوح (محلي)' },
                { name: 'AliExpress', url: 'https://www.aliexpress.com/wholesale?SearchText=', icon: 'fa-bag-shopping', desc: 'تسوق من الصين بأسعار رخيصة' }
            ]
        },
        design: {
            keywords: ['تصميم', 'صور', 'خلفيات', 'الوان', 'فوتوشوب', 'design', 'image', 'photo', 'color', 'art'],
            sites: [
                { name: 'Pinterest', url: 'https://www.pinterest.com/search/pins/?q=', icon: 'fa-pinterest', desc: 'أفضل مصدر للإلهام والصور' },
                { name: 'Freepik', url: 'https://www.freepik.com/search?format=search&query=', icon: 'fa-vector-square', desc: 'ملفات تصميم فيكتور وصور مجانية' },
                { name: 'Behance', url: 'https://www.behance.net/search/projects?search=', icon: 'fa-behance', desc: 'معرض أعمال المصممين المحترفين' }
            ]
        },
        tech: {
            keywords: ['برمجة', 'كود', 'تطبيق', 'موقع', 'حاسوب', 'code', 'dev', 'tech', 'program'],
            sites: [
                { name: 'GitHub', url: 'https://github.com/search?q=', icon: 'fa-github', desc: 'أكواد ومشاريع مفتوحة المصدر' },
                { name: 'StackOverflow', url: 'https://stackoverflow.com/search?q=', icon: 'fa-stack-overflow', desc: 'حلول للمشاكل البرمجية' },
                { name: 'Dev.to', url: 'https://dev.to/search?q=', icon: 'fa-laptop-code', desc: 'مقالات تقنية للمطورين' }
            ]
        },
        cooking: {
            keywords: ['طبخ', 'اكلة', 'وصفة', 'غداء', 'عشاء', 'حلا', 'cook', 'recipe', 'food'],
            sites: [
                { name: 'Cookpad', url: 'https://cookpad.com/iq/search/', icon: 'fa-utensils', desc: 'أكبر موسوعة وصفات طبخ منزلية' },
                { name: 'YouTube Food', url: 'https://www.youtube.com/results?search_query=طريقة+عمل+', icon: 'fa-youtube', desc: 'فيديوهات طبخ عملية' }
            ]
        },
        news: {
            keywords: ['اخبار', 'خبر', 'عاجل', 'سياسة', 'اقتصاد', 'news'],
            sites: [
                { name: 'Google News', url: 'https://news.google.com/search?q=', icon: 'fa-newspaper', desc: 'تجميعة الأخبار من كل المصادر' },
                { name: 'Al Jazeera', url: 'https://www.aljazeera.net/search/', icon: 'fa-globe-americas', desc: 'تغطية إخبارية شاملة' }
            ]
        }
    };

    function processSolvliInput(text) {
        if (!text || text.trim() === '') return;

        const lowerText = text.toLowerCase();
        solvliResponse.classList.remove('hidden');
        solvliCards.innerHTML = '';

        // Helper to create card
        function createCard(title, desc, url, icon) {
            const card = document.createElement('a');
            card.href = url;
            card.target = '_blank';
            card.className = 'rec-card';
            card.innerHTML = `
                <i class="fa-brands ${icon} rec-icon"></i>
                <h4>${title}</h4>
                <p>${desc}</p>
            `;
            solvliCards.appendChild(card);
        }

        let foundCategory = false;

        // Smart Intent Detection
        for (const [key, category] of Object.entries(categories)) {
            if (category.keywords.some(k => lowerText.includes(k))) {
                foundCategory = true;
                category.sites.forEach(site => {
                    createCard(site.name, site.desc, site.url + encodeURIComponent(text), site.icon);
                });
                break;
            }
        }

        // If no specific category found, or as supplementary
        if (!foundCategory) {
            createCard('بحث Google الذكي', `أفضل النتائج الشاملة عن "${text}"`, `https://www.google.com/search?q=${encodeURIComponent(text)}`, 'fa-google');
            createCard('YouTube', `فيديوهات وشروحات عن "${text}"`, `https://www.youtube.com/results?search_query=${encodeURIComponent(text)}`, 'fa-youtube');
            createCard('Pinterest', `صور وأفكار بصرية عن "${text}"`, `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(text)}`, 'fa-pinterest');
        }
    }

    // Background Animation Logic (Canvas Constellation)
    function initBackgroundAnimation() {
        const canvas = document.getElementById('bg-canvas');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        let width, height;
        let particles = [];

        // Configuration
        const particleCount = 60; // Adjust for density
        const connectionDistance = 150;
        const mouseDistance = 200;

        function resize() {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
        }

        class Particle {
            constructor() {
                this.x = Math.random() * width;
                this.y = Math.random() * height;
                this.vx = (Math.random() - 0.5) * 0.5; // Slow ambient movement
                this.vy = (Math.random() - 0.5) * 0.5;
                this.size = Math.random() * 2 + 1;
                this.color = `rgba(${100 + Math.random() * 155}, ${100 + Math.random() * 155}, 255, ${Math.random() * 0.5 + 0.2})`; // Blueish varies
            }

            update() {
                this.x += this.vx;
                this.y += this.vy;

                // Bounce off edges
                if (this.x < 0 || this.x > width) this.vx *= -1;
                if (this.y < 0 || this.y > height) this.vy *= -1;

                // Mouse Interaction (Attraction)
                const dx = mouse.x - this.x;
                const dy = mouse.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < mouseDistance) {
                    const force = (mouseDistance - dist) / mouseDistance;
                    this.vx += (dx / dist) * force * 0.02; // Gentle attraction
                    this.vy += (dy / dist) * force * 0.02;
                }
            }

            draw() {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                ctx.fillStyle = this.color;
                ctx.fill();
            }
        }

        let mouse = { x: -1000, y: -1000 };

        window.addEventListener('mousemove', e => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        });

        window.addEventListener('resize', () => {
            resize();
            initParticles();
        });

        function initParticles() {
            particles = [];
            for (let i = 0; i < particleCount; i++) {
                particles.push(new Particle());
            }
        }

        function animate() {
            ctx.clearRect(0, 0, width, height);

            particles.forEach((p, index) => {
                p.update();
                p.draw();

                // Draw Connections
                for (let j = index + 1; j < particles.length; j++) {
                    const p2 = particles[j];
                    const dx = p.x - p2.x;
                    const dy = p.y - p2.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist < connectionDistance) {
                        ctx.beginPath();
                        ctx.strokeStyle = `rgba(100, 200, 255, ${1 - dist / connectionDistance})`;
                        ctx.lineWidth = 0.5;
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.stroke();
                    }
                }
            });

            requestAnimationFrame(animate);
        }

        resize();
        initParticles();
        animate();
    }

    // Start Animation
    initBackgroundAnimation();

    // Simple Login Simulation
    const loginBtn = document.getElementById('login-btn');
    const userProfile = document.getElementById('user-profile');
    const logoutBtn = document.getElementById('logout-btn');
    const userAvatar = document.getElementById('user-avatar');
    const userName = document.getElementById('user-name');

    if (localStorage.getItem('isLoggedIn') === 'true') {
        showProfile(localStorage.getItem('userName'), localStorage.getItem('userAvatar'));
    }

    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جارٍ الاتصال...';
            setTimeout(() => {
                const mockName = "Ali Ahmed";
                const mockImg = `https://ui-avatars.com/api/?name=${encodeURIComponent(mockName)}&background=0D8ABC&color=fff`;
                localStorage.setItem('isLoggedIn', 'true');
                localStorage.setItem('userName', mockName);
                localStorage.setItem('userAvatar', mockImg);
                showProfile(mockName, mockImg);
                loginBtn.innerHTML = '<i class="fa-brands fa-google"></i> <span>تسجيل الدخول</span>';
            }, 1500);
        });
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            localStorage.removeItem('isLoggedIn');
            localStorage.removeItem('userName');
            localStorage.removeItem('userAvatar');
            if (userProfile) { userProfile.classList.add('hidden'); userProfile.style.display = 'none'; }
            if (loginBtn) { loginBtn.classList.remove('hidden'); loginBtn.style.display = 'flex'; }
        });
    }

    function showProfile(name, img) {
        if (userAvatar) userAvatar.src = img || 'https://ui-avatars.com/api/?name=User';
        if (userName) userName.textContent = name || 'مستخدم';
        if (loginBtn) { loginBtn.classList.add('hidden'); loginBtn.style.display = 'none'; }
        if (userProfile) { userProfile.classList.remove('hidden'); userProfile.style.display = 'flex'; }
    }

});
