let player;
let transcript = [];
let isPlayerReady = false;
let lyricInterval;
let currentLineIndex = -1;
let typewriterTimeout;
let syncOffset = 0.1;
let currentBPM = 120;
let typewriterSpeed = 40; 
let verseStyles = {};
let isSearching = false;

function onYouTubeIframeAPIReady() {
    player = new YT.Player('player', {
        height: '0',
        width: '0',
        events: {
            'onReady': onPlayerReady,
            'onStateChange': (event) => {
                if (event.data === YT.PlayerState.PLAYING) {
                    isPlayerReady = true;
                }
            }
        }
    });
}

function onPlayerReady(event) {
    isPlayerReady = true;
}

async function searchSong() {
    if (isSearching) return;
    
    const songInput = document.getElementById('songInput');
    const resultsList = document.getElementById('resultsList');
    const searchBtn = document.getElementById('searchBtn');
    
    if (!songInput.value) return;

    isSearching = true;
    searchBtn.disabled = true;
    
    resultsList.innerHTML = "<div style='color: white;' class='result-item'>Searching...</div>";
    resultsList.style.display = "block";
    
    try {
        const response = await fetch('/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ song_name: songInput.value })
        });
        
        const data = await response.json();
        
        if (data.error) {
            resultsList.innerHTML = `<div class='result-item'>Error: ${data.error}</div>`;
            return;
        }

        resultsList.innerHTML = "";
        data.results.forEach(video => {
            const div = document.createElement('div');
            div.className = 'result-item';

            const badge = video.has_lyrics 
            ? '<span class="lyrics-badge">Synced Lyrics</span>' 
            : '<span class="no-lyrics-badge">No Sync</span>';
            
            div.innerHTML = `
                <img src="${video.thumbnail}">
                <div class="result-info">
                    <div class="result-title">${badge} ${video.title}</div>
                    <div class="result-uploader">${video.uploader}</div>
                </div>
            `;
            div.onclick = () => selectVideo(video);
            resultsList.appendChild(div);
        });
        
    } catch (error) {
        resultsList.innerHTML = "<div class='result-item'>Connection error</div>";
    } finally {
        isSearching = false;
        searchBtn.disabled = false;
    }
}

async function selectVideo(video) {
    const resultsList = document.getElementById('resultsList');
    const upperDisplay = document.getElementById('lyrics-upper');
    const lowerDisplay = document.getElementById('lyrics-lower');
    
    resultsList.style.display = "none";
    currentLineIndex = -1;
    verseStyles = {}; 
    if (typewriterTimeout) clearTimeout(typewriterTimeout);

    upperDisplay.innerText = "Loading lyrics and analyzing BPM...";
    upperDisplay.classList.add('loading-text'); 
    upperDisplay.style.opacity = "0.7"; 
    lowerDisplay.innerText = "";

    try {
        const response = await fetch('/load_video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                video_id: video.id,
                video_title: video.title,
                video_uploader: video.uploader,
                video_duration: video.duration
            })
        });

        const data = await response.json();
        
        if (data.error) {
            upperDisplay.innerText = "Error: " + data.error;
            upperDisplay.classList.remove('loading-text');
            return;
        }

        transcript = data.transcript;
        currentBPM = data.bpm || 120;

        const bgVideo = document.getElementById('bgVideo');
        if (bgVideo) {
            const speed = Math.min(Math.max(currentBPM / 120, 0.5), 2.0);
            bgVideo.playbackRate = speed;
        }
        
        upperDisplay.innerText = "";
        upperDisplay.classList.remove('loading-text');
        upperDisplay.style.opacity = "1";

        player.loadVideoById(data.video_id);
        player.playVideo();
        
        if (lyricInterval) clearInterval(lyricInterval);
        lyricInterval = setInterval(updateLyrics, 100);
        
    } catch (error) {
        upperDisplay.innerText = "Connection error. Please try again.";
        upperDisplay.classList.remove('loading-text');
    }
}

function splitVerse(text) {
    const mid = Math.floor(text.length / 2);
    let splitIdx = text.indexOf(',', mid - 5);
    if (splitIdx === -1 || splitIdx > mid + 15) {
        splitIdx = text.indexOf(' ', mid - 5);
    }
    if (splitIdx === -1) splitIdx = mid;
    
    return [
        text.substring(0, splitIdx + 1).trim(),
        text.substring(splitIdx + 1).trim()
    ];
}

function formatPunctuation(text) {
    return text.replace(/([.?!])\s+/g, '$1<br>');
}

const keywordColors = {
    'red': 'red', 'blue': 'blue', 'green': 'green', 'yellow': 'yellow', 'orange': 'orange', 
    'purple': 'purple', 'pink': 'pink', 'white': 'white', 'cyan': 'cyan', 'magenta': 'magenta', 
    'lime': 'lime', 'gold': 'gold', 'silver': 'silver', 'brown': 'brown', 'maroon': 'maroon', 
    'navy': 'navy', 'olive': 'olive', 'teal': 'teal',
    'dead':'red','blood': 'red', 'pain': 'red', 'death': 'red', 'kill': 'red', 'fire': 'orange', 
    'love': 'red', 'cold': 'cyan', 'ice': 'cyan', 'sky': 'blue', 
    'grass': 'green', 'money': 'gold', 'night': '#444'
};

const keywordRegexes = Object.keys(keywordColors).map(keyword => ({
    keyword,
    regex: new RegExp(`\\b${keyword}\\b`, 'i')
}));

