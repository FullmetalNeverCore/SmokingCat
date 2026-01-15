import yt_dlp
import requests
import re
import urllib3
import librosa
import tempfile
import os
import numpy as np
from flask import Flask, render_template, request, jsonify
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from concurrent.futures import ThreadPoolExecutor

urllib3.disable_warnings()

app = Flask(__name__)
lyric_cache = {}
bpm_cache = {}

def create_robust_session():
    session = requests.Session()
    retry = Retry(
        total=5,
        backoff_factor=0.3,
        status_forcelist=[500, 502, 503, 504],
        raise_on_status=False
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session

def parse_lrc(lrc_string):
    lines = lrc_string.split('\n')
    parsed = []
    for line in lines:
        if ']' in line:
            try:
                time_part, text = line.split(']', 1)
                time_str = time_part.replace('[', '')
                if ':' in time_str:
                    parts = time_str.split(':')
                    if len(parts) == 2:
                        m, s = parts
                        start_time = int(m) * 60 + float(s)
                        parsed.append({
                            "start": start_time,
                            "text": text.strip(),
                            "duration": 4
                        })
            except (ValueError, IndexError):
                continue
    return parsed

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/search', methods=['POST'])
def search():
    global lyric_cache
    lyric_cache = {}
    
    song_name = request.json.get('song_name')
    if not song_name:
        return jsonify({'error': 'No song name provided'}), 400
        
    ydl_opts = {
        'quiet': True,
        'noplaylist': True,
        'extract_flat': True,
        'nocheckcertificate': True,
        'source_address': '0.0.0.0'
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        try:
            search_result = ydl.extract_info(f"ytsearch5:{song_name}", download=False)
            results = []
            
            session = create_robust_session()
            
            def check_lyrics(entry):
                clean_title = re.sub(r'[\(\[].*?[\)\]]', '', entry['title']).strip()
                lrclib_url = "https://lrclib.net/api/search"
                has_synced = False
                try:
                    r = session.get(lrclib_url, params={'q': clean_title}, timeout=5)
                    if r.status_code == 200:
                        data = r.json()
                        video_dur = entry.get('duration', 0)
                        for item in data:
                            lrc_dur = item.get('duration', 0)
                            is_synced = bool(item.get('syncedLyrics'))
                            diff = abs(lrc_dur - video_dur)
                            if is_synced and diff < 5:
                                has_synced = True
                                lyric_cache[entry['id']] = parse_lrc(item.get('syncedLyrics'))
                                break
                except Exception:
                    pass
                return {
                    'id': entry['id'],
                    'title': entry['title'],
                    'uploader': entry.get('uploader', ''),
                    'thumbnail': entry.get('thumbnail') or (entry.get('thumbnails', [{}])[0].get('url') if entry.get('thumbnails') else ''),
                    'duration': entry.get('duration', 0),
                    'has_lyrics': has_synced
                }

            with ThreadPoolExecutor(max_workers=5) as executor:
                results = list(executor.map(check_lyrics, search_result['entries']))
                
            return jsonify({'results': results})
        except Exception as e:
            return jsonify({'error': f'YouTube search failed: {str(e)}'}), 500

@app.route('/load_video', methods=['POST'])
def load_video():
    global lyric_cache
    data = request.json
    video_id = data.get('video_id')
    video_title = data.get('video_title')
    video_uploader = data.get('video_uploader')
    video_duration = data.get('video_duration', 0)

    if not video_id:
        return jsonify({'error': 'No video ID provided'}), 400

    def fetch_audio_url():
        ydl_opts = {'quiet': True, 'format': 'bestaudio/best'}
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            try:
                info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
                return info.get('url')
            except Exception as e:
                print(f"Error fetching video info: {e}")
                return None

    def fetch_lyrics():
        if video_id in lyric_cache:
            print(f"Using cached lyrics for: {video_id}")
            return lyric_cache[video_id]
        
        print(f"No cache found for {video_id}, searching LRCLIB...")
        clean_title = re.sub(r'[\(\[].*?[\)\]]', '', video_title).strip()
        clean_search_query = f"{clean_title} {video_uploader}" if video_uploader else clean_title
        
        lrclib_url = "https://lrclib.net/api/search"
        headers = {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json'
        }

        def perform_lrc_search(query):
            try:
                session = create_robust_session()
                response = session.get(lrclib_url, params={'q': query}, headers=headers, timeout=10, verify=False)
                return response.json() if response.status_code == 200 else None
            except Exception:
                return None

        lrclib_res = perform_lrc_search(clean_search_query)
        if (not lrclib_res) and video_uploader:
            lrclib_res = perform_lrc_search(clean_title)
        
        current_fallback = clean_title
        while (not lrclib_res) and len(current_fallback) > 10:
            current_fallback = current_fallback[:-10].strip()
            if not current_fallback: break
            lrclib_res = perform_lrc_search(current_fallback)

        if lrclib_res:
            best_match = None
            min_diff = float('inf')
            for record in lrclib_res:
                if record.get('syncedLyrics'):
                    lrc_duration = record.get('duration', 0)
                    diff = abs(lrc_duration - video_duration)
                    if diff < min_diff:
                        min_diff = diff
                        best_match = record
            
            if best_match:
                return parse_lrc(best_match['syncedLyrics'])
        return [{"text": "Lyrics not found", "start": 0, "duration": 5}]

    with ThreadPoolExecutor(max_workers=2) as executor:
        future_audio = executor.submit(fetch_audio_url)
        future_lyrics = executor.submit(fetch_lyrics)
        audio_url = future_audio.result()
        transcript = future_lyrics.result()

    if video_id in bpm_cache:
        print(f"Using cached BPM for: {video_id}")
        return jsonify({
            'video_id': video_id,
            'transcript': transcript,
            'bpm': bpm_cache[video_id]
        })

    bpm = 120 
    if audio_url:
        temp_file = None
        try:
            print(f"Analyzing BPM...")
            with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as tmp:
                temp_file = tmp.name
                audio_response = requests.get(audio_url, stream=True, timeout=5)
                for chunk in audio_response.iter_content(chunk_size=256 * 1024):
                    tmp.write(chunk)
                    break 
            
            y, sr = librosa.load(temp_file, duration=10, sr=11025)
            tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
            bpm = float(tempo[0]) if hasattr(tempo, "__len__") else float(tempo)
            bpm_cache[video_id] = bpm
        except Exception as e:
            print(f"BPM Error: {e}")
        finally:
            if temp_file and os.path.exists(temp_file):
                os.remove(temp_file)

    return jsonify({
        'video_id': video_id,
        'transcript': transcript,
        'bpm': bpm
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
