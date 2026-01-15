# SmokingCat

## 📺 Demo

[**Click here to watch the SmokingCat demo video**](https://streamable.com/x7v45m)

## 🌟 Features

- **YouTube Integration**: Search for any song directly from the app (optimized with parallel processing).
- **Synced Lyrics**: High-quality lyrics fetched from [LRCLIB](https://lrclib.net/) with duration-matching for precision.
- **BPM Engine**: Python backend analyzes music in real-time to detect BPM and synchronize the typewriter pace.
- **Performance Optimized**: Features a `ThreadPoolExecutor` for concurrent API calls and a `BPM Cache` for near-instant subsequent loads.
- **Cinematic Styles**: Randomized display layouts (Split Sequential vs. Left-Aligned) with descending line sizes.
- **Rich Visuals**: Automatic Black & White video filtering and smooth 5-second mathematical fade-outs.
- **Keyword Highlighting**: Emotional or thematic words (like *blood*, *pain*, *love*) are automatically highlighted in color as they are typed.

## 🚀 Installation

### 1. Clone the repository
```bash
git clone <your-repo-url>
cd SmokingCat
```

### 2. Install FFmpeg
The BPM analysis engine requires FFmpeg installed on your system.
- **macOS (Homebrew)**: `brew install ffmpeg`
- **Linux**: `sudo apt install ffmpeg`
- **Windows**: [Download from ffmpeg.org](https://ffmpeg.org/download.html)

### 3. Setup Python Environment
```bash
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 4. Run the App
```bash
python3 app.py
```
Visit `http://127.0.0.1:5000` in your browser.

## 📂 Project Structure

```text
SmokingCat/
├── app.py              # Flask backend (Search, BPM analysis, API)
├── requirements.txt    # Python dependencies
├── static/
│   ├── css/
│   │   └── style.css   # Cinematic styles and animations
│   ├── js/
│   │   └── script.js  # Lyrics engine and YouTube API logic
│   └── vids/
│       └── smkcat.mp4  # The smoking cat himself
└── templates/
    └── index.html      # Main application structure
```

## ⚠️ Disclaimer

**Lyrics Accuracy**: This application relies on external, community-driven databases (LRCLIB) for lyrics. As a result:
- Some songs may **not have lyrics available**.
- Lyrics may occasionally be **empty or incomplete**.
- Synchronisation may vary; lyrics might **not be perfectly synced** with the audio version found on YouTube (e.g., if there is a discrepancy between a Music Video and a Studio Version).

## 🛠 Built With

- [Flask](https://flask.palletsprojects.com/)
- [librosa](https://librosa.org/) (Music Analysis)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (YouTube Search)
- [LRCLIB](https://lrclib.net/) (Lyrics API)
- [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)