function getRichTokens(text, baseSize) {
    const tokens = [];
    const lines = text.split('<br>');
    
    lines.forEach((line, lineIdx) => {
        if (lineIdx > 0) tokens.push({ type: 'br' });
        
        const lineSize = baseSize * Math.pow(0.75, lineIdx);
        let remaining = line;
        
        while (remaining.length > 0) {
            let earliestMatch = null;
            let matchedKeyword = null;
            
            for (const { keyword, regex } of keywordRegexes) {
                const match = remaining.match(regex);
                if (match && (earliestMatch === null || match.index < earliestMatch.index)) {
                    earliestMatch = match;
                    matchedKeyword = keyword;
                }
            }
            
            if (earliestMatch) {
                const before = remaining.substring(0, earliestMatch.index);
                for (let char of before) {
                    tokens.push({ type: 'char', value: char, color: null, size: lineSize });
                }
                const word = earliestMatch[0];
                const color = keywordColors[matchedKeyword.toLowerCase()];
                for (let char of word) {
                    tokens.push({ type: 'char', value: char, color: color, size: lineSize });
                }
                remaining = remaining.substring(earliestMatch.index + word.length);
            } else {
                for (let char of remaining) {
                    tokens.push({ type: 'char', value: char, color: null, size: lineSize });
                }
                remaining = "";
            }
        }
    });
    return tokens;
}

function updateLyrics() {
    if (!player || typeof player.getPlayerState !== 'function' || player.getPlayerState() !== 1) return;
    
    const currentTime = player.getCurrentTime() - syncOffset;
    const upperDisplay = document.getElementById('lyrics-upper');
    const lowerDisplay = document.getElementById('lyrics-lower');
    
    let index = -1;
    for (let i = 0; i < transcript.length; i++) {
        if (currentTime >= transcript[i].start) {
            index = i;
        } else {
            break;
        }
    }

    const getBaseFontSize = (text) => {
        if (text.length < 15) return 3.5;
        if (text.length < 30) return 2.5;
        if (text.length < 50) return 1.8;
        return 1.4; 
    };

    const calculateOpacity = (idx) => {
        if (idx < 0) return 0;
        const line = transcript[idx];
        const nextLine = transcript[idx + 1];
        const duration = nextLine ? (nextLine.start - line.start) : 5;
        
        const typeDuration = duration * 0.9;
        const typeEnd = line.start + typeDuration;
        
        if (currentTime < typeEnd) return 1;
        
        const fadeDuration = 5; 
        const opacity = Math.max(0, 1 - (currentTime - typeEnd) / fadeDuration);
        return opacity;
    };

    if (index !== -1) {
        if (index !== currentLineIndex) {
            currentLineIndex = index;
            
            if (!verseStyles[index]) {
                verseStyles[index] = Math.random() < 0.5 ? 'split' : 'left';
            }
            
            const style = verseStyles[index];
            const line = transcript[index];
            const nextLine = transcript[index + 1];
            const duration = nextLine ? (nextLine.start - line.start) : 5;
            
            const formattedText = formatPunctuation(line.text);
            
            if (style === 'left') {
                upperDisplay.className = 'align-left';
                lowerDisplay.innerText = "";
                const baseSize = getBaseFontSize(line.text);
                startTypewriter(formattedText, duration, upperDisplay, baseSize);
            } else {
                upperDisplay.className = 'align-center';
                lowerDisplay.className = 'align-center';
                upperDisplay.innerText = "";
                lowerDisplay.innerText = "";
                
                const parts = splitVerse(line.text);
                const formattedPart1 = formatPunctuation(parts[0]);
                const formattedPart2 = parts[1] ? formatPunctuation(parts[1]) : "";
                
                const baseSize = getBaseFontSize(parts[0]);
                
                const p1Duration = parts[1] ? duration * 0.45 : duration;
                startTypewriter(formattedPart1, p1Duration, upperDisplay, baseSize, () => {
                    if (currentLineIndex === index && parts[1]) {
                        const p2Duration = duration * 0.5;
                        startTypewriter(formattedPart2, p2Duration, lowerDisplay, baseSize * 0.75);
                    }
                });
            }
        }
        const opacity = calculateOpacity(index);
        upperDisplay.style.opacity = opacity;
        lowerDisplay.style.opacity = opacity;
    } else {
        upperDisplay.innerText = "";
        lowerDisplay.innerText = "";
    }
}

function startTypewriter(text, duration, element, baseSize, callback) {
    element.innerHTML = ""; 
    if (typewriterTimeout) clearTimeout(typewriterTimeout);
    
    const tokens = getRichTokens(text, baseSize);
    let tokenIndex = 0;
    const targetDurationMs = duration * 0.9 * 1000;
    const visibleChars = tokens.filter(t => t.type === 'char').length;
    const calculatedDelay = targetDurationMs / Math.max(visibleChars, 1);
    const letterDelay = Math.min(calculatedDelay, typewriterSpeed);

    function type() {
        if (tokenIndex < tokens.length) {
            const token = tokens[tokenIndex];
            if (token.type === 'br') {
                element.innerHTML += "<br>";
            } else {
                const colorStyle = token.color ? `color: ${token.color};` : "";
                const sizeStyle = `font-size: ${token.size}rem;`;
                element.innerHTML += `<span style="${colorStyle} ${sizeStyle}">${token.value}</span>`;
            }
            tokenIndex++;
            typewriterTimeout = setTimeout(type, letterDelay);
        } else if (callback) {
            callback();
        }
    }
    type();
}
